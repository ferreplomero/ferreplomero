import { type NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getTimezoneNegocio } from "@/lib/minimarket/timezone";
import { fmtFechaHora, hoyEnTz } from "@/lib/minimarket/date-format";
import { agregarHoja, respuestaXlsx } from "@/lib/minimarket/reportes/excel-plantilla";
import { getLibroCompras, type FilaLibroCompras } from "@/lib/minimarket/data/libro-compras";

export const runtime = "nodejs";

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) =>
  new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const fechaVe = (ymd: string) => {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
};

/** Exporta el Libro de Compras IVA (PDF imprimible u hoja de Excel). */
export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  const tenantId = session?.activeTenant?.id;
  if (!session || !tenantId) return new NextResponse("No autorizado", { status: 401 });

  const sp = request.nextUrl.searchParams;
  const tipoParam = sp.get("tipo");
  const tipo = tipoParam === "excel" || tipoParam === "csv" ? tipoParam : "pdf";

  const supabase = await createClient();
  const tz = await getTimezoneNegocio(supabase, tenantId);
  const hoy = hoyEnTz(tz);
  const desdeParam = sp.get("desde") ?? "";
  const hastaParam = sp.get("hasta") ?? "";
  const desde = FECHA_RE.test(desdeParam) ? desdeParam : `${hoy.slice(0, 8)}01`;
  const hasta = FECHA_RE.test(hastaParam) ? hastaParam : hoy;

  const [libro, { data: negocioCfg }] = await Promise.all([
    getLibroCompras(supabase, tenantId, { desde, hasta }, tz),
    supabase
      .from("mm_config_negocio")
      .select("nombre_comercial, rif")
      .eq("tenant_id", tenantId)
      .maybeSingle(),
  ]);
  const negocio = {
    nombre: negocioCfg?.nombre_comercial || "Mi negocio",
    rif: negocioCfg?.rif ?? null,
  };
  const generado = fmtFechaHora(new Date().toISOString(), tz);
  const { filas, totales, resumen } = libro;

  if (tipo === "csv") {
    // Separador ";" y coma decimal: así lo abre bien Excel en español (Venezuela).
    const cel = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const num = (n: number) => n.toFixed(2).replace(".", ",");
    const lineas = [
      cel(
        `Libro de Compras I.V.A. - ${negocio.nombre}${negocio.rif ? ` - RIF ${negocio.rif}` : ""}`,
      ),
      `Desde: ${fechaVe(desde)};Hasta: ${fechaVe(hasta)};Condiciones: Contado/Crédito`,
      "",
      [
        "Fecha",
        "R.I.F.",
        "Descripción",
        "Planilla de importación",
        "Tipo",
        "Documento",
        "No. Control",
        "No. Factura afectada",
        "Total impuesto incluido",
        "Sin derecho a crédito",
        "Base imponible",
        "%",
        "Impuesto I.V.A.",
      ].join(";"),
      ...filas.map((f) =>
        [
          fechaVe(f.fecha),
          cel(f.rif ?? ""),
          cel(f.proveedor),
          "",
          f.docTipo,
          cel(f.docNumero),
          cel(f.docControl ?? ""),
          cel(f.docAfectada ?? ""),
          num(f.totalBs),
          num(f.exentoBs),
          num(f.baseBs),
          num(f.alicuotaPct),
          num(f.ivaBs),
        ].join(";"),
      ),
      [
        "Totales",
        ...Array<string>(7).fill(""),
        num(totales.totalBs),
        num(totales.exentoBs),
        num(totales.baseBs),
        "",
        num(totales.ivaBs),
      ].join(";"),
      "",
      ";Base imponible;Crédito fiscal",
      `Compras exentas y/o sin derecho a crédito fiscal;${num(resumen.exentas.baseBs)};${num(resumen.exentas.creditoBs)}`,
      `Compras importación sólo alícuota general;${num(resumen.importacion.baseBs)};${num(resumen.importacion.creditoBs)}`,
      `Compras internas sólo alícuota general;${num(resumen.internasGeneral.baseBs)};${num(resumen.internasGeneral.creditoBs)}`,
    ];
    // BOM para que Excel reconozca los acentos (UTF-8).
    return new NextResponse("﻿" + lineas.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="libro-compras_${desde}_${hasta}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (tipo === "excel") {
    const wb = new ExcelJS.Workbook();
    wb.creator = negocio.nombre;
    agregarHoja<FilaLibroCompras>(wb, {
      nombre: "Libro de Compras",
      titulo: "Libro de Compras I.V.A.",
      negocio,
      subtitulos: [
        `Desde: ${fechaVe(desde)} · Hasta: ${fechaVe(hasta)} · Condiciones: Contado/Crédito`,
        `${filas.length} documentos · Generado: ${generado}`,
      ],
      filas,
      columnas: [
        { titulo: "Fecha", ancho: 11, tipo: "texto", valor: (f) => fechaVe(f.fecha) },
        { titulo: "R.I.F.", ancho: 14, tipo: "texto", valor: (f) => f.rif ?? "" },
        { titulo: "Descripción", ancho: 30, tipo: "texto", valor: (f) => f.proveedor },
        { titulo: "Planilla de importación", ancho: 12, tipo: "texto", valor: () => "" },
        { titulo: "Tipo", ancho: 6, tipo: "texto", valor: (f) => f.docTipo },
        { titulo: "Documento", ancho: 13, tipo: "texto", valor: (f) => f.docNumero },
        { titulo: "No. Control", ancho: 13, tipo: "texto", valor: (f) => f.docControl ?? "" },
        {
          titulo: "No. Factura afectada",
          ancho: 13,
          tipo: "texto",
          valor: (f) => f.docAfectada ?? "",
        },
        { titulo: "Total impuesto incluido", ancho: 16, tipo: "bs", valor: (f) => f.totalBs },
        { titulo: "Sin derecho a crédito", ancho: 14, tipo: "bs", valor: (f) => f.exentoBs },
        { titulo: "Base imponible", ancho: 16, tipo: "bs", valor: (f) => f.baseBs },
        { titulo: "%", ancho: 7, tipo: "tasa", valor: (f) => f.alicuotaPct },
        { titulo: "Impuesto I.V.A.", ancho: 15, tipo: "bs", valor: (f) => f.ivaBs },
      ],
      totales: [
        "Totales",
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        totales.totalBs,
        totales.exentoBs,
        totales.baseBs,
        null,
        totales.ivaBs,
      ],
    });

    const ws = wb.getWorksheet("Libro de Compras");
    if (ws) {
      const r0 = ws.rowCount + 2;
      const filasResumen: [string, number, number][] = [
        [
          "Total: Compras exentas y/o sin derecho a crédito fiscal",
          resumen.exentas.baseBs,
          resumen.exentas.creditoBs,
        ],
        [
          "Compras importación sólo alícuota general",
          resumen.importacion.baseBs,
          resumen.importacion.creditoBs,
        ],
        [
          "Compras internas sólo alícuota general",
          resumen.internasGeneral.baseBs,
          resumen.internasGeneral.creditoBs,
        ],
      ];
      ws.getRow(r0).values = [
        "",
        "",
        "Resumen",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Base imponible",
        "",
        "Crédito fiscal",
      ];
      ws.getRow(r0).font = { bold: true };
      filasResumen.forEach(([label, base, credito], i) => {
        const row = ws.getRow(r0 + 1 + i);
        row.getCell(3).value = label;
        row.getCell(11).value = base;
        row.getCell(11).numFmt = '"Bs" #,##0.00';
        row.getCell(13).value = credito;
        row.getCell(13).numFmt = '"Bs" #,##0.00';
      });
    }

    return respuestaXlsx(await wb.xlsx.writeBuffer(), `libro-compras_${desde}_${hasta}.xlsx`);
  }

  const filasHtml =
    filas
      .map(
        (f) => `<tr>
  <td>${fechaVe(f.fecha)}</td><td>${escapeHtml(f.rif ?? "")}</td><td>${escapeHtml(f.proveedor)}</td>
  <td></td><td>${escapeHtml(f.docTipo)}</td><td>${escapeHtml(f.docNumero)}</td>
  <td>${escapeHtml(f.docControl ?? "")}</td><td>${escapeHtml(f.docAfectada ?? "")}</td>
  <td class="r">${fmt(f.totalBs)}</td><td class="r">${fmt(f.exentoBs)}</td>
  <td class="r">${fmt(f.baseBs)}</td><td class="r">${fmt(f.alicuotaPct)}</td><td class="r">${fmt(f.ivaBs)}</td>
</tr>`,
      )
      .join("") ||
    '<tr><td colspan="13" style="text-align:center;color:#888;padding:14px">Sin facturas de compra en el período</td></tr>';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Libro de Compras ${fechaVe(desde)} - ${fechaVe(hasta)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:9.5px;color:#111;padding:20px}
  .top{display:flex;justify-content:space-between;margin-bottom:14px}
  .top h1{font-size:14px}
  .top .meta td{padding:1px 6px;border:none;font-size:10px}
  h2{font-size:13px;margin:6px 0 4px}
  .filtros{font-size:10px;line-height:1.5;margin-bottom:8px}
  table.libro{width:100%;border-collapse:collapse}
  table.libro th{background:#d9d9d9;color:#1f3a93;font-weight:normal;text-align:left;padding:3px 4px;font-size:9px;vertical-align:bottom}
  table.libro td{padding:3px 4px;white-space:nowrap}
  table.libro tfoot td{border-top:1.5px solid #111;font-weight:bold}
  .r{text-align:right}
  table.resumen{margin:16px 0 0 auto;border-collapse:collapse;font-size:9.5px}
  table.resumen th{background:#d9d9d9;color:#1f3a93;font-weight:normal;padding:3px 8px;text-align:left}
  table.resumen td{padding:3px 8px}
  table.resumen tfoot td{border-top:1.5px solid #111}
  @media print{@page{size:A4 landscape;margin:10mm}body{padding:0}}
</style>
</head>
<body>
<div class="top">
  <div>
    <h1>${escapeHtml(negocio.nombre)}</h1>
    <div>N.I.T. /R.I.F. ${escapeHtml(negocio.rif ?? "")}</div>
  </div>
  <table class="meta"><tr><td><b>Generado:</b></td><td>${escapeHtml(generado)}</td></tr></table>
</div>
<h2>Libro de Compras I.V.A.</h2>
<div class="filtros">
  Desde : ${fechaVe(desde)}<br>Hasta : ${fechaVe(hasta)}<br>Descripción : I.V.A(%)<br>Condiciones : Contado/Crédito
</div>
<table class="libro">
  <thead><tr>
    <th>Fecha</th><th>R.I.F.</th><th>Descripción</th><th>Planilla de Importación</th><th>Tipo</th>
    <th>Documento</th><th>No. Control</th><th>No. Factura Afectada</th><th class="r">Total Impuesto Incluido</th>
    <th class="r">Sin Derecho a Crédito</th><th class="r">Base Imponible</th><th class="r">%</th><th class="r">Impuesto I.V.A.</th>
  </tr></thead>
  <tbody>${filasHtml}</tbody>
  <tfoot><tr>
    <td colspan="8"></td><td class="r">${fmt(totales.totalBs)}</td><td class="r">${fmt(totales.exentoBs)}</td>
    <td class="r">${fmt(totales.baseBs)}</td><td></td><td class="r">${fmt(totales.ivaBs)}</td>
  </tr></tfoot>
</table>
<table class="resumen">
  <thead><tr><th></th><th class="r">Base Imponible</th><th class="r">Crédito Fiscal</th></tr></thead>
  <tbody>
    <tr><td>Total : Compras Exentas y/o sin derecho a crédito fiscal :</td><td class="r">${fmt(resumen.exentas.baseBs)}</td><td class="r">${fmt(resumen.exentas.creditoBs)}</td></tr>
    <tr><td>Compras Importación sólo alicuota General :</td><td class="r">${fmt(resumen.importacion.baseBs)}</td><td class="r">${fmt(resumen.importacion.creditoBs)}</td></tr>
    <tr><td>Compras Internas sólo alicuota General :</td><td class="r">${fmt(resumen.internasGeneral.baseBs)}</td><td class="r">${fmt(resumen.internasGeneral.creditoBs)}</td></tr>
  </tbody>
  <tfoot><tr><td></td><td class="r">${fmt(resumen.exentas.baseBs + resumen.internasGeneral.baseBs)}</td><td class="r">${fmt(resumen.internasGeneral.creditoBs)}</td></tr></tfoot>
</table>
<script>window.onload=function(){window.print()}</script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": "inline",
      "Cache-Control": "no-store",
    },
  });
}
