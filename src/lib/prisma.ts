/**
 * Cliente Prisma (singleton) — SOMENTE SERVIDOR.
 * Conecta via DATABASE_URL (arquivo .env) usando o driver `pg`.
 */
import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

const globalParaPrisma = globalThis as unknown as { prisma?: PrismaClient };

function criarCliente(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL não definida (veja o arquivo .env).');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export function getPrisma(): PrismaClient {
  // Reaproveita a conexão entre recarregamentos do `next dev`.
  globalParaPrisma.prisma ??= criarCliente();
  return globalParaPrisma.prisma;
}
