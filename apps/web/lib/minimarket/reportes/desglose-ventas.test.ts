import { describe, expect, it } from "vitest";
import { redondearBs, totalBsVenta } from "@/lib/minimarket/pos-calc";
import { ivaBsDocumento } from "@/lib/minimarket/documento";
import {
  desglosarVenta,
  sumarDesgloses,
  totalesPorDia,
  type Desglose,
  type VentaCongelada,
} from "./desglose-ventas";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Congela una venta igual que `registrarVenta` (ventas/actions.ts). */
function congelar(o: {
  bruto: number;
  descuento?: number;
  gravado?: number; // parte gravada del neto (por defecto todo)
  igtf?: number;
  tasa: number;
  ivaActivo: boolean;
  ivaPct?: number;
}): VentaCongelada {
  const descuento = o.descuento ?? 0;
  const neto = r2(o.bruto - descuento);
  const gravado = o.gravado ?? neto;
  const igtf = o.igtf ?? 0;
  const ivaPct = o.ivaPct ?? 16;
  const iva = o.ivaActivo ? r2((gravado * ivaPct) / 100) : 0;
  return {
    subtotal_usd: neto,
    descuento_usd: descuento,
    igtf_usd: igtf,
    total_usd: r2(neto + igtf + iva),
    total_bs: totalBsVenta({
      subtotalNeto: neto,
      subtotalGravado: gravado,
      igtf,
      tasa: o.tasa,
      ivaActivo: o.ivaActivo,
      ivaPct,
    }),
    tasa_usada: o.tasa,
  };
}

const cent = (n: number) => Math.round(n * 100);
function cuadra(d: Desglose) {
  expect(cent(d.baseUsd + d.ivaUsd + d.igtfUsd)).toBe(cent(d.totalUsd));
  expect(cent(d.baseBs + d.ivaBs + d.igtfBs)).toBe(cent(d.totalBs));
  expect(cent(d.brutoUsd - d.descuentoUsd)).toBe(cent(d.baseUsd));
  expect(cent(d.brutoBs - d.descuentoBs)).toBe(cent(d.baseBs));
  expect(cent(d.totalSinIvaUsd + d.ivaUsd)).toBe(cent(d.totalUsd));
  expect(cent(d.totalSinIvaBs + d.ivaBs)).toBe(cent(d.totalBs));
}

