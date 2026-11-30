import { describe, expect, it } from "vitest";
import {
  baseSugeridaBs,
  calcularDocumentoCompra,
  round2,
  totalizarLibroCompras,
} from "./libro-compras";

// Filas reales del libro de compras de noviembre 2026 que entregó el contador.
const FILAS_PDF = [
  { base: 73228.94, iva: 11716.63, total: 84945.57 },
  { base: 64965.67, iva: 10394.51, total: 75360.18 },
  { base: 26980.93, iva: 4316.95, total: 31297.88 },
  { base: 23502.4, iva: 3760.38, total: 27262.78 },
  { base: 159886.97, iva: 25581.92, total: 185468.89 },
  { base: 433932.56, iva: 69429.21, total: 503361.77 },
  { base: 214034.0, iva: 34245.44, total: 248279.44 },
];

describe("calcularDocumentoCompra", () => {
  it.each(FILAS_PDF)("base $base → IVA $iva y total $total al céntimo", (f) => {
    const r = calcularDocumentoCompra({ baseBs: f.base, exentoBs: 0, alicuotaPct: 16 });
    expect(r.ivaBs).toBe(f.iva);
    expect(r.totalBs).toBe(f.total);
  });

  it("suma el exento al total pero no al IVA", () => {
    const r = calcularDocumentoCompra({ baseBs: 100, exentoBs: 50.5, alicuotaPct: 16 });
    expect(r.ivaBs).toBe(16);
    expect(r.totalBs).toBe(166.5);
  });

  it("no acepta montos negativos", () => {
    const r = calcularDocumentoCompra({ baseBs: -10, exentoBs: -1, alicuotaPct: 16 });
    expect(r).toEqual({ baseBs: 0, exentoBs: 0, alicuotaPct: 16, ivaBs: 0, totalBs: 0 });
  });
});

describe("totalizarLibroCompras", () => {
  it("cuadra con los totales del libro del contador", () => {
    const filas = FILAS_PDF.map((f) => {
      const r = calcularDocumentoCompra({ baseBs: f.base, exentoBs: 0, alicuotaPct: 16 });
      return { docTipo: "FAC", baseBs: r.baseBs, exentoBs: 0, ivaBs: r.ivaBs, totalBs: r.totalBs };
    });
    expect(totalizarLibroCompras(filas)).toEqual({
      totalBs: 1155976.51,
      exentoBs: 0,
      baseBs: 996531.47,
      ivaBs: 159445.04,
    });
  });

  it("las notas de crédito restan", () => {
    const t = totalizarLibroCompras([
      { docTipo: "FAC", baseBs: 100, exentoBs: 0, ivaBs: 16, totalBs: 116 },
      { docTipo: "NC", baseBs: 10, exentoBs: 0, ivaBs: 1.6, totalBs: 11.6 },
    ]);
    expect(t).toEqual({ totalBs: 104.4, exentoBs: 0, baseBs: 90, ivaBs: 14.4 });
  });
});

describe("utilidades", () => {
  it("round2 redondea bien los casos binarios", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(10394.5072)).toBe(10394.51);
  });
  it("baseSugeridaBs multiplica por la tasa", () => {
    expect(baseSugeridaBs(100, 245.6789)).toBe(24567.89);
    expect(baseSugeridaBs(100, 0)).toBe(0);
  });
});
