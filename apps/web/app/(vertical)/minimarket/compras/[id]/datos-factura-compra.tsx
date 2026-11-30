"use client";

import * as React from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Pencil } from "lucide-react";
import { Button, Card, Dialog, DialogContent } from "@arkiteq/ui";
import { SubmitButton } from "@/components/auth/submit-button";
import {
  DatosFacturaFields,
  type DatosFacturaIniciales,
} from "@/components/minimarket/compras/datos-factura-fields";
import { actualizarDatosFiscalesCompra, type CompraResult } from "../actions";

interface DatosFacturaCompraProps {
  compraId: string;
  /** Fecha de la compra en la zona del negocio (YYYY-MM-DD). */
  fecha: string;
  totalUsd: number;
  ivaPctDefault: number;
  puedeEditar: boolean;
  datos: DatosFacturaIniciales & { ivaBs: number | null; totalDocBs: number | null };
}

const fmt = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : `Bs ${new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n))}`;

/** Bloque "Datos de la factura" del detalle de la compra (Libro de Compras IVA). */
export function DatosFacturaCompra({
  compraId,
  fecha,
  totalUsd,
  ivaPctDefault,
  puedeEditar,
  datos,
}: DatosFacturaCompraProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const action = React.useMemo(
    () => actualizarDatosFiscalesCompra.bind(null, compraId),
    [compraId],
  );
  const [state, formAction] = useActionState<CompraResult, FormData>(action, {});

  React.useEffect(() => {
    if (state.ok) {
      setOpen(false);
      router.refresh();
    }
  }, [state, router]);

  const tieneFactura = Boolean(datos.docNumero);

  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="text-muted-foreground size-4" aria-hidden />
          <h2 className="text-heading font-medium">Datos de la factura (libro de compras)</h2>
        </div>
        {puedeEditar ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            <Pencil className="size-3.5" aria-hidden />
            {tieneFactura ? "Editar" : "Agregar"}
          </Button>
        ) : null}
      </div>

      {tieneFactura ? (
        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground text-xs">Tipo</dt>
            <dd className="text-heading">{datos.docTipo ?? "FAC"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">N° factura</dt>
            <dd className="text-heading tabular-nums">{datos.docNumero}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">N° control</dt>
            <dd className="text-heading tabular-nums">{datos.docControl ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Factura afectada</dt>
            <dd className="text-heading tabular-nums">{datos.docAfectada ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Base imponible</dt>
            <dd className="text-heading tabular-nums">{fmt(datos.baseBs)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Exento</dt>
            <dd className="text-heading tabular-nums">{fmt(datos.exentoBs ?? 0)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">IVA ({datos.alicuotaPct ?? 0} %)</dt>
            <dd className="text-heading tabular-nums">{fmt(datos.ivaBs)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Total impuesto incluido</dt>
            <dd className="text-heading font-semibold tabular-nums">{fmt(datos.totalDocBs)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-muted-foreground text-sm">
          Sin N° de factura: esta compra no aparece en el libro de compras.
        </p>
      )}

      {puedeEditar ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-3xl">
            <form action={formAction} className="space-y-4">
              <div>
                <p className="text-heading font-medium">Datos de la factura</p>
                <p className="text-muted-foreground text-xs">
                  Solo cambia el libro de compras: no toca inventario, costos, deudas, caja ni
                  bancos. Deja el N° de factura vacío para sacarla del libro.
                </p>
              </div>
              <DatosFacturaFields
                totalUsd={totalUsd}
                fecha={fecha}
                ivaPctDefault={ivaPctDefault}
                iniciales={datos}
                fieldErrors={state.fieldErrors}
              />
              {state.error ? (
                <p role="alert" className="bg-danger/10 text-danger rounded-md px-3 py-2 text-sm">
                  {state.error}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
                <SubmitButton>Guardar</SubmitButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </Card>
  );
}
