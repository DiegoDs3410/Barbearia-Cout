# CLAUDE.md — Barbearia Cout

> **Barbearia Cout** — *"Seu estilo sempre em dia!"*
> Sistema web de agendamento, planos mensais (assinaturas) e gestão de agenda para uma barbearia de **barbeiro único**.

Este arquivo orienta o Claude Code (e qualquer dev) sobre stack, convenções, dados fixos e **regras de negócio obrigatórias**. Em caso de dúvida entre "o que parece mais simples" e o que está escrito aqui, **siga este documento**.

---

## 1. Stack

| Camada | Tecnologia |
|---|---|
| Framework | **Next.js (App Router)** — `app/` directory, Server Components por padrão |
| Linguagem | **TypeScript** (`strict: true`, sem `any` implícito) |
| Estilo | **Tailwind CSS** (mobile-first, sem CSS-in-JS) |
| Ícones | **lucide-react** |
| QR Code | `qrcode` (ou `qrcode.react`) — apenas para renderizar o payload Pix gerado por nós |
| Datas | `date-fns` (com locale `pt-BR`) — fuso **America/Sao_Paulo** |
| Persistência | **Prisma 7 + PostgreSQL (Neon)** via `DATABASE_URL` no `.env` (`prisma/schema.prisma`, `prisma.config.ts`, driver `@prisma/adapter-pg`). Acesso só no servidor (`src/services/*`, com `import 'server-only'`); componentes usam as Server Actions de `src/app/actions/*`. Regras de negócio isoladas do ORM (`src/services/repositorio.ts` define a porta; testes usam o repositório em memória). Seed limpo: `npx prisma db seed`. |

Idioma da interface: **português do Brasil**. Moeda: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

---

## 2. Dados fixos da barbearia

Centralizar **todos** em `lib/config.ts` — nunca hardcode espalhado pelos componentes.

```ts
// lib/config.ts
export const BARBEARIA = {
  nome: 'Barbearia Cout',
  slogan: 'Seu estilo sempre em dia!',
  whatsapp: '553399101252',      // ver nota abaixo sobre o 9º dígito
  pixChavePadrao: '11146542640', // CPF — editável no /admin (valor do banco tem prioridade)
  pixNomeRecebedor: 'BARBEARIA COUT', // máx. 25 caracteres, sem acentos
  pixCidade: 'CARATINGA',        // máx. 15 caracteres, maiúsculas, sem acentos
  logo: '/images/logo-cout.jpg', // arquivo em /public/images/logo-cout.jpg
  timezone: 'America/Sao_Paulo',
} as const;
```

**WhatsApp e o 9º dígito:** o número oficial está como `55 33 9910-1252` (8 dígitos após o DDD). Celulares brasileiros usam 9 dígitos (`55 33 99910-1252` → `5533999101252`). Manter o valor em **uma única constante** para trocar facilmente caso o link `wa.me` não abra a conversa correta. Links sempre no formato:

```
https://wa.me/<numero>?text=<encodeURIComponent(mensagem)>
```

**Chave Pix:** a chave efetiva vem das configurações salvas no `/admin`; `pixChavePadrao` é apenas o fallback.

---

## 3. Identidade visual

### Paleta (definir no `tailwind.config.ts` como cores nomeadas)

| Token | Hex | Uso |
|---|---|---|
| `cout-black` | `#0A0A0A` | Fundo principal (preto fosco) |
| `cout-graphite` | `#141414` | Cards, modais, barras (cinza chumbo) |
| `cout-gold` | `#D4AF37` | Destaque principal (dourado metálico) |
| `cout-amber` | `#F59E0B` | Hover / gradiente do dourado |
| `plan-bronze` | `#CD7F32` | Plano Bronze |
| `plan-silver` | `#C0C0C0` | Plano Prata |
| `plan-gold` | `#D4AF37` | Plano Ouro |
| `plan-diamond` | `#E0F2FE` | Plano Diamante |

