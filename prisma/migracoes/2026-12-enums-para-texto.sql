-- Barbearia Cout — conversão segura dos enums ServicoBase/PlanoId para texto.
--
-- POR QUE: serviços e planos passaram a ser criados pelo barbeiro no /admin,
-- então os códigos não podem mais ser um enum fixo do Postgres. O `prisma db push`
-- sozinho faria DROP + ADD dessas colunas (perdendo os dados); aqui o tipo é
-- convertido no lugar, preservando todos os valores.
--
-- ORDEM:
--   1. npx tsx prisma/scripts/backup.ts
--   2. npx prisma db execute --file prisma/migracoes/2026-12-enums-para-texto.sql
--   3. npx prisma db push            (SEM --accept-data-loss)
--
-- Pode rodar mais de uma vez: converter text → text é um no-op.

BEGIN;

ALTER TABLE "Assinatura" DROP CONSTRAINT IF EXISTS "Assinatura_planoId_fkey";

ALTER TABLE "Plano"       ALTER COLUMN "slug"             TYPE text   USING "slug"::text;
ALTER TABLE "Assinatura"  ALTER COLUMN "planoId"          TYPE text   USING "planoId"::text;
ALTER TABLE "Plano"       ALTER COLUMN "servicosInclusos" TYPE text[] USING "servicosInclusos"::text[];
ALTER TABLE "Servico"     ALTER COLUMN "componentes"      TYPE text[] USING "componentes"::text[];
ALTER TABLE "ClienteFixo" ALTER COLUMN "servicos"         TYPE text[] USING "servicos"::text[];
ALTER TABLE "Agendamento" ALTER COLUMN "servicos"         TYPE text[] USING "servicos"::text[];

-- Recria a FK idêntica à gerada pelo Prisma.
ALTER TABLE "Assinatura"
  ADD CONSTRAINT "Assinatura_planoId_fkey"
  FOREIGN KEY ("planoId") REFERENCES "Plano"("slug") ON UPDATE CASCADE ON DELETE RESTRICT;

COMMIT;
