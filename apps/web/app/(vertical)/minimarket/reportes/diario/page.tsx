import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSpreadsheet, FileText, Printer, Receipt, Store } from "lucide-react";
import { Card } from "@arkiteq/ui";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getTimezoneNegocio } from "@/lib/minimarket/timezone";
import { fmtHora, hoyEnTz } from "@/lib/minimarket/date-format";
import { listSucursales } from "@/lib/minimarket/data/inventario";
import { getReporteDiario } from "@/lib/minimarket/data/reporte-diario";
import { resolverRangoReporte } from "@/lib/minimarket/reportes/rango";
import type { Desglose } from "@/lib/minimarket/reportes/desglose-ventas";
import { ReportesTabs } from "../reportes-tabs";

export const metadata: Metadata = { title: "Reporte diario" };

const PERIODOS = [
  { key: "hoy", label: "Hoy" },
  { key: "semana", label: "7 días" },
  { key: "mes", label: "30 días" },
  { key: "mes-anterior", label: "Mes anterior" },
] as const;

const num = (n: number) =>
  new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const usd = (n: number) => `$ ${num(n)}`;
const bs = (n: number) => `Bs ${num(n)}`;
const fechaVe = (ymd: string) => {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
};

/** Conceptos del desglose, en el orden en que se leen (IVA aparte y junto). */
const CONCEPTOS: { label: string; usd: keyof Desglose; bs: keyof Desglose; fuerte?: boolean }[] = [
  { label: "Subtotal bruto", usd: "brutoUsd", bs: "brutoBs" },
  { label: "Descuento", usd: "descuentoUsd", bs: "descuentoBs" },
  { label: "Base imponible (neto)", usd: "baseUsd", bs: "baseBs" },
  { label: "IVA", usd: "ivaUsd", bs: "ivaBs" },
  { label: "IGTF", usd: "igtfUsd", bs: "igtfBs" },
  { label: "Total sin IVA", usd: "totalSinIvaUsd", bs: "totalSinIvaBs" },
  { label: "Total con IVA", usd: "totalUsd", bs: "totalBs", fuerte: true },
];

/** Celda con el monto en USD y debajo el mismo concepto en Bs. */
function Doble({ u, b, fuerte }: { u: number; b: number; fuerte?: boolean }) {
  return (
    <>
      <span className={`block tabular-nums ${fuerte ? "text-heading font-semibold" : ""}`}>
        {usd(u)}
      </span>
      <span className="text-muted-foreground block text-[11px] tabular-nums">{bs(b)}</span>
    </>
  );
}

