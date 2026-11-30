import { redirect } from "next/navigation";

/** El Libro de Compras ahora es una sección propia del menú. */
export default function LibroComprasReportesRedirect() {
  redirect("/minimarket/libro-compras");
}
