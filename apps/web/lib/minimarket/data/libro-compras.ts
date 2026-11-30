import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@arkiteq/db";
import { fechaEnTz, rangoLocalAUtc } from "@/lib/minimarket/date-format";
import { fetchAllRows } from "@/lib/minimarket/data/pagination";
import {
  signoDocumento,
  totalizarLibroCompras,
  type TotalesLibroCompras,
} from "@/lib/minimarket/libro-compras";
import type { RangoFechas } from "@/lib/minimarket/data/reportes";

type Client = SupabaseClient<Database>;

export interface FilaLibroCompras {
  id: string;
  /** Fecha de la factura en la zona del negocio (YYYY-MM-DD). */
  fecha: string;
  rif: string | null;
  proveedor: string;
  docTipo: string;
  docNumero: string;
  docControl: string | null;
  docAfectada: string | null;
  /** Montos CON el signo del documento (una NC sale en negativo). */
  totalBs: number;
  exentoBs: number;
  baseBs: number;
  alicuotaPct: number;
  ivaBs: number;
}

export interface CompraSinFactura {
  id: string;
  fecha: string;
  proveedor: string;
  totalUsd: number;
}

export interface LibroCompras {
  filas: FilaLibroCompras[];
  totales: TotalesLibroCompras;
  /** Resumen por tipo (formato del contador): base y crédito fiscal. */
  resumen: {
    exentas: { baseBs: number; creditoBs: number };
    importacion: { baseBs: number; creditoBs: number };
    internasGeneral: { baseBs: number; creditoBs: number };
  };
  /** Compras recibidas del período que aún no tienen N° de factura cargado. */
  sinFactura: CompraSinFactura[];
}

/**
 * Libro de Compras IVA del período: compras RECIBIDAS (contado o crédito),
 * no anuladas, con N° de factura. Los montos son los congelados en la compra
 * (base/IVA/total en Bs); nada se recalcula aquí salvo los totales.
 */
export async function getLibroCompras(
  client: Client,
  tenantId: string,
  rango: RangoFechas,
  tz: string,
  sucursalId: string | null = null,
): Promise<LibroCompras> {
  const { desdeIso, hastaIso } = rangoLocalAUtc(rango, tz);

  const compras = await fetchAllRows((from, to) => {
    let q = client
      .from("mm_compras")
      .select(
        "id, proveedor_id, fecha, created_at, total_usd, doc_tipo, doc_numero, doc_control, doc_afectada, base_bs, exento_bs, alicuota_pct, iva_bs, total_doc_bs",
      )
      .eq("tenant_id", tenantId)
      .eq("estado", "recibida")
      .is("anulada_at", null)
      .is("deleted_at", null)
      .gte("fecha", desdeIso)
      .lt("fecha", hastaIso)
      .order("fecha", { ascending: true })
      .order("created_at", { ascending: true })
      .range(from, to);
    if (sucursalId) q = q.eq("sucursal_id", sucursalId);
    return q;
  });

  const provIds = [
    ...new Set(compras.map((c) => c.proveedor_id).filter((id): id is string => Boolean(id))),
  ];
  const { data: provs } =
    provIds.length > 0
      ? await client.from("mm_proveedores").select("id, nombre, rif").in("id", provIds)
      : { data: [] as { id: string; nombre: string; rif: string | null }[] };
  const provMap = new Map((provs ?? []).map((p) => [p.id, p]));

  const filas: FilaLibroCompras[] = [];
  const sinFactura: CompraSinFactura[] = [];

  for (const c of compras) {
    const prov = c.proveedor_id ? provMap.get(c.proveedor_id) : undefined;
    const fecha = fechaEnTz(c.fecha, tz);
    const proveedor = prov?.nombre ?? "Sin proveedor";
    if (!c.doc_numero) {
      sinFactura.push({ id: c.id, fecha, proveedor, totalUsd: Number(c.total_usd) });
      continue;
    }
    const s = signoDocumento(c.doc_tipo);
    filas.push({
      id: c.id,
      fecha,
      rif: prov?.rif ?? null,
      proveedor,
      docTipo: c.doc_tipo,
      docNumero: c.doc_numero,
      docControl: c.doc_control,
      docAfectada: c.doc_afectada,
      totalBs: s * Number(c.total_doc_bs ?? 0),
      exentoBs: s * Number(c.exento_bs ?? 0),
      baseBs: s * Number(c.base_bs ?? 0),
      alicuotaPct: Number(c.alicuota_pct ?? 0),
      ivaBs: s * Number(c.iva_bs ?? 0),
    });
  }

  // Los montos de `filas` ya traen el signo; se totalizan como "FAC" para no
  // aplicarlo dos veces.
  const totales = totalizarLibroCompras(
    filas.map((f) => ({
      docTipo: "FAC",
      baseBs: f.baseBs,
      exentoBs: f.exentoBs,
      ivaBs: f.ivaBs,
      totalBs: f.totalBs,
    })),
  );

  return {
    filas,
    totales,
    resumen: {
      exentas: { baseBs: totales.exentoBs, creditoBs: 0 },
      importacion: { baseBs: 0, creditoBs: 0 },
      internasGeneral: { baseBs: totales.baseBs, creditoBs: totales.ivaBs },
    },
    sinFactura,
  };
}