export default async function ReporteDiarioPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; desde?: string; hasta?: string; suc?: string }>;
}) {
  const sp = await searchParams;
  const session = await getSessionContext();
  const tenantId = session?.activeTenant?.id;
  if (!session || !tenantId) redirect("/login");

  const supabase = await createClient();
  const [tz, sucursales] = await Promise.all([
    getTimezoneNegocio(supabase, tenantId),
    listSucursales(supabase, tenantId),
  ]);
  // Por defecto: hoy (es el reporte del día).
  const { rango, periodo } = resolverRangoReporte(
    { periodo: sp.periodo ?? "hoy", desde: sp.desde, hasta: sp.hasta },
    tz,
  );
  const sucursalSel = sucursales.find((x) => x.id === sp.suc) ?? null;
  const sucursalId = sucursalSel?.id ?? null;

  const reporte = await getReporteDiario(supabase, tenantId, rango, tz, sucursalId);
  const { ventas, porDia, totales } = reporte;
  const variosDias = rango.desde !== rango.hasta;

  const base = "/minimarket/reportes/diario";
  const qsRango =
    periodo === "personalizado"
      ? `desde=${rango.desde}&hasta=${rango.hasta}`
      : `periodo=${periodo}`;
  const urlSucursal = (id: string | null) => `${base}?${qsRango}${id ? `&suc=${id}` : ""}`;
  const qsDescarga = `desde=${rango.desde}&hasta=${rango.hasta}${sucursalId ? `&sucursal=${sucursalId}` : ""}`;
  const btn =
    "border-border hover:bg-surface-2 inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <ReportesTabs activo="/minimarket/reportes/diario" />

      <header className="space-y-1">
        <h1 className="font-display text-heading text-2xl font-semibold">
          Reporte diario de ventas
        </h1>
        <p className="text-muted-foreground">
          {variosDias
            ? `Del ${fechaVe(rango.desde)} al ${fechaVe(rango.hasta)}`
            : fechaVe(rango.desde)}{" "}
          · {sucursalSel ? sucursalSel.nombre : "Todas las sucursales"} · {ventas.length} venta
          {ventas.length !== 1 ? "s" : ""}
        </p>
      </header>

      {/* Filtros: período, rango y sucursal */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1">
            {PERIODOS.map((p) => (
              <a
                key={p.key}
                href={`${base}?periodo=${p.key}${sucursalId ? `&suc=${sucursalId}` : ""}`}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  periodo === p.key
                    ? "bg-accent-500 text-white"
                    : "border-border text-muted-foreground hover:text-heading border"
                }`}
              >
                {p.label}
              </a>
            ))}
          </div>
          <form action={base} method="get" className="flex flex-wrap items-end gap-2">
            {sucursalId ? <input type="hidden" name="suc" value={sucursalId} /> : null}
            <label className="text-muted-foreground flex flex-col gap-0.5 text-xs">
              Desde
              <input
                type="date"
                name="desde"
                defaultValue={rango.desde}
                max={hoyEnTz(tz)}
                required
                className="border-border bg-surface text-heading h-8 rounded-md border px-2 text-xs"
              />
            </label>
            <label className="text-muted-foreground flex flex-col gap-0.5 text-xs">
              Hasta
              <input
                type="date"
                name="hasta"
                defaultValue={rango.hasta}
                max={hoyEnTz(tz)}
                required
                className="border-border bg-surface text-heading h-8 rounded-md border px-2 text-xs"
              />
            </label>
            <button
              type="submit"
              className={`h-8 rounded-md px-3 text-xs font-medium ${
                periodo === "personalizado"
                  ? "bg-accent-500 text-white"
                  : "border-border text-heading hover:bg-surface-2 border"
              }`}
            >
              Aplicar rango
            </button>
          </form>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`${base}/exportar?tipo=pdf&${qsDescarga}`}
            target="_blank"
            rel="noopener noreferrer"
            className={btn}
          >
            <Printer className="size-4" aria-hidden />
            PDF
          </a>
          <a href={`${base}/exportar?tipo=excel&${qsDescarga}`} className={btn}>
            <FileSpreadsheet className="size-4" aria-hidden />
            Excel
          </a>
          <a href={`${base}/exportar?tipo=csv&${qsDescarga}`} className={btn}>
            <FileText className="size-4" aria-hidden />
            CSV
          </a>
        </div>
      </div>

      {sucursales.length > 1 ? (
        <nav aria-label="Sucursal" className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
            <Store className="size-4" aria-hidden />
            Sucursal:
          </span>
          {[{ id: null as string | null, nombre: "Todas" }, ...sucursales].map((x) => {
            const activa = x.id === sucursalId;
            return (
              <a
                key={x.id ?? "todas"}
                href={urlSucursal(x.id)}
                aria-current={activa ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  activa
                    ? "bg-accent-500 text-white"
                    : "border-border text-muted-foreground hover:text-heading border"
                }`}
              >
                {x.nombre}
              </a>
            );
          })}
        </nav>
      ) : null}

      {/* Totales del período */}
      <Card className="overflow-hidden p-0">
        <div className="border-border border-b px-4 py-3">
          <p className="text-heading text-sm font-medium">
            Totales {variosDias ? "del período" : "del día"}
          </p>
          <p className="text-muted-foreground text-xs">
            Montos tal como quedaron al vender (tasa e IVA de cada venta).
          </p>
        </div>
        <table className="w-full text-sm">
          <thead className="border-border text-muted-foreground border-b text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="px-4 py-2">Concepto</th>
              <th className="px-4 py-2 text-right">USD</th>
              <th className="px-4 py-2 text-right">Bs</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {CONCEPTOS.map((c) => (
              <tr key={c.label} className={c.fuerte ? "bg-surface-2 font-semibold" : ""}>
                <td className={`px-4 py-2 ${c.fuerte ? "text-heading" : ""}`}>{c.label}</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {c.usd === "descuentoUsd" && totales.descuentoUsd > 0 ? "− " : ""}
                  {usd(totales[c.usd])}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {c.bs === "descuentoBs" && totales.descuentoBs > 0 ? "− " : ""}
                  {bs(totales[c.bs])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Totales por día (solo si el rango tiene más de un día) */}
      {variosDias && porDia.length > 0 ? (
        <Card className="overflow-hidden p-0">
          <div className="border-border border-b px-4 py-3">
            <p className="text-heading text-sm font-medium">Totales por día</p>
          </div>
          <ul className="divide-border divide-y lg:hidden">
            {porDia.map((d) => (
              <li key={d.dia} className="space-y-1 px-4 py-3 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-heading font-medium">
                    {fechaVe(d.dia)} · {d.numVentas} venta{d.numVentas !== 1 ? "s" : ""}
                  </span>
                  <span className="text-heading text-right font-semibold tabular-nums">
                    {usd(d.desglose.totalUsd)}
                    <span className="text-muted-foreground block text-xs font-normal">
                      {bs(d.desglose.totalBs)}
                    </span>
                  </span>
                </div>
                <p className="text-muted-foreground text-xs tabular-nums">
                  Base {usd(d.desglose.baseUsd)} · IVA {usd(d.desglose.ivaUsd)}
                  {d.desglose.descuentoUsd > 0 ? ` · Desc. ${usd(d.desglose.descuentoUsd)}` : ""}
                  {d.desglose.igtfUsd > 0 ? ` · IGTF ${usd(d.desglose.igtfUsd)}` : ""}
                </p>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto lg:block">
            <TablaDesglose
              filas={porDia.map((d) => ({
                key: d.dia,
                etiqueta: (
                  <a
                    href={`${base}?desde=${d.dia}&hasta=${d.dia}${sucursalId ? `&suc=${sucursalId}` : ""}`}
                    className="text-heading hover:underline"
                  >
                    {fechaVe(d.dia)}
                  </a>
                ),
                extra: `${d.numVentas}`,
                desglose: d.desglose,
              }))}
              tituloEtiqueta="Día"
              tituloExtra="Ventas"
              totales={totales}
            />
          </div>
        </Card>
      ) : null}

      {/* Detalle por venta */}
      <Card className="overflow-hidden p-0">
        <div className="border-border border-b px-4 py-3">
          <p className="text-heading text-sm font-medium">Detalle por venta</p>
          <p className="text-muted-foreground text-xs">Cada monto en USD y debajo en Bs.</p>
        </div>
        {ventas.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <Receipt className="text-muted-foreground mx-auto mb-3 size-10" aria-hidden />
            <p className="text-heading font-medium">Sin ventas en este período</p>
          </div>
        ) : (
          <>
            <ul className="divide-border divide-y lg:hidden">
              {ventas.map((v) => (
                <li key={v.id}>
                  <Link href={`/minimarket/ventas/${v.id}`} className="block space-y-1 px-4 py-3">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="text-heading font-medium">
                        {v.numeroDocumento ?? "Venta"} · {v.cliente}
                      </span>
                      <span className="text-heading text-right font-semibold tabular-nums">
                        {usd(v.desglose.totalUsd)}
                        <span className="text-muted-foreground block text-xs font-normal">
                          {bs(v.desglose.totalBs)}
                        </span>
                      </span>
                    </div>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      {variosDias ? `${fechaVe(v.dia)} ` : ""}
                      {fmtHora(v.fecha, tz)} · Tasa {num(v.tasa)}
                    </p>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      {v.desglose.descuentoUsd > 0
                        ? `Bruto ${usd(v.desglose.brutoUsd)} · Desc. ${usd(v.desglose.descuentoUsd)} · `
                        : ""}
                      Base {usd(v.desglose.baseUsd)} · IVA {usd(v.desglose.ivaUsd)}
                      {v.desglose.igtfUsd > 0 ? ` · IGTF ${usd(v.desglose.igtfUsd)}` : ""}
                    </p>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      Base {bs(v.desglose.baseBs)} · IVA {bs(v.desglose.ivaBs)}
                      {v.desglose.igtfBs > 0 ? ` · IGTF ${bs(v.desglose.igtfBs)}` : ""}
                    </p>
                  </Link>
                </li>
              ))}
              <li className="bg-surface-2 flex justify-between px-4 py-3 text-sm font-semibold">
                <span>Total</span>
                <span className="text-right tabular-nums">
                  {usd(totales.totalUsd)}
                  <span className="text-muted-foreground block text-xs font-normal">
                    {bs(totales.totalBs)}
                  </span>
                </span>
              </li>
            </ul>
            <div className="hidden overflow-x-auto lg:block">
              <TablaDesglose
                filas={ventas.map((v) => ({
                  key: v.id,
                  etiqueta: (
                    <Link
                      href={`/minimarket/ventas/${v.id}`}
                      className="text-heading hover:underline"
                    >
                      <span className="block">{v.numeroDocumento ?? "Venta"}</span>
                      <span className="text-muted-foreground block text-[11px]">
                        {variosDias ? `${fechaVe(v.dia)} ` : ""}
                        {fmtHora(v.fecha, tz)} · {v.cliente}
                      </span>
                    </Link>
                  ),
                  extra: num(v.tasa),
                  desglose: v.desglose,
                }))}
                tituloEtiqueta="Venta"
                tituloExtra="Tasa"
                totales={totales}
              />
            </div>
          </>
        )}
      </Card>

      <p className="text-muted-foreground text-xs">
        Ventas completadas del período. Cada venta usa los montos guardados al cobrarla (su tasa, su
        IVA y su descuento); el IVA es la diferencia entre el total cobrado y la base más el IGTF,
        igual que en el recibo. Las devoluciones se registran aparte y no cambian estos montos.
      </p>
    </div>
  );
}

function TablaDesglose({
  filas,
  tituloEtiqueta,
  tituloExtra,
  totales,
}: {
  filas: { key: string; etiqueta: React.ReactNode; extra: string; desglose: Desglose }[];
  tituloEtiqueta: string;
  tituloExtra: string;
  totales: Desglose;
}) {
  return (
    <table className="w-full min-w-[1000px] text-xs">
      <thead className="border-border text-muted-foreground border-b text-left uppercase tracking-wide">
        <tr>
          <th className="px-3 py-3">{tituloEtiqueta}</th>
          <th className="px-3 py-3 text-right">{tituloExtra}</th>
          {CONCEPTOS.map((c) => (
            <th key={c.label} className="px-3 py-3 text-right">
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-border divide-y">
        {filas.map((f) => (
          <tr key={f.key} className="hover:bg-surface-2 align-top transition-colors">
            <td className="px-3 py-2">{f.etiqueta}</td>
            <td className="px-3 py-2 text-right tabular-nums">{f.extra}</td>
            {CONCEPTOS.map((c) => (
              <td key={c.label} className="px-3 py-2 text-right">
                <Doble u={f.desglose[c.usd]} b={f.desglose[c.bs]} fuerte={c.fuerte} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      <tfoot className="border-border bg-surface-2 border-t font-semibold">
        <tr className="align-top">
          <td className="px-3 py-3" colSpan={2}>
            Totales
          </td>
          {CONCEPTOS.map((c) => (
            <td key={c.label} className="px-3 py-3 text-right">
              <Doble u={totales[c.usd]} b={totales[c.bs]} fuerte />
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}
