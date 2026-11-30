import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@arkiteq/db";
import { fechaEnTz, rangoLocalAUtc } from "../date-format";
import { fetchAllRows } from "./pagination";
import type { RangoFechas } from "./reportes";
import {
  desglosarVenta,
  sumarDesgloses,
  totalesPorDia,
  type Desglose,
} from "../reportes/desglose-ventas";

type Client = SupabaseClient<Database>;

/** Una venta del Reporte diario con su desglose desde los montos congelados. */
export interface VentaReporteDiario {
  id: string;
  fecha: string;
  /** Día en la zona del negocio (YYYY-MM-DD). */
  dia: string;
  numeroDocumento: string | null;
  cliente: string;
  sucursal: string;
  tasa: number;
  /** Parte del descuento que fue por pago en divisas (solo informativa). */
  descuentoDivisasUsd: number;
  desglose: Desglose;
}

export interface ReporteDiario {
  ventas: VentaReporteDiario[];
  porDia: { dia: string; numVentas: number; desglose: Desglose }[];
  totales: Desglose;
}

/**
 * Ventas completadas del período (mismo filtro que el resto de Reportes:
 * `estado = completada`, sin borrar, por `fecha` en la zona del negocio y
 * sucursal opcional), cada una desglosada con SUS montos congelados.
 */
export async function getReporteDiario(
  client: Client,
  tenantId: string,
  rango: RangoFechas,
  tz: string,
  sucursalId: string | null = null,
): Promise<ReporteDiario> {
  const { desdeIso, hastaIso } = rangoLocalAUtc(rango, tz);
  const [ventas, { data: sucursales }] = await Promise.all([
    fetchAllRows<{
      id: string;
      fecha: string;
      numero_documento: string | null;
      subtotal_usd: number;
      descuento_usd: number | null;
      descuento_divisas_usd: number | null;
      igtf_usd: number;
      total_usd: number;
      total_bs: number;
      tasa_usada: number;
      cliente_id: string | null;
      sucursal_id: string;
    }>((from, to) => {
      let q = client
        .from("mm_ventas")
        .select(
          "id, fecha, numero_documento, subtotal_usd, descuento_usd, descuento_divisas_usd, igtf_usd, total_usd, total_bs, tasa_usada, cliente_id, sucursal_id",
        )
        .eq("tenant_id", tenantId)
        .eq("estado", "completada")
        .is("deleted_at", null)
        .gte("fecha", desdeIso)
        .lt("fecha", hastaIso);
      if (sucursalId) q = q.eq("sucursal_id", sucursalId);
      return q.order("fecha", { ascending: true }).order("id", { ascending: true }).range(from, to);
    }),
    client.from("mm_sucursales").select("id, nombre").eq("tenant_id", tenantId),
  ]);

  const clienteIds = [...new Set(ventas.flatMap((v) => (v.cliente_id ? [v.cliente_id] : [])))];
  const clienteMap = new Map<string, string>();
  for (let i = 0; i < clienteIds.length; i += 200) {
    const { data: clientes } = await client
      .from("mm_clientes")
      .select("id, nombre")
      .eq("tenant_id", tenantId)
      .in("id", clienteIds.slice(i, i + 200));
    for (const c of clientes ?? []) clienteMap.set(c.id, c.nombre);
  }
  const sucursalMap = new Map((sucursales ?? []).map((s) => [s.id, s.nombre]));

  const filas: VentaReporteDiario[] = ventas.map((v) => ({
    id: v.id,
    fecha: v.fecha,
    dia: fechaEnTz(v.fecha, tz),
    numeroDocumento: v.numero_documento,
    cliente: v.cliente_id ? (clienteMap.get(v.cliente_id) ?? "") : "Cliente ocasional",
    sucursal: sucursalMap.get(v.sucursal_id) ?? "",
    tasa: Number(v.tasa_usada),
    descuentoDivisasUsd: Number(v.descuento_divisas_usd ?? 0),
    desglose: desglosarVenta(v),
  }));

  return {
    ventas: filas,
    porDia: totalesPorDia(filas),
    totales: sumarDesgloses(filas.map((f) => f.desglose)),
  };
}
