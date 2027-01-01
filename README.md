# Barbearia Cout

*"Seu estilo sempre em dia!"* — agendamento, planos mensais com Pix e gestão de agenda para barbeiro único.
Next.js (App Router) + TypeScript + Tailwind + Prisma 7/PostgreSQL (Neon). Regras de negócio em `CLAUDE.md`.

## Rodar localmente

```bash
cp .env.example .env      # preencha DATABASE_URL e ADMIN_PASSWORD (sem ela o /admin fica trancado)
npm install
npm run dev               # http://localhost:3000  ·  painel em /admin
npm test                  # testes unitários (sem banco)
npm run build
```

## Fluxos principais

- **Agendamento avulso**: o cliente vê dias/horários/valores livremente; ao finalizar, o horário fica
  `PENDENTE_PAGAMENTO` (reservado pelo prazo configurado no /admin, padrão 30 min) e ele recebe o Pix
  (QR + Copia e Cola) e o botão para enviar o comprovante no WhatsApp. Só vira `AGENDADO` quando o barbeiro
  toca em **Confirmar Pagamento**. Sem confirmação no prazo → `EXPIRADO` e o horário volta a ficar livre.
- **Planos**: assinatura `PENDENTE` até o barbeiro confirmar o Pix → `ATIVA` com os créditos do ciclo de 30 dias.
  Trava no servidor: no máximo **1 atendimento pelo plano por semana** (segunda a domingo); o excedente é
  cobrado como avulso.
- **Notificação**: toda confirmação de pagamento chama `src/services/notificacao.ts` (WhatsApp Cloud API,
  webhook ou só log — ver `.env.example`).

## Painel /admin (abas)

Agenda (pagamentos pendentes, encaixe, editar/excluir) · Horários (bloqueios e horários extras por data) ·
Fixos · Planos (assinantes, ajuste de créditos, criar/editar planos) · Ajustes (nome, WhatsApp, Pix, prazo do
Pix, grade semanal, almoço, intervalo, turnos, serviços).

## Banco de dados

Schema em `prisma/schema.prisma`. Mudanças de estrutura sem perder dados:

```bash
npx tsx prisma/scripts/backup.ts                                          # backup JSON em backups/
npx prisma db execute --file prisma/migracoes/2026-12-enums-para-texto.sql  # só na 1ª vez (enums → texto)
npx prisma db push                                                         # nunca use --accept-data-loss
npx prisma db seed                                                         # idempotente
```
