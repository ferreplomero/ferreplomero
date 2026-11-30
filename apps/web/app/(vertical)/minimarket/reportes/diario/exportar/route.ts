import { type NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getTimezoneNegocio } from "@/lib/minimarket/timezone";
import { fmtFechaHora, fmtHora } from "@/lib/minimarket/date-format";
import { agregarHoja, respuestaXlsx } from "@/lib/minimarket/reportes/excel-plantilla";
import { resolverRangoReporte } from "@/lib/minimarket/reportes/rango";
import { getReporteDiario } from "@/lib/minimarket/data/reporte-diario";
import type { Desglose } from "@/lib/minimarket/reportes/desglose-ventas";

export const runtime = "nodejs";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) =>
  new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const fechaVe = (ymd: string) => {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
};

/** Conceptos del desglose en USD y Bs (mismo orden que la pantalla). */
const CONCEPTOS: { label: string; usd: keyof Desglose; bs: keyof Desglose }[] = [
  { label: "Subtotal bruto", usd: "brutoUsd", bs: "brutoBs" },
  { label: "Descuento", usd: "descuentoUsd", bs: "descuentoBs" },
  { label: "Base imponible", usd: "baseUsd", bs: "baseBs" },
  { label: "IVA", usd: "ivaUsd", bs: "ivaBs" },
  { label: "IGTF", usd: "igtfUsd", bs: "igtfBs" },
  { label: "Total sin IVA", usd: "totalSinIvaUsd", bs: "totalSinIvaBs" },
  { label: "Total con IVA", usd: "totalUsd", bs: "totalBs" },
];

