import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, FileSpreadsheet, FileText, NotebookTabs, Printer } from "lucide-react";
import { Card } from "@arkiteq/ui";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getTimezoneNegocio } from "@/lib/minimarket/timezone";
import { hoyEnTz } from "@/lib/minimarket/date-format";
import { rangoPreset, type RangoFechas } from "@/lib/minimarket/data/reportes";
import { getLibroCompras } from "@/lib/minimarket/data/libro-compras";
import { FiltroPeriodoLibro } from "../reportes/filtro-periodo-libro";

export const metadata: Metadata = { title: "Libro de Compras" };

interface SearchParams {
  periodo?: string;
  desde?: string;
  hasta?: string;
}

const fmt = (n: number) =>
  new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const fechaVe = (ymd: string) => {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
};

export default async function LibroComprasPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const session = await getSessionContext();
  const tenantId = session?.activeTenant?.id;
  if (!session || !tenantId) redirect("/login");

  const supabase = await createClient();
  const tz = await getTimezoneNegocio(supabase, tenantId);

  // Por defecto: el mes calendario en curso (período fiscal del libro).
  const hoy = hoyEnTz(tz);
  let desde = sp.desde;
  let hasta = sp.hasta;
  let periodo = sp.periodo ?? "";
  if (!(desde && hasta)) {
    if (
      periodo === "hoy" ||
      periodo === "semana" ||
      periodo === "mes" ||
      periodo === "mes-anterior"
    ) {
      const r = rangoPreset(periodo, tz);
      desde = r.desde;
      hasta = r.hasta;
    } else {
      desde = `${hoy.slice(0, 8)}01`;
      hasta = hoy;
      periodo = "";
    }
  }
  const rango: RangoFechas = { desde, hasta };
  const usaRango = Boolean(sp.desde && sp.hasta) || !periodo;

  const libro = await getLibroCompras(supabase, tenantId, rango, tz);
  const qs = `desde=${rango.desde}&hasta=${rango.hasta}`;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-heading text-2xl font-semibold">
          Libro de Compras I.V.A.
        </h1>
        <p className="text-muted-foreground">
          Compras recibidas (contado y crédito) con N° de factura, del {fechaVe(rango.desde)} al{" "}
          {fechaVe(rango.hasta)}. Montos en Bs tal como se cargaron de cada factura.
        </p>
      </header>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <FiltroPeriodoLibro
          base="/minimarket/libro-compras"
          periodo={periodo}
          desde={usaRango ? rango.desde : undefined}
          hasta={usaRango ? rango.hasta : undefined}
        />
        <div className="flex gap-2">
          <a
            href={`/minimarket/libro-compras/exportar?tipo=pdf&${qs}`}
            target="_blank"
            rel="noopener noreferrer"
            className="border-border hover:bg-surface-2 inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium"
          >
            <Printer className="size-4" aria-hidden />
            PDF
          </a>
          <a
            href={`/minimarket/libro-compras/exportar?tipo=excel&${qs}`}
            className="border-border hover:bg-surface-2 inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium"
          >
            <FileSpreadsheet className="size-4" aria-hidden />
            Excel
          </a>
          <a
            href={`/minimarket/libro-compras/exportar?tipo=csv&${qs}`}
            className="border-border hover:bg-surface-2 inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium"
          >
            <FileText className="size-4" aria-hidden />
            CSV
          </a>
        </div>
      </div>

      {libro.sinFactura.length > 0 ? (
        <Card className="space-y-2 border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-800">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {libro.sinFactura.length} compra{libro.sinFactura.length !== 1 ? "s" : ""} recibida
            {libro.sinFactura.length !== 1 ? "s" : ""} del período sin N° de factura (no salen en el
            libro):
          </p>
          <ul className="flex flex-wrap gap-2 text-xs">
            {libro.sinFactura.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/minimarket/compras/${c.id}`}
                  className="inline-block rounded-full bg-white px-2 py-1 text-amber-800 ring-1 ring-amber-200 hover:underline"
                >
                  {fechaVe(c.fecha)} · {c.proveedor}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <div className="border-border border-b px-4 py-3">
          <p className="text-heading text-sm font-medium">
            {libro.filas.length} documento{libro.filas.length !== 1 ? "s" : ""}
          </p>
        </div>
        {libro.filas.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <NotebookTabs className="text-muted-foreground mx-auto mb-3 size-10" />
            <p className="text-heading font-medium">Sin facturas de compra en este período</p>
            <p className="text-muted-foreground mt-1 text-sm">
              Carga el N° de factura en la compra para que aparezca aquí.
            </p>
          </div>
        ) : (
          <>
            {/* Móvil: tarjetas */}
            <ul className="divide-border divide-y lg:hidden">
              {libro.filas.map((f) => (
                <li key={f.id}>
                  <Link href={`/minimarket/compras/${f.id}`} className="block space-y-1 px-4 py-3">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="text-heading font-medium">{f.proveedor}</span>
                      <span className="text-heading font-semibold tabular-nums">
                        {fmt(f.totalBs)}
                      </span>
                    </div>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      {fechaVe(f.fecha)} · {f.rif ?? "Sin RIF"} · {f.docTipo} {f.docNumero} · Ctrl{" "}
                      {f.docControl ?? "—"}
                    </p>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      Base {fmt(f.baseBs)} · IVA {fmt(f.alicuotaPct)}% {fmt(f.ivaBs)}
                      {f.exentoBs !== 0 ? ` · Exento ${fmt(f.exentoBs)}` : ""}
                    </p>
                  </Link>
                </li>
              ))}
              <li className="bg-surface-2 space-y-1 px-4 py-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total impuesto incluido</span>
                  <span className="text-heading font-semibold tabular-nums">
                    {fmt(libro.totales.totalBs)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Base imponible</span>
                  <span className="tabular-nums">{fmt(libro.totales.baseBs)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Impuesto I.V.A.</span>
                  <span className="tabular-nums">{fmt(libro.totales.ivaBs)}</span>
                </div>
              </li>
            </ul>

            {/* Escritorio: tabla con las columnas del libro */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[1100px] text-xs">
                <thead className="border-border text-muted-foreground border-b text-left uppercase tracking-wide">
                  <tr>
                    <th className="px-3 py-3">Fecha</th>
                    <th className="px-3 py-3">R.I.F.</th>
                    <th className="px-3 py-3">Descripción</th>
                    <th className="px-3 py-3">Planilla de importación</th>
                    <th className="px-3 py-3">Tipo</th>
                    <th className="px-3 py-3">Documento</th>
                    <th className="px-3 py-3">N° Control</th>
                    <th className="px-3 py-3">N° Factura afectada</th>
                    <th className="px-3 py-3 text-right">Total impuesto incluido</th>
                    <th className="px-3 py-3 text-right">Sin derecho a crédito</th>
                    <th className="px-3 py-3 text-right">Base imponible</th>
                    <th className="px-3 py-3 text-right">%</th>
                    <th className="px-3 py-3 text-right">Impuesto I.V.A.</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {libro.filas.map((f) => (
                    <tr key={f.id} className="hover:bg-surface-2 transition-colors">
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {fechaVe(f.fecha)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{f.rif ?? "—"}</td>
                      <td className="text-heading px-3 py-2">
                        <Link href={`/minimarket/compras/${f.id}`} className="hover:underline">
                          {f.proveedor}
                        </Link>
                      </td>
                      <td className="px-3 py-2" />
                      <td className="px-3 py-2">{f.docTipo}</td>
                      <td className="px-3 py-2 tabular-nums">{f.docNumero}</td>
                      <td className="px-3 py-2 tabular-nums">{f.docControl ?? ""}</td>
                      <td className="px-3 py-2 tabular-nums">{f.docAfectada ?? ""}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(f.totalBs)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(f.exentoBs)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(f.baseBs)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(f.alicuotaPct)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(f.ivaBs)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-border bg-surface-2 border-t font-semibold">
                  <tr>
                    <td className="px-3 py-3" colSpan={8}>
                      Totales
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {fmt(libro.totales.totalBs)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {fmt(libro.totales.exentoBs)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {fmt(libro.totales.baseBs)}
                    </td>
                    <td className="px-3 py-3" />
                    <td className="px-3 py-3 text-right tabular-nums">
                      {fmt(libro.totales.ivaBs)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Resumen (formato del contador) */}
      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-border text-muted-foreground border-b text-left text-xs uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3">Resumen</th>
                <th className="px-4 py-3 text-right">Base imponible</th>
                <th className="px-4 py-3 text-right">Crédito fiscal</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              <tr>
                <td className="px-4 py-2">Compras exentas y/o sin derecho a crédito fiscal</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {fmt(libro.resumen.exentas.baseBs)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {fmt(libro.resumen.exentas.creditoBs)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2">Compras importación sólo alícuota general</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {fmt(libro.resumen.importacion.baseBs)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {fmt(libro.resumen.importacion.creditoBs)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2">Compras internas sólo alícuota general</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {fmt(libro.resumen.internasGeneral.baseBs)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {fmt(libro.resumen.internasGeneral.creditoBs)}
                </td>
              </tr>
            </tbody>
            <tfoot className="border-border bg-surface-2 border-t font-semibold">
              <tr>
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {fmt(libro.resumen.exentas.baseBs + libro.resumen.internasGeneral.baseBs)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {fmt(libro.resumen.internasGeneral.creditoBs)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <p className="text-muted-foreground text-xs">
        Los datos de cada factura (tipo, N° de factura, N° de control, base, exento y %) se cargan
        al registrar la compra o desde su detalle. El IVA y el total los calcula el sistema al
        céntimo. Revisa el libro con tu contador antes de declararlo.
      </p>
    </div>
  );
}
