/**
 * Backup completo (JSON) de todas as tabelas — rode ANTES de mexer no banco.
 * Usa SQL cru, então funciona com qualquer versão do schema/cliente gerado.
 *
 *   npx tsx prisma/scripts/backup.ts
 *
 * Gera backups/<timestamp>.json (pasta ignorada pelo git — contém dados de clientes).
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const TABELAS = [
  'Configuracao',
  'Servico',
  'Plano',
  'Assinatura',
  'ClienteFixo',
  'LiberacaoPontual',
  'BloqueioAgenda',
  'Agendamento',
  'HorarioExtra',
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL não definida (veja o arquivo .env).');
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const existentes = new Set(
      (await client.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
      )).rows.map((r) => r.table_name),
    );
    const dump: Record<string, unknown[]> = {};
    for (const t of TABELAS) {
      if (!existentes.has(t)) continue;
      dump[t] = (await client.query(`SELECT * FROM "${t}"`)).rows;
      console.log(`${t}: ${dump[t].length} linha(s)`);
    }
    mkdirSync('backups', { recursive: true });
    const arquivo = join('backups', `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(arquivo, JSON.stringify(dump, null, 2));
    console.log(`✔ Backup salvo em ${arquivo}`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
