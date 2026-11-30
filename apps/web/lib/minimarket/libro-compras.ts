/**
 * Libro de Compras IVA — cálculo único de los montos fiscales de una factura
 * de compra (en Bs). Lo usan el formulario (vista previa), las server actions
 * (valor que se guarda, NUNCA el que manda el cliente) y el reporte.
 *
 * Regla (verificada contra el libro del contador): IVA = round(base × % / 100, 2)
 * y Total impuesto incluido = base + exento + IVA. Los totales del libro son la
 * suma de los valores congelados por fila, así cuadran siempre con las filas.
 */

export const TIPOS_DOCUMENTO_COMPRA = ["FAC", "NC", "ND"] as const;
export type TipoDocumentoCompra = (typeof TIPOS_DOCUMENTO_COMPRA)[number];

export const TIPO_DOCUMENTO_LABEL: Record<TipoDocumentoCompra, string> = {
  FAC: "Factura",
  NC: "Nota de crédito",
  ND: "Nota de débito",
};

/** Redondeo a céntimos sin el error binario de `Math.round(n * 100)` (p. ej. 1,005). */
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const signo = n < 0 ? -1 : 1;
  return (signo * Math.round(Number(`${Math.abs(n)}e2`))) / 100;
}

export interface DocumentoCompraEntrada {
  baseBs: number;
  exentoBs: number;
  alicuotaPct: number;
}

export interface DocumentoCompraMontos {
  baseBs: number;
  exentoBs: number;
  alicuotaPct: number;
  ivaBs: number;
  totalBs: number;
}

export function calcularDocumentoCompra(e: DocumentoCompraEntrada): DocumentoCompraMontos {
  const baseBs = round2(Math.max(0, e.baseBs || 0));
  const exentoBs = round2(Math.max(0, e.exentoBs || 0));
  const alicuotaPct = round2(Math.max(0, e.alicuotaPct || 0));
  const ivaBs = round2((baseBs * alicuotaPct) / 100);
  const totalBs = round2(baseBs + exentoBs + ivaBs);
  return { baseBs, exentoBs, alicuotaPct, ivaBs, totalBs };
}

/** Base sugerida en Bs: costo de la mercancía en USD × tasa de la fecha de la factura. */
export function baseSugeridaBs(totalUsd: number, tasa: number): number {
  if (!(tasa > 0)) return 0;
  return round2(totalUsd * tasa);
}

/** Una nota de crédito resta en el libro; factura y nota de débito suman. */
export function signoDocumento(tipo: string): 1 | -1 {
  return tipo === "NC" ? -1 : 1;
}

export interface FilaLibroMontos {
  docTipo: string;
  baseBs: number;
  exentoBs: number;
  ivaBs: number;
  totalBs: number;
}

export interface TotalesLibroCompras {
  totalBs: number;
  exentoBs: number;
  baseBs: number;
  ivaBs: number;
}

/** Suma de las filas (ya congeladas), aplicando el signo de las notas de crédito. */
export function totalizarLibroCompras(filas: FilaLibroMontos[]): TotalesLibroCompras {
  let totalBs = 0;
  let exentoBs = 0;
  let baseBs = 0;
  let ivaBs = 0;
  for (const f of filas) {
    const s = signoDocumento(f.docTipo);
    totalBs += s * f.totalBs;
    exentoBs += s * f.exentoBs;
    baseBs += s * f.baseBs;
    ivaBs += s * f.ivaBs;
  }
  return {
    totalBs: round2(totalBs),
    exentoBs: round2(exentoBs),
    baseBs: round2(baseBs),
    ivaBs: round2(ivaBs),
  };
}
