"use client";

import * as React from "react";
import { Input, Label } from "@arkiteq/ui";
import { obtenerTasaParaFecha } from "@/app/(vertical)/minimarket/reportes/tasa-fecha-action";
import { formatMaskedAmount, parseMaskedInput } from "@/lib/minimarket/currency-mask";
import {
  baseSugeridaBs,
  calcularDocumentoCompra,
  TIPO_DOCUMENTO_LABEL,
  TIPOS_DOCUMENTO_COMPRA,
  type TipoDocumentoCompra,
} from "@/lib/minimarket/libro-compras";

const SELECT_CLASS =
  "border-border bg-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 text-sm focus-visible:outline-none focus-visible:ring-2";

export interface DatosFacturaIniciales {
  docTipo?: string | null;
  docNumero?: string | null;
  docControl?: string | null;
  docAfectada?: string | null;
  tasaDoc?: number | null;
  baseBs?: number | null;
  exentoBs?: number | null;
  alicuotaPct?: number | null;
}

interface DatosFacturaFieldsProps {
  /** Costo de la mercancía en USD (sin IVA): con la tasa de la fecha sugiere la base en Bs. */
  totalUsd: number;
  /** Fecha de la factura (YYYY-MM-DD): define la tasa usada para sugerir la base. */
  fecha: string;
  /** % de IVA por defecto (configuración del negocio). */
  ivaPctDefault: number;
  iniciales?: DatosFacturaIniciales;
  fieldErrors?: Record<string, string>;
}

const aTexto = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(Number(n)) ? "" : Number(n).toFixed(2);

/**
 * Campos fiscales de la factura del proveedor para el Libro de Compras.
 * La base imponible se precarga (costo USD × tasa de la fecha) mientras el
 * usuario no la toque; desde que la escribe, manda lo que escribió. IVA y
 * total son solo vista previa: el servidor los recalcula con la misma función.
 */
export function DatosFacturaFields({
  totalUsd,
  fecha,
  ivaPctDefault,
  iniciales,
  fieldErrors = {},
}: DatosFacturaFieldsProps) {
  const tipoInicial = iniciales?.docTipo ?? "";
  const [tipo, setTipo] = React.useState<TipoDocumentoCompra>(
    (TIPOS_DOCUMENTO_COMPRA as readonly string[]).includes(tipoInicial)
      ? (tipoInicial as TipoDocumentoCompra)
      : "FAC",
  );
  const [tasa, setTasa] = React.useState<number | null>(iniciales?.tasaDoc ?? null);
  const [baseEditada, setBaseEditada] = React.useState(
    iniciales?.baseBs !== null && iniciales?.baseBs !== undefined,
  );
  const [base, setBase] = React.useState(aTexto(iniciales?.baseBs));
  const [exento, setExento] = React.useState(aTexto(iniciales?.exentoBs ?? 0));
  const [alicuota, setAlicuota] = React.useState(
    String(iniciales?.alicuotaPct ?? ivaPctDefault ?? 16),
  );

  // Tasa de la fecha de la factura (histórica si es pasada).
  React.useEffect(() => {
    if (!fecha) return;
    let vigente = true;
    obtenerTasaParaFecha(fecha)
      .then((t) => {
        if (vigente && t) setTasa(t.valor);
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [fecha]);

  // Mientras el usuario no edite la base, se mantiene sugerida.
  React.useEffect(() => {
    if (baseEditada || !tasa) return;
    const sugerida = baseSugeridaBs(totalUsd, tasa);
    setBase(sugerida > 0 ? sugerida.toFixed(2) : "");
  }, [baseEditada, tasa, totalUsd]);

  const montos = calcularDocumentoCompra({
    baseBs: Number(base) || 0,
    exentoBs: Number(exento) || 0,
    alicuotaPct: Number(alicuota) || 0,
  });
  const fmt = (n: number) =>
    new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      n,
    );

  return (
    <div className="space-y-4">
      <input type="hidden" name="tasa_doc" value={tasa ?? ""} />
      <input type="hidden" name="base_bs" value={base} />
      <input type="hidden" name="exento_bs" value={exento} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="doc_tipo">Tipo</Label>
          <select
            id="doc_tipo"
            name="doc_tipo"
            className={SELECT_CLASS}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoDocumentoCompra)}
          >
            {TIPOS_DOCUMENTO_COMPRA.map((t) => (
              <option key={t} value={t}>
                {t} — {TIPO_DOCUMENTO_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doc_numero">N° de factura (documento)</Label>
          <Input
            id="doc_numero"
            name="doc_numero"
            maxLength={40}
            placeholder="00020321"
            defaultValue={iniciales?.docNumero ?? ""}
          />
          {fieldErrors.doc_numero ? (
            <p className="text-danger text-xs">{fieldErrors.doc_numero}</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doc_control">N° de control</Label>
          <Input
            id="doc_control"
            name="doc_control"
            maxLength={40}
            placeholder="00037801"
            defaultValue={iniciales?.docControl ?? ""}
          />
        </div>
        {tipo !== "FAC" ? (
          <div className="space-y-1.5">
            <Label htmlFor="doc_afectada">N° factura afectada</Label>
            <Input
              id="doc_afectada"
              name="doc_afectada"
              maxLength={40}
              defaultValue={iniciales?.docAfectada ?? ""}
            />
            {fieldErrors.doc_afectada ? (
              <p className="text-danger text-xs">{fieldErrors.doc_afectada}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="base_bs_input">Base imponible (Bs)</Label>
          <Input
            id="base_bs_input"
            inputMode="numeric"
            value={formatMaskedAmount(base)}
            onChange={(e) => {
              setBaseEditada(true);
              setBase(parseMaskedInput(e.target.value));
            }}
            className="text-right tabular-nums"
          />
          <p className="text-muted-foreground text-xs">
            {baseEditada ? (
              <button
                type="button"
                className="text-accent-600 hover:underline"
                onClick={() => setBaseEditada(false)}
                disabled={!tasa}
              >
                Volver a la sugerida
              </button>
            ) : tasa ? (
              `Sugerida: costo × tasa ${fmt(tasa)}. Corrígela con el monto de la factura.`
            ) : (
              "Escribe la base que dice la factura."
            )}
          </p>
          {fieldErrors.base_bs ? (
            <p className="text-danger text-xs">{fieldErrors.base_bs}</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="exento_bs_input">Exento / sin derecho a crédito (Bs)</Label>
          <Input
            id="exento_bs_input"
            inputMode="numeric"
            value={formatMaskedAmount(exento)}
            onChange={(e) => setExento(parseMaskedInput(e.target.value))}
            className="text-right tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="alicuota_pct">% IVA</Label>
          <Input
            id="alicuota_pct"
            name="alicuota_pct"
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={alicuota}
            onChange={(e) => setAlicuota(e.target.value)}
            className="text-right tabular-nums"
          />
        </div>
      </div>

      <dl className="bg-surface-2 grid grid-cols-2 gap-3 rounded-md p-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground text-xs">Base imponible</dt>
          <dd className="text-heading tabular-nums">Bs {fmt(montos.baseBs)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Exento</dt>
          <dd className="text-heading tabular-nums">Bs {fmt(montos.exentoBs)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">IVA ({fmt(montos.alicuotaPct)} %)</dt>
          <dd className="text-heading tabular-nums">Bs {fmt(montos.ivaBs)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Total impuesto incluido</dt>
          <dd className="text-heading font-semibold tabular-nums">Bs {fmt(montos.totalBs)}</dd>
        </div>
      </dl>
    </div>
  );
}