describe("desglosarVenta", () => {
  it("con IVA y sin descuento (venta R-000168: 9,14 $ a 904,45)", () => {
    const v = congelar({ bruto: 9.14, tasa: 904.45, ivaActivo: true });
    const d = desglosarVenta(v);
    expect(d.baseUsd).toBe(9.14);
    expect(d.ivaUsd).toBe(1.46);
    expect(d.totalUsd).toBe(10.6);
    expect(d.baseBs).toBe(redondearBs(9.14 * 904.45)); // 8.266,67
    expect(d.ivaBs).toBe(1322.67);
    expect(d.totalBs).toBe(Number(v.total_bs));
    expect(d.descuentoUsd).toBe(0);
    expect(d.descuentoBs).toBe(0);
    cuadra(d);
  });

  it("con IVA y con descuento: el IVA va sobre la base ya descontada", () => {
    const v = congelar({ bruto: 3.6, descuento: 0.37, tasa: 369.71, ivaActivo: true });
    const d = desglosarVenta(v);
    expect(d.brutoUsd).toBe(3.6);
    expect(d.descuentoUsd).toBe(0.37);
    expect(d.baseUsd).toBe(3.23);
    expect(d.ivaUsd).toBe(0.52);
    // Descuento en Bs como en el cobro: r(bruto×tasa) − r(neto×tasa).
    expect(d.descuentoBs).toBe(r2(redondearBs(3.6 * 369.71) - redondearBs(3.23 * 369.71)));
    expect(d.brutoBs).toBe(redondearBs(3.6 * 369.71));
    expect(d.ivaBs).toBe(ivaBsDocumento(Number(v.total_bs), 3.23, 0, 369.71));
    cuadra(d);
  });

  it("sin IVA y sin descuento: IVA 0 y base = total", () => {
    const d = desglosarVenta(congelar({ bruto: 12.5, tasa: 400, ivaActivo: false }));
    expect(d.ivaUsd).toBe(0);
    expect(d.ivaBs).toBe(0);
    expect(d.baseUsd).toBe(12.5);
    expect(d.baseBs).toBe(5000);
    expect(d.totalBs).toBe(5000);
    cuadra(d);
  });

  it("sin IVA con descuento", () => {
    const d = desglosarVenta(
      congelar({ bruto: 20, descuento: 2.75, tasa: 512.3, ivaActivo: false }),
    );
    expect(d.baseUsd).toBe(17.25);
    expect(d.ivaUsd).toBe(0);
    expect(d.descuentoUsd).toBe(2.75);
    cuadra(d);
  });

  it("con IGTF e IVA: IGTF aparte, fuera de la base y del IVA", () => {
    const v = congelar({ bruto: 50, igtf: 1.74, tasa: 380.25, ivaActivo: true });
    const d = desglosarVenta(v);
    expect(d.igtfUsd).toBe(1.74);
    expect(d.ivaUsd).toBe(8);
    expect(d.totalSinIvaUsd).toBe(51.74);
    expect(d.igtfBs).toBe(redondearBs(1.74 * 380.25));
    cuadra(d);
  });

  it("venta mixta con productos exentos: IVA solo sobre lo gravado", () => {
    const d = desglosarVenta(congelar({ bruto: 10, gravado: 6, tasa: 400, ivaActivo: true }));
    expect(d.ivaUsd).toBe(0.96);
    expect(d.ivaBs).toBe(384);
    expect(d.baseUsd).toBe(10);
    cuadra(d);
  });

  it("venta vieja sin IVA con un céntimo de redondeo en total_bs: no inventa IVA", () => {
    // total_bs antiguo = total_usd × tasa redondeado, distinto en 0,01 de r(sub) + r(igtf).
    const v: VentaCongelada = {
      subtotal_usd: 1.01,
      descuento_usd: 0,
      igtf_usd: 0.03,
      total_usd: 1.04,
      total_bs: 416.01,
      tasa_usada: 400,
    };
    const d = desglosarVenta(v);
    expect(d.baseBs).toBe(404.01);
    expect(d.ivaUsd).toBe(0);
    expect(d.ivaBs).toBe(0);
    expect(d.totalBs).toBe(416.01);
    cuadra(d);
  });

  it("nunca usa datos de hoy: solo la tasa congelada de la venta", () => {
    const a = desglosarVenta(congelar({ bruto: 5, tasa: 300, ivaActivo: true }));
    const b = desglosarVenta(congelar({ bruto: 5, tasa: 600, ivaActivo: true }));
    expect(a.totalBs).toBe(5.8 * 300);
    expect(b.totalBs).toBe(5.8 * 600);
  });
});

describe("totales", () => {
  const ventas = [
    { dia: "2026-11-29", v: congelar({ bruto: 9.14, tasa: 904.45, ivaActivo: true }) },
    {
      dia: "2026-11-30",
      v: congelar({ bruto: 3.6, descuento: 0.37, tasa: 369.71, ivaActivo: true }),
    },
    {
      dia: "2026-11-30",
      v: congelar({ bruto: 20, descuento: 2.75, tasa: 512.3, ivaActivo: false }),
    },
    { dia: "2026-11-29", v: congelar({ bruto: 50, igtf: 1.74, tasa: 380.25, ivaActivo: true }) },
    { dia: "2026-11-30", v: congelar({ bruto: 0.33, tasa: 333.33, ivaActivo: true }) },
  ].map((x) => ({ dia: x.dia, v: x.v, desglose: desglosarVenta(x.v) }));

  it("la suma de las filas es igual a los totales al céntimo (USD y Bs)", () => {
    const tot = sumarDesgloses(ventas.map((x) => x.desglose));
    for (const k of Object.keys(tot) as (keyof Desglose)[]) {
      expect(cent(tot[k])).toBe(ventas.reduce((s, x) => s + cent(x.desglose[k]), 0));
    }
    // Y cuadra con lo congelado en mm_ventas.
    expect(cent(tot.totalUsd)).toBe(ventas.reduce((s, x) => s + cent(Number(x.v.total_usd)), 0));
    expect(cent(tot.totalBs)).toBe(ventas.reduce((s, x) => s + cent(Number(x.v.total_bs)), 0));
    cuadra(tot);
  });

  it("totales por día en orden y que suman el total del período", () => {
    const dias = totalesPorDia(ventas);
    expect(dias.map((d) => d.dia)).toEqual(["2026-11-29", "2026-11-30"]);
    expect(dias.map((d) => d.numVentas)).toEqual([2, 3]);
    const tot = sumarDesgloses(ventas.map((x) => x.desglose));
    const deDias = sumarDesgloses(dias.map((d) => d.desglose));
    expect(deDias).toEqual(tot);
  });
});
