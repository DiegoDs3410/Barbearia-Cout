/**
 * Seed LIMPO da Barbearia Cout — só os dados reais iniciais:
 *   - configuração padrão (chave Pix CPF, WhatsApp oficial, grade, turnos);
 *   - os 4 planos oficiais (Bronze, Prata, Ouro, Diamante);
 *   - os serviços avulsos.
 * NÃO cria clientes, agendamentos nem assinantes.
 *
 * Idempotente: só insere o que ainda não existe (nunca sobrescreve
 * preços ou configurações já editados no /admin).
 *
 * Rodar: npx prisma db seed
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client';
import { configuracoesPadrao, SERVICOS_PADRAO } from '../src/lib/padroes';
import { PLANOS } from '../src/lib/plans';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL não definida (veja o arquivo .env).');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main() {
  // 1) Configuração (registro único id = 1)
  if (!(await prisma.configuracao.findUnique({ where: { id: 1 } }))) {
    const c = configuracoesPadrao();
    await prisma.configuracao.create({
      data: {
        id: 1,
        chavePix: c.pixChave,
        whatsappOficial: c.whatsappOficial ?? null,
        turnosPadrao: c.turnos as unknown as Prisma.InputJsonValue,
        grade: c.grade as unknown as Prisma.InputJsonValue,
        duracaoSlotMin: c.duracaoSlotMin,
        antecedenciaMinimaMin: c.antecedenciaMinimaMin,
      },
    });
    console.log('✔ Configuração padrão criada');
  } else {
    console.log('• Configuração já existe — mantida');
  }

  // 2) Planos oficiais
  const planos = await prisma.plano.createMany({
    data: PLANOS.map((p, ordem) => ({
      slug: p.id,
      nome: p.nome,
      preco: p.precoCentavos,
      usosPorMes: p.creditosPorCiclo,
      servicosInclusos: [...p.servicos],
      cor: p.cor,
      ordem,
    })),
    skipDuplicates: true,
  });
  console.log(planos.count ? `✔ ${planos.count} plano(s) criado(s)` : '• Planos já existem — mantidos');

  // 3) Serviços avulsos
  const servicos = await prisma.servico.createMany({
    data: SERVICOS_PADRAO.map((s, ordem) => ({
      id: s.id,
      nome: s.nome,
      componentes: [...s.componentes],
      duracaoMinutos: s.duracaoMin,
      preco: s.precoCentavos,
      ativo: s.ativo,
      ordem,
    })),
    skipDuplicates: true,
  });
  console.log(servicos.count ? `✔ ${servicos.count} serviço(s) criado(s)` : '• Serviços já existem — mantidos');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