/** Exporta el Reporte diario de ventas (PDF imprimible, Excel o CSV). */
export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  const tenantId = session?.activeTenant?.id;
  if (!session || !tenantId) return new NextResponse("No autorizado", { status: 401 });

  const sp = request.nextUrl.searchParams;
  const tipoParam = sp.get("tipo");
  const tipo = tipoParam === "excel" || tipoParam === "csv" ? tipoParam : "pdf";

  const supabase = await createClient();
  const tz = await getTimezoneNegocio(supabase, tenantId);
  const { rango } = resolverRangoReporte(
    { periodo: "hoy", desde: sp.get("desde"), hasta: sp.get("hasta") },
    tz,
  );

  const [{ data: negocioCfg }, { data: sucursales }] = await Promise.all([
    supabase
      .from("mm_config_negocio")
      .select("nombre_comercial, rif")
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    supabase
      .from("mm_sucursales")
      .select("id, nombre")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null),
  ]);
  const sucursalSel = (sucursales ?? []).find((x) => x.id === sp.get("sucursal")) ?? null;
  const sucursalId = sucursalSel?.id ?? null;
  const sucursalLabel = sucursalSel ? `Sucursal: ${sucursalSel.nombre}` : "Todas las sucursales";
  const negocio = {
    nombre: negocioCfg?.nombre_comercial || "Mi negocio",
    rif: negocioCfg?.rif ?? null,
  };

  const { ventas, porDia, totales } = await getReporteDiario(
    supabase,
    tenantId,
    rango,
    tz,
    sucursalId,
  );
  const variosDias = rango.desde !== rango.hasta;
  const periodoTxt = variosDias
    ? `Del ${fechaVe(rango.desde)} al ${fechaVe(rango.hasta)}`
    : fechaVe(rango.desde);
  const generado = fmtFechaHora(new Date().toISOString(), tz);
  const archivo = `reporte-diario_${rango.desde}${variosDias ? `_${rango.hasta}` : ""}`;
  const ventaTxt = (v: (typeof ventas)[number]) => v.numeroDocumento ?? "";
  const momento = (v: (typeof ventas)[number]) =>
    `${variosDias ? `${fechaVe(v.dia)} ` : ""}${fmtHora(v.fecha, tz)}`;

  if (tipo === "csv") {
    // Separador ";" y coma decimal: así lo abre bien Excel en español (Venezuela).
    const cel = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const n = (x: number) => x.toFixed(2).replace(".", ",");
    const enc = [
      "Fecha",
      "Hora",
      "N.º",
      "Cliente",
      "Sucursal",
      "Tasa",
      ...CONCEPTOS.flatMap((c) => [`${c.label} USD`, `${c.label} Bs`]),
    ];
    const montos = (d: Desglose) => CONCEPTOS.flatMap((c) => [n(d[c.usd]), n(d[c.bs])]);
    const lineas = [
      enc.map(cel).join(";"),
      ...ventas.map((v) =>
        [
          fechaVe(v.dia),
          fmtHora(v.fecha, tz),
          cel(ventaTxt(v)),
          cel(v.cliente),
          cel(v.sucursal),
          v.tasa.toFixed(4).replace(".", ","),
          ...montos(v.desglose),
        ].join(";"),
      ),
      ["TOTALES", "", "", "", "", "", ...montos(totales)].join(";"),
    ];
    return new NextResponse(`${String.fromCharCode(0xfeff)}${lineas.join("\r\n")}\r\n`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${archivo}.csv"`,
      },
    });
  }

  if (tipo === "excel") {
    const wb = new ExcelJS.Workbook();
    wb.creator = negocio.nombre;
    const colsMontos = <T extends { desglose: Desglose }>() =>
      CONCEPTOS.flatMap((c) => [
        {
          titulo: `${c.label} USD`,
          ancho: 14,
          tipo: "usd" as const,
          valor: (f: T) => f.desglose[c.usd],
        },
        {
          titulo: `${c.label} Bs`,
          ancho: 17,
          tipo: "bs" as const,
          valor: (f: T) => f.desglose[c.bs],
        },
      ]);
    const totMontos = CONCEPTOS.flatMap((c) => [totales[c.usd], totales[c.bs]]);
    const subtitulos = [
      `${periodoTxt} · ${sucursalLabel}`,
      `${ventas.length} ventas completadas · Generado: ${generado}`,
      "Montos congelados de cada venta (su tasa, su IVA y su descuento).",
    ];

    agregarHoja(wb, {
      nombre: "Ventas",
      titulo: "Reporte diario de ventas",
      negocio,
      subtitulos,
      filas: ventas,
      columnas: [
        { titulo: "Fecha", ancho: 12, tipo: "texto", valor: (v) => fechaVe(v.dia) },
        { titulo: "Hora", ancho: 10, tipo: "texto", valor: (v) => fmtHora(v.fecha, tz) },
        { titulo: "N.º", ancho: 12, tipo: "texto", valor: ventaTxt },
        { titulo: "Cliente", ancho: 24, tipo: "texto", valor: (v) => v.cliente },
        { titulo: "Sucursal", ancho: 16, tipo: "texto", valor: (v) => v.sucursal },
        { titulo: "Tasa (Bs/USD)", ancho: 13, tipo: "tasa", valor: (v) => v.tasa },
        ...colsMontos<(typeof ventas)[number]>(),
      ],
      totales: ["TOTALES", null, null, null, null, null, ...totMontos],
    });
    if (variosDias) {
      agregarHoja(wb, {
        nombre: "Por día",
        titulo: "Totales por día",
        negocio,
        subtitulos,
        filas: porDia,
        columnas: [
          { titulo: "Día", ancho: 12, tipo: "texto", valor: (d) => fechaVe(d.dia) },
          { titulo: "Ventas", ancho: 9, tipo: "entero", valor: (d) => d.numVentas },
          ...colsMontos<(typeof porDia)[number]>(),
        ],
        totales: ["TOTALES", ventas.length, ...totMontos],
      });
    }
    const buffer = await wb.xlsx.writeBuffer();
    return respuestaXlsx(buffer, `${archivo}.xlsx`);
  }

  // PDF imprimible.
  const resumen = CONCEPTOS.map(
    (c) =>
      `<tr${c.usd === "totalUsd" ? ' class="fuerte"' : ""}><td>${c.label}</td><td class="r">${fmt(totales[c.usd])}</td><td class="r">${fmt(totales[c.bs])}</td></tr>`,
  ).join("");
  const celdas = (d: Desglose) =>
    CONCEPTOS.map(
      (c) => `<td class="r">${fmt(d[c.usd])}<br><span class="bs">${fmt(d[c.bs])}</span></td>`,
    ).join("");
  const encMontos = CONCEPTOS.map((c) => `<th class="r">${c.label}</th>`).join("");
  const tablaDias = variosDias
    ? `<h2>Totales por día</h2><table><thead><tr><th>Día</th><th class="r">Ventas</th>${encMontos}</tr></thead><tbody>${porDia
        .map(
          (d) =>
            `<tr><td>${fechaVe(d.dia)}</td><td class="r">${d.numVentas}</td>${celdas(d.desglose)}</tr>`,
        )
        .join(
          "",
        )}</tbody><tfoot><tr><td>Totales</td><td class="r">${ventas.length}</td>${celdas(totales)}</tr></tfoot></table>`
    : "";
  const tablaVentas = `<h2>Detalle por venta <span class="bs">(USD y debajo Bs)</span></h2><table><thead><tr><th>Hora</th><th>N.º</th><th>Cliente</th><th class="r">Tasa</th>${encMontos}</tr></thead><tbody>${ventas
    .map(
      (v) =>
        `<tr><td>${escapeHtml(momento(v))}</td><td>${escapeHtml(ventaTxt(v))}</td><td>${escapeHtml(v.cliente)}</td><td class="r">${fmt(v.tasa)}</td>${celdas(v.desglose)}</tr>`,
    )
    .join(
      "",
    )}</tbody><tfoot><tr><td colspan="4">Totales</td>${celdas(totales)}</tr></tfoot></table>`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Reporte diario de ventas</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:10px;color:#111;padding:24px}
  h1{font-size:17px;margin-bottom:2px}
  h2{font-size:12px;margin:18px 0 6px;border-bottom:1px solid #ccc;padding-bottom:4px}
  .meta{color:#555;font-size:10px;margin-bottom:12px}
  table{width:100%;border-collapse:collapse;margin-bottom:8px}
  th{background:#f4f4f4;text-align:left;padding:4px 6px;font-size:9px;border:1px solid #ddd}
  td{padding:3px 6px;border:1px solid #e8e8e8;vertical-align:top}
  tfoot td,.fuerte td{background:#f4f4f4;font-weight:700}
  .r{text-align:right;white-space:nowrap}
  .bs{color:#666;font-size:9px;font-weight:400}
  .resumen{max-width:420px}
  @media print{@page{size:A4 landscape;margin:10mm}body{padding:0}}
</style>
</head>
<body>
<h1>Reporte diario de ventas</h1>
<p class="meta">${escapeHtml(negocio.nombre)}${negocio.rif ? ` · RIF ${escapeHtml(negocio.rif)}` : ""} · ${periodoTxt} · ${escapeHtml(sucursalLabel)} · ${ventas.length} ventas · Generado: ${generado}</p>
<h2>Totales</h2>
<table class="resumen"><thead><tr><th>Concepto</th><th class="r">USD</th><th class="r">Bs</th></tr></thead><tbody>${resumen}</tbody></table>
${tablaDias}
${tablaVentas}
<p class="meta" style="margin-top:12px">Montos congelados de cada venta (su tasa, su IVA y su descuento). Comprobante interno — no es un libro fiscal.</p>
<script>window.onload=function(){window.print()}</script>
</body>
</html>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="${archivo}.html"`,
    },
  });
}
