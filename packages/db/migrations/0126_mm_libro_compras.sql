-- =============================================================================
-- 0126 - Libro de Compras IVA (comentarios en ASCII plano a proposito: ver
-- 0032/0033/0035/0036, tildes rompen el parser al pegar en el SQL Editor).
--
-- El libro de compras fiscal necesita datos que el sistema no guardaba:
--   mm_proveedores.rif  -> RIF del proveedor.
--   mm_compras.doc_*    -> tipo de documento (FAC/NC/ND), numero de factura,
--                          numero de control y factura afectada (NC/ND).
--   mm_compras.*_bs     -> montos de la factura en Bs, congelados:
--     tasa_doc     tasa usada para sugerir la base (referencia)
--     base_bs      base imponible (editable por el admin)
--     exento_bs    compras exentas / sin derecho a credito fiscal
--     alicuota_pct % de IVA de la factura
--     iva_bs       round(base_bs * alicuota_pct / 100, 2) (lo calcula el servidor)
--     total_doc_bs base_bs + exento_bs + iva_bs (total impuesto incluido)
--
-- Todo es nullable/default: compras existentes NO cambian, y total_usd,
-- iva_usd, igtf_usd (inventario, costos, finanzas, deudas) siguen igual.
-- Solo entran al libro las compras con doc_numero cargado.
-- =============================================================================

alter table public.mm_proveedores
  add column if not exists rif text check (rif is null or char_length(rif) <= 20);

alter table public.mm_compras
  add column if not exists doc_tipo text not null default 'FAC'
    check (doc_tipo in ('FAC', 'NC', 'ND'));
alter table public.mm_compras
  add column if not exists doc_numero text check (doc_numero is null or char_length(doc_numero) <= 40);
alter table public.mm_compras
  add column if not exists doc_control text check (doc_control is null or char_length(doc_control) <= 40);
alter table public.mm_compras
  add column if not exists doc_afectada text check (doc_afectada is null or char_length(doc_afectada) <= 40);
alter table public.mm_compras
  add column if not exists tasa_doc numeric(14, 4);
alter table public.mm_compras
  add column if not exists base_bs numeric(16, 2);
alter table public.mm_compras
  add column if not exists exento_bs numeric(16, 2) not null default 0;
alter table public.mm_compras
  add column if not exists alicuota_pct numeric(5, 2);
alter table public.mm_compras
  add column if not exists iva_bs numeric(16, 2);
alter table public.mm_compras
  add column if not exists total_doc_bs numeric(16, 2);

create index if not exists mm_compras_libro_idx
  on public.mm_compras (tenant_id, fecha)
  where doc_numero is not null;

-- Registro en el historial de migraciones.
create table if not exists public.schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);
insert into public.schema_migrations (version) values ('0126_mm_libro_compras.sql')
on conflict (version) do nothing;

NOTIFY pgrst, 'reload schema';