- Texto principal em branco/neutro claro (`text-neutral-100`), secundário `text-neutral-400`.
- Bordas sutis `border-white/10`; destaques com `border-cout-gold`.
- Botões primários: fundo dourado (gradiente `#D4AF37 → #F59E0B` permitido) com texto preto.
- Tema **sempre escuro** — não implementar modo claro.

### Mobile-First (obrigatório)

A maioria dos clientes **e o próprio barbeiro** usam o celular. Toda tela é desenhada primeiro para ~360–430px de largura, depois ampliada com `sm:`/`md:`/`lg:`.

- **Alvos de toque ≥ 44×44px** (`min-h-11`, preferir `h-12`/`h-14` em ações principais).
- **Nunca** rolagem horizontal na página (`overflow-x-hidden` no `body`, testar em 360px).
- Seletores de horário em **grid de botões** (ex.: `grid-cols-3`/`grid-cols-4`), não `<select>` minúsculo.
- Seletor de data em faixa rolável de dias (chips) é aceitável — rolagem horizontal **apenas dentro do componente**, com snap.
- Modais no mobile abrem como **bottom sheet / tela cheia**; botão de fechar grande.
- Modal Pix: QR Code centralizado + botão **"Copiar Código Pix"** em largura total, 1 toque, com feedback visual ("Copiado!") via `navigator.clipboard.writeText` (com fallback para `textarea` + `execCommand('copy')`).
- Painel `/admin`: navegação por **abas/bottom navigation** no mobile; tabelas viram **listas de cards** no mobile.
- Inputs com `inputMode` correto (`tel` para WhatsApp, `numeric` para valores) e `font-size ≥ 16px` (evita zoom no iOS).

---

## 4. Regras de negócio obrigatórias

### 4.1 Barbeiro único
- Existe **uma única agenda**. Não há entidade "profissional" nem seleção de barbeiro em nenhuma tela.

### 4.2 Serviços
Serviços base: `CABELO`, `BARBA`, `SOBRANCELHA` (combinações possíveis no agendamento). Preços avulsos são configuráveis no `/admin`.

### 4.3 Planos mensais (ciclo de 30 dias, com créditos)

| Plano | Preço | Serviços inclusos | Usos/ciclo | Cor |
|---|---|---|---|---|
| **Bronze** | R$ 90,00 | Cabelo | 4 | `#CD7F32` |
| **Prata** | R$ 100,00 | Cabelo + Sobrancelha | 4 | `#C0C0C0` |
| **Ouro** | R$ 130,00 | Cabelo + Barba + Sobrancelha | 4 | `#D4AF37` |
| **Diamante** | R$ 200,00 | Cabelo + Barba + Sobrancelha | 8 | `#E0F2FE` |

Definir em `lib/plans.ts` como fonte única (id, nome, preço em **centavos**, serviços, créditos, cor).

- Valores monetários **sempre em centavos (inteiros)** no código e no banco.
- Ciclo: **30 dias a partir da aprovação** pelo barbeiro (`inicio` = data de aprovação, `fim` = `inicio + 30 dias`).
- Créditos **não acumulam** entre ciclos. Ao vencer, assinatura vira `EXPIRADA`.
- **1 crédito = 1 atendimento** (um agendamento conta 1 uso, mesmo que combine serviços inclusos no plano).

**Status da assinatura:** `PENDENTE` → (`ATIVA` | `RECUSADA`) → `EXPIRADA` (ou `CANCELADA` pelo admin).

### 4.4 Pagamento dos planos via Pix estático (BR Code)

Fluxo:
1. Cliente escolhe o plano → informa **Nome** e **WhatsApp**.
2. Sistema cria a assinatura como **`PENDENTE`** e gera o **payload Pix BR Code** com: chave Pix configurada (padrão CPF `11146542640`), nome do recebedor, cidade `CARATINGA` e **valor exato do plano** (90.00 / 100.00 / 130.00 / 200.00).
3. Exibe: **QR Code** + botão grande **"Copiar Código Pix"** + botão **"Enviar Comprovante no WhatsApp"** (link `wa.me` para o número oficial com mensagem pré-preenchida: nome, plano, valor, WhatsApp do cliente).
4. Barbeiro confere o comprovante e **aprova** no `/admin` → assinatura `ATIVA`, créditos liberados.

