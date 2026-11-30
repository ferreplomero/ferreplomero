/**
 * Desglose de ventas para el Reporte diario: bruto, descuento, base, IVA,
 * IGTF y total (sin IVA y con IVA), en USD y en Bs.
 *
 * TODO sale de los montos CONGELADOS de cada venta (`mm_ventas`): jamás se
 * usa la tasa ni el % de IVA de hoy. La venta no guarda su IVA en una
 * columna propia, así que se deriva igual que el recibo y el detalle de la
 * venta (`lib/minimarket/documento.ts`):
 *   - `subtotal_usd` es el subtotal NETO (ya descontado) = base.
 *   - IVA USD = total_usd − igtf_usd − subtotal_usd.
 *   - IVA Bs  = total_bs − r(subtotal × tasa) − r(igtf × tasa) (`ivaBsDocumento`).
 *   - Descuento Bs = r(bruto × tasa) − r(neto × tasa), como en el cobro.
 * Así base + IVA + IGTF = total al céntimo en ambas monedas. En ventas sin
 * IVA, cualquier céntimo de redondeo antiguo del `total_bs` queda en la base
 * (nunca se inventa IVA).
 */
import { redondearBs } from "@/lib/minimarket/pos-calc";
import { ivaBsDocumento } from "@/lib/minimarket/documento";

/** Montos congelados de una venta, tal como están en `mm_ventas`. */
export interface VentaCongelada {
  subtotal_usd: number | string;
  descuento_usd: number | string | null;
  igtf_usd: number | string;
  total_usd: number | string;
  total_bs: number | string;
  tasa_usada: number | string;
}

/** Desglose de una venta (o suma de varias). Todos los montos a 2 decimales. */
export interface Desglose {
  brutoUsd: number;
  descuentoUsd: number;
  baseUsd: number;
  ivaUsd: number;
  igtfUsd: number;
  /** Base + IGTF (el total antes del IVA). */
  totalSinIvaUsd: number;
  /** Total cobrado, IVA incluido (`total_usd`). */
  totalUsd: number;
  brutoBs: number;
  descuentoBs: number;
  baseBs: number;
  ivaBs: number;
  igtfBs: number;
  totalSinIvaBs: number;
  /** Total cobrado en Bs, IVA incluido (`total_bs`). */
  totalBs: number;
}

const CAMPOS: (keyof Desglose)[] = [
  "brutoUsd",
  "descuentoUsd",
  "baseUsd",
  "ivaUsd",
  "igtfUsd",
  "totalSinIvaUsd",
  "totalUsd",
  "brutoBs",
  "descuentoBs",
  "baseBs",
  "ivaBs",
  "igtfBs",
  "totalSinIvaBs",
  "totalBs",
];

/** A céntimos enteros (tolerante al ruido de punto flotante). */
const cent = (n: number) => Math.round(Number((n * 100).toPrecision(12)));
const deCent = (c: number) => c / 100;

export function desglosarVenta(v: VentaCongelada): Desglose {
  const subtotal = Number(v.subtotal_usd) || 0;
  const descuento = Number(v.descuento_usd ?? 0) || 0;
  const igtf = Number(v.igtf_usd) || 0;
  const total = Number(v.total_usd) || 0;
  const totalBs = Number(v.total_bs) || 0;
  const tasa = Number(v.tasa_usada) || 0;

  // USD: todo en céntimos enteros para que cuadre exacto.
  const cSub = cent(subtotal);
  const cDesc = cent(descuento);
  const cIgtf = cent(igtf);
  const cTotal = cent(total);
  const cIva = Math.max(0, cTotal - cIgtf - cSub);

  // Bs: con la tasa congelada de ESA venta.
  const cTotalBs = cent(totalBs);
  const cIgtfBs = tasa > 0 ? cent(redondearBs(igtf * tasa)) : 0;
  const cIvaBs = cIva > 0 ? cent(ivaBsDocumento(totalBs, subtotal, igtf, tasa)) : 0;
  // Base = residuo: total − IVA − IGTF (si hay IVA es exactamente r(neto × tasa)).
  const cBaseBs = cTotalBs - cIvaBs - cIgtfBs;
  const cDescBs =
    tasa > 0 && cDesc > 0
      ? cent(redondearBs((subtotal + descuento) * tasa)) - cent(redondearBs(subtotal * tasa))
      : 0;

  return {
    brutoUsd: deCent(cSub + cDesc),
    descuentoUsd: deCent(cDesc),
    baseUsd: deCent(cSub),
    ivaUsd: deCent(cIva),
    igtfUsd: deCent(cIgtf),
    totalSinIvaUsd: deCent(cSub + cIgtf),
    // Si el total congelado fuese menor que base + IGTF (no debería), se
    // respeta lo congelado: el total es lo que se cobró.
    totalUsd: deCent(cTotal),
    brutoBs: deCent(cBaseBs + cDescBs),
    descuentoBs: deCent(cDescBs),
    baseBs: deCent(cBaseBs),
    ivaBs: deCent(cIvaBs),
    igtfBs: deCent(cIgtfBs),
    totalSinIvaBs: deCent(cBaseBs + cIgtfBs),
    totalBs: deCent(cTotalBs),
  };
}

export function desgloseVacio(): Desglose {
  return Object.fromEntries(CAMPOS.map((k) => [k, 0])) as unknown as Desglose;
}

/** Suma exacta (en céntimos) de varios desgloses: total = suma de las filas. */
export function sumarDesgloses(filas: Desglose[]): Desglose {
  const out = desgloseVacio();
  for (const k of CAMPOS) {
    out[k] = deCent(filas.reduce((s, f) => s + cent(f[k]), 0));
  }
  return out;
}

/** Totales por día (clave `YYYY-MM-DD` en la zona del negocio), en orden. */
export function totalesPorDia<T extends { dia: string; desglose: Desglose }>(
  filas: T[],
): { dia: string; numVentas: number; desglose: Desglose }[] {
  const porDia = new Map<string, Desglose[]>();
  for (const f of filas) {
    const arr = porDia.get(f.dia) ?? [];
    arr.push(f.desglose);
    porDia.set(f.dia, arr);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([dia, ds]) => ({ dia, numVentas: ds.length, desglose: sumarDesgloses(ds) }));
}