**Geração do payload (implementar em `lib/pix.ts`, sem dependência externa):** padrão EMV/BR Code do Banco Central.

```
00 02 "01"                         Payload Format Indicator
26 xx                              Merchant Account Information
   00 14 "br.gov.bcb.pix"          GUI
   01 xx <chave>                   Chave Pix (CPF apenas dígitos)
52 04 "0000"                       Merchant Category Code
53 03 "986"                        Moeda (BRL)
54 xx "130.00"                     Valor (ponto decimal, 2 casas)
58 02 "BR"                         País
59 xx <NOME>                       Nome recebedor (≤ 25, sem acento)
60 xx <CIDADE>                     Cidade (≤ 15, sem acento)
62 xx                              Additional Data
   05 xx "***"                     TxID (estático; pode usar id curto alfanumérico ≤ 25)
63 04 <CRC16>                      CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF),
                                   calculado sobre todo o payload + "6304", hex MAIÚSCULO
```

- Cada campo = `ID (2) + tamanho (2, zero-padded) + valor`.
- Remover acentos e caracteres especiais de nome/cidade (`normalize('NFD')`).
- **Escrever testes unitários** para `lib/pix.ts` (CRC e montagem) e validar o payload em pelo menos um app de banco antes de publicar.

### 4.5 Agendamento com reconhecimento de assinante

Ao agendar, o cliente informa Nome + WhatsApp. O sistema **normaliza o WhatsApp** (apenas dígitos, com DDI 55) e busca assinatura:

- Se existir assinatura **`ATIVA`**, **dentro da validade**, com **créditos restantes > 0** e **todos os serviços escolhidos estão inclusos no plano** → valor exibido **R$ 0,00** (badge do plano com sua cor).
- Se algum serviço escolhido **não** estiver no plano → cobrar o valor avulso **apenas dos serviços não inclusos** (ainda consome 1 crédito pelos inclusos).
- Caso contrário → valor avulso normal.
- O **crédito é descontado ao concluir/confirmar o atendimento** no `/admin`, **não** no momento do agendamento. Cancelamento/falta antes da conclusão não consome crédito.
- Mostrar ao cliente quantos créditos restam e a data de vencimento do plano.
- A operação de descontar crédito deve ser **transacional** (evitar crédito negativo em concorrência).

**Status do agendamento:** `AGENDADO` → `CONCLUIDO` | `CANCELADO` | `FALTOU`.

### 4.6 Clientes fixos (horário garantido)

- Barbeiro cadastra cliente recorrente com **dia da semana + horário** (ex.: toda sexta às 20:00), opcionalmente vinculado ao WhatsApp/assinatura.
- Esses slots ficam **bloqueados automaticamente toda semana** na agenda pública (exibidos como indisponíveis, sem expor o nome do cliente).
- No `/admin`, cada ocorrência tem a ação **"Liberar apenas nesta data"** → cria uma exceção (`FixoExcecao { clienteFixoId, data }`) que reabre aquele slot só naquele dia.
- Ocorrências de fixos são **calculadas** (regra recorrente + exceções), não materializadas semana a semana.

### 4.7 Controle flexível da agenda

- **Grade padrão** semanal: para cada dia da semana, horário de abertura/fechamento, intervalo (almoço) e duração do slot (configurável, ex.: 30 ou 40 min).
- **Turnos** (configuráveis no admin, padrão): Manhã `08:00–12:00`, Tarde `13:00–18:00`, Noite `18:00–21:00`.
- Bloqueios em **datas específicas**, criados com poucos toques:
  - **Dia inteiro**;
  - **Turno** (Manhã / Tarde / Noite) — ex.: abrir apenas à tarde num dia;
  - **Horário avulso** (um ou mais slots).
- **Conflito:** antes de salvar um bloqueio, verificar agendamentos `AGENDADO` e ocorrências de clientes fixos naquele intervalo. Se houver, exibir **alerta listando os afetados** (nome, horário, botão de WhatsApp) e exigir confirmação explícita. Nunca cancelar agendamentos silenciosamente.

### 4.8 Cálculo de disponibilidade (ordem de precedência)

Um slot está **disponível** se, e somente se:
1. está dentro da **grade padrão** do dia da semana;
2. **não** está coberto por bloqueio (dia/turno/avulso) daquela data;
3. **não** é ocorrência de **cliente fixo** (salvo exceção "liberar nesta data");
4. **não** há agendamento `AGENDADO`/`CONCLUIDO` no slot;
5. **não** está no passado (considerar fuso `America/Sao_Paulo` e uma antecedência mínima configurável).

Implementar em **uma função pura** (`lib/availability.ts`) que recebe os dados e retorna os slots — fácil de testar e reaproveitar na agenda pública e no admin. **Revalidar no servidor** no momento de criar o agendamento (evitar dupla reserva).

---

## 5. Painel `/admin`

Protegido por autenticação simples (senha em variável de ambiente `ADMIN_PASSWORD`, sessão via cookie httpOnly). Abas sugeridas (bottom nav no mobile):

1. **Hoje / Agenda** — atendimentos do dia, ações: Concluir (desconta crédito), Faltou, Cancelar, abrir WhatsApp.
2. **Assinaturas** — pendentes no topo com **Aprovar / Recusar**; ativas com créditos restantes e vencimento.
3. **Fixos** — CRUD de clientes fixos + "Liberar apenas nesta data".
4. **Bloqueios** — bloquear dia / turno / horário avulso, com alerta de conflito.
5. **Configurações** — chave Pix, grade padrão, turnos, duração do slot, preços avulsos.

---

## 6. Estrutura de pastas sugerida

```
app/
  page.tsx                 # Home: logo, slogan, CTA Agendar / Planos
  agendar/page.tsx         # Fluxo de agendamento (data → horário → serviços → dados)
  planos/page.tsx          # Cards dos 4 planos + modal Pix
  admin/
    login/page.tsx
    (painel)/layout.tsx    # bottom nav das abas
    (painel)/agenda/ ...   # demais abas
  api/ ou actions/         # Server Actions preferidas para mutações
components/
  ui/                      # Button, Card, Sheet/Modal, Badge, Toast
  pix/PixModal.tsx
  agenda/SlotGrid.tsx, DayPicker.tsx
lib/
  config.ts  plans.ts  pix.ts  availability.ts  whatsapp.ts  money.ts  phone.ts
public/images/logo-cout.jpg
```

---

## 7. Convenções de código

- Server Components por padrão; `'use client'` só onde houver interação.
- Mutações via **Server Actions** com validação (**zod**) no servidor — nunca confiar no cliente para preço, créditos ou disponibilidade.
- **Preço e créditos sempre calculados no servidor.**
- Normalizar WhatsApp em um único helper (`lib/phone.ts`) e usá-lo em busca, cadastro e links.
- Datas armazenadas em UTC; exibição e regras de dia/turno no fuso `America/Sao_Paulo`.
- Nomes de domínio em português (Assinatura, Agendamento, ClienteFixo, Bloqueio) para casar com o negócio.
- Componentes acessíveis: `aria-label` em botões só com ícone Lucide, foco visível dourado.
- Testes unitários obrigatórios para `pix.ts`, `availability.ts` e regras de crédito/preço.

---

## 8. Checklist antes de entregar qualquer tela

- [ ] Funciona e fica bonita em **360px** de largura, sem rolagem horizontal.
- [ ] Botões principais ≥ 44px de altura e fáceis de tocar com o polegar.
- [ ] Usa as cores da paleta (fundo `#0A0A0A`/`#141414`, destaque dourado).
- [ ] Nenhum dado fixo (WhatsApp, chave Pix, cidade) hardcoded fora de `lib/config.ts` / configurações.
- [ ] Regras de disponibilidade, preço e crédito validadas no servidor.
