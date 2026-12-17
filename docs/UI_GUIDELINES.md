# UI Guidelines – Zenthor CRM

This document is the visual and interaction reference for the CRM. Every screen must follow it.

- **Screen images:** `docs/design/*.png` (1440 × 900, desktop). Build each screen to match its image.
- **Source of truth:** Figma file https://www.figma.com/design/gAmlC9lJcDzdRGve3NfYG4 → page **"CRM – Protótipos"**. If an image and this document disagree, ask; if Figma and an image disagree, Figma wins.
- **Data in the images is fictional** (names, phones, numbers). Never seed it as real data.
- **UI language:** pt-BR. Code, identifiers and comments: English.
- **Brand rules** come from the Zenthor EV brand manual (same Figma file, page "Manual de marca completo"). The key ones are summarized below.

---

## 1. Design tokens

### 1.1 Colors

| Token | Hex | Use |
|---|---|---|
| `marinho` | `#001D3D` | Main color: text, sidebar, primary button, selected states |
| `verde` | `#369A46` | **Small details only**: active-nav indicator, unread badge, "current step" dot, "online/connected" dot, "Ganho" column dot, progress of sales. **Never use green for text.** |
| `texto2` | `#5E6D79` | Secondary text, labels, icons at rest |
| `fio` | `#CBD4DC` | Borders, dividers, input borders |
| `fundo` | `#F2F5F7` | App background, input fill, image placeholders |
| `faixa` | `#D8DFE6` | Tags, highlighted blocks, sent chat bubble, selected list row (45% opacity) |
| `branco` | `#FFFFFF` | Cards, panels, received chat bubble |
| `alerta` | `#B42318` | Functional only: overdue, "X dias parado", "Sem estoque", lost. Use as text on an 8% tint of itself |
| `atencao` | `#B54708` | Functional only: warnings |

`alerta` and `atencao` are not in the brand manual; they exist only for system states.

Implement them as CSS variables / Tailwind theme colors with these exact names.

### 1.2 Typography

- Font: **Archivo** (Google Fonts), weights 400, 500, 600, 700.
- No other font family.

| Role | Size / weight | Line height |
|---|---|---|
| Page title | 24 / Bold | 120% |
| Section / card title | 15 / SemiBold | 135% |
| Body | 13–14 / Regular | 135% |
| Label, button, nav | 12–14 / Medium | 135% |
| Small / meta / table header | 12 / Regular or Medium, color `texto2` | 135% |
| KPI value | 32 / Bold | 115% |

Use the semantic Tailwind type tokens in `apps/web/src/app/globals.css`: `text-size-caption` (12px),
`text-size-label` (13px), `text-size-body` (14px), `text-size-card-subtitle` (15px),
`text-size-section-title` (16px), `text-size-emphasis` (17px), `text-size-title-small` (18px),
`text-size-metric` (22px), and `text-size-page-title` (24px). Do not use text below 12px.

### 1.3 Spacing, radius, elevation

- Spacing scale (px): 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32.
- Page padding: 32 horizontal, 24 vertical. Gap between cards: 16.
- Card padding: 20 × 18. Card radius: **12**. Card border: 1px `fio`. No shadows on cards.
- Buttons and inputs radius: **8**. Tags: 6. Pills / chips: fully rounded.
- Shadows only on floating layers (modals, popovers): soft, marinho at ~16–20% opacity, blur 24–32, y-offset 8–12.
- Modal backdrop: `marinho` at 45% opacity.

Use the semantic spacing, width, radius, and typography tokens from the Tailwind v4 `@theme` in
`globals.css`. If a utility value has no existing token, add a named token or utility there; do not
put arbitrary values in component classes. Runtime-computed inline styles remain appropriate for
measurements such as Agenda positions. Examples include `text-size-label`,
`--spacing-conversation-list`, `--spacing-task-sidebar`, `--container-dialog`, and `--radius-control`.

### 1.4 Icons

- Lucide icons (`lucide-react`), stroke 2, sizes 14/16/18/20/22. Color `marinho` or `texto2`.

---

## 2. Layout

- **Left sidebar** (88px, `marinho`): Zenthor symbol (negative version, from the brand files) at the top, then nav items with icon + label: Conversas, Contatos, Pipeline, Agenda, Tarefas, Estoque, Painel, IA; at the bottom Ajustes and the user avatar. Active item: white text/icon, white 12% background, 3px green bar on its left edge. Inactive: `faixa` at 75% opacity.
- Content area on `fundo`, made of white cards.
- Screens with secondary navigation (IA, Ajustes, Contatos) use a white sub-nav column (220–272px) with grouped items; the selected item has a `faixa` background.
- Target viewport 1440 × 900; must stay usable down to 1280px wide. A mobile layout will be designed later; do not block on it, but do not hard-code widths that prevent it.

### Layout invariant check

Run the authenticated layout check against the local app with a local admin account:

```sh
UI_BASE_URL=http://localhost:3003 UI_OUT=ui-shots/layout \
  pnpm --filter @zenthor/web ui:shots -- --layout
```

The check also verifies public `/login` at 1280×600: if the page overflows, the submit button must be reachable by scrolling; otherwise the page content must fit without clipping.

Set `UI_EMAIL` and `UI_PASSWORD` in the environment for that local account. The check visits every sidebar, Ajustes, and IA route plus `/contatos/novo` and `/estoque/novo` at 1440×900, 1280×800, and 1280×600. It verifies that the document does not scroll, the sidebar stays at the viewport top while the window and main content scroll, and standard page-title coordinates align. When `--before` is supplied, it also writes a comparison for the contact form scrolled to the bottom at 1280×600.

---

## 3. Components

Build these once as reusable components (see `docs/design/00-componentes.png`):

| Component | Spec |
|---|---|
| Button / primary | `marinho` fill, white Medium 14, padding 10 × 16, radius 8 |
| Button / secondary | white fill, 1px `fio` border, `marinho` Medium 14 |
| Tag (Etiqueta) | `faixa` fill, `marinho` Medium 12, padding 3 × 8, radius 6 |
| Avatar | circle, `faixa` fill, initials SemiBold `marinho` (36px default; 26, 40, 52, 60 variants) |
| Chip / filter | pill; selected = `marinho` fill + white text; unselected = white + `fio` border |
| Segmented control | `faixa` track, selected segment white with SemiBold text |
| Toggle | 32–36 × 18–20; on = `marinho`, off = `faixa` |
| Conversation row | avatar 40, name SemiBold 14, time 12 `texto2`, preview 13 `texto2` (one line, ellipsis), unread badge (green circle, white Bold 12), stage tag, "IA atendendo" indicator (bot icon + text) |
| Lead card (kanban) | white, `fio` border, radius 10, padding 14: name + assignee avatar; model tag + source; clock icon + next action; optional "X dias parado" in `alerta` |
| KPI card | label Medium 13 `texto2`, value 32 Bold, comparison 12 `texto2` |
| Progress bar | 8px, `faixa` track, `marinho` fill (green only for sales vs. target) |
| Table | white card; header row on `fundo`, 12 Medium `texto2`; rows 13 Regular separated by 1px `fio` |
| Modal | white, radius 16, padding 28 × 24, width 600, title 20 Bold + subtitle 13 `texto2`, close icon top-right, actions bottom-right (secondary "Cancelar" + primary), info strip on `faixa` explaining consequences before confirming |

---

## 4. Screens

| # | Image | Screen | Key points |
|---|---|---|---|
| 1 | `01-conversas.png` | Conversas | 3 columns like WhatsApp Web: list (360) / conversation / contact summary (320). Subtle brand doodle pattern behind messages (bolt, battery, plug, wheel, pin, wrench; `marinho` at ~7% opacity; original artwork, do not copy WhatsApp's). Sent bubble `faixa`, received white. AI messages labeled "IA Z-Thor" with bot icon; salesperson messages labeled with the name. System notices centered ("Eduardo assumiu a conversa…"). Header: "IA pausada" pill + "Devolver à IA". Voice note: play button + waveform + duration; **"Transcrever áudio" button when a salesperson is handling** (see §5). Composer: quick replies (zap icon, "/"), attach, saved files (folder icon), input, mic, send. |
| 1b | `01b-conversas-arquivos-salvos.png` | Saved files picker | Popover above the composer: tabs (Fotos dos modelos, Catálogos e fichas, Vídeos, Localização e textos), model filter, photos grouped by model + color with stock count, multi-select with check badge, out-of-stock groups faded, footer "Enviar com legenda do modelo" + "Enviar N fotos". |
| 2 | `02-ficha-do-cliente.png` | Contact profile | Header with actions (Abrir conversa, Marcar como perdido, Marcar como ganho). Stage stepper: Novo lead → IA atendendo → Qualificado → Em negociação → Visita agendada → Compareceu → Ganho. Columns: Dados + Interesse / Histórico (timeline with filters) / Próxima visita + Tarefas. Visit card: 08:00 confirmation automatic; **30-min reminder optional, off by default**. |
| 2b | `02b-marcar-como-ganho.png` | Mark as won (modal) | Required: model, color (shows stock), total value, payment method, sale date. Optional: down payment, installments, delivery type + date, note. Info strip states consequences (stock −1, move to Ganho, cancel pending reminders/follow-ups). Payment options: Cartão de crédito, Pix, Dinheiro, Entrada + cartão. **No financing.** |
| 2c | `02c-marcar-como-perdido.png` | Mark as lost (modal) | Reason required (8 defaults, radio cards). Reason-specific fields: Preço → expected price (optional) + recovery date (default 30 days); Modelo ou cor indisponível → which model/color + back-in-stock alert; Comprou em outro lugar → where; Parou de responder → 15 days; Só pesquisando → 45 days. Optional comment. Info strip with consequences (cancel visit and open tasks, add to the matching saved list). |
| 3 | `03-pipeline.png` | Pipeline | Segmented Pré-vendas / Vendas. Sales columns: Em negociação, Visita agendada, Compareceu, Ganho, then a narrow "Perdido" column with counts per reason and a link to the recovery list. Filters: search, assignee, source, model. |
| 4 | `04-painel.png` | Dashboard | KPIs; reverse-funnel forecast card; leads by source (tagged Semente / Rede / Lança); loss reasons; salespeople table (AI row for pre-sales); **"Custos do CRM" card, admin only** (see §5). |
| 5 | `05-ia.png` | AI settings | Sub-nav sections: Instruções gerais, Tom de voz, Regras, Qualificação, Passagem para vendedor, Loja e horários, Pagamento, Perguntas frequentes, Cidades atendidas, Mensagens automáticas, Registros da IA. Global "IA no ar" toggle + "Salvar alterações". Rules listed with toggles and delete; locked system rules show a lock label. Right panel: test chat (nothing is sent to WhatsApp); under each AI reply, the rule/data it used. |
| 6 | `06-contatos-e-listas.png` | Contacts and saved lists | Sub-nav: all contacts, my contacts, saved lists (dynamic). List view: filter chips, table with recovery-date status (overdue in `alerta`, today highlighted), Exportar CSV, "Enviar mensagem assistida" (opens each conversation with the message pre-filled; one by one, never bulk). |
| 7 | `07-agenda.png` | Agenda | Week view Mon–Sat, 8h–18h; Saturday closed after 12h; filter by salesperson; Dia/Semana/Mês; status colors: Confirmada (`marinho`), Aguardando confirmação (`faixa`), Compareceu (green tint), Não veio (`alerta` tint). |
| 8 | `08-tarefas-meu-dia.png` | Tasks – "Meu dia" | Counters (overdue/today/next 7 days), sections Atrasadas and Hoje, task type tag, due time, contextual action. Right panel: suggested message (fixed template with variables, not AI), "Abrir conversa com a mensagem pronta", and the auto-lost explanation. |
| 9 | `09-estoque.png` | Inventory | Tabs Modelos / Arquivos. Model cards: main photo, units, quantity per color ("Sem estoque" in `alerta`), photo count, "Abrir modelo". Back-in-stock info strip. |
| 10 | `10-estoque-modelo.png` | Model page | Colors with − / + steppers and last change; **photo upload per color** (dashed drop zone, multi-file, JPG/PNG up to 10 MB, auto-resize for WhatsApp), drag to reorder, first = main photo. Right: spec sheet, internal price + default condition, stock history. |
| 11 | `11-arquivos.png` | Saved files library | Category chips, table (name with type icon, type, model, size, uploaded by, **"IA pode enviar" toggle**, sends this month, row menu). Only manager/admin upload or delete. |
| 12 | `12-ajustes-whatsapp.png` | Settings – WhatsApp | Sub-nav with all settings sections. Connection status (green dot), number, Trocar número / Desconectar; connection health; history import stats; tips. |

Screens not drawn yet (build them consistent with the above; ask if unsure): Pré-vendas view of the pipeline, other AI and Settings sections, login, mobile layout.

---

## 5. Product rules visible in the designs

These complement `BRIEFING.md`; if anything here conflicts with it, these rules are the newer decision.

1. **No AI after a salesperson takes over a conversation.** No replies, suggestions, analysis or handoff summary. The structured fields the AI filled stay in the side panel.
2. **Voice notes:** WhatsApp does not send its transcript. Transcribe with OpenAI automatically only while the AI is handling the lead; after takeover show a "Transcrever áudio" button (on demand, result stored).
3. **Visit reminders:** 08:00 message automatic; 30-minutes-before reminder **off by default**, per-visit toggle; global default editable in Settings.
4. **Suggested messages** (post-visit, follow-up, recovery, back in stock) are fixed templates with variables, not AI-generated.
5. **Saved files library (CHAT-14)** as in screens 1b and 11; model photos live in the inventory per color (screen 10).
6. **CRM costs (DASH-11)**, admin only, as in screen 4: every OpenAI call logged with purpose, tokens/minutes and computed cost; monthly budget bar (default US$ 30) and alert at 80%; fixed costs and USD→BRL rate in Settings.
7. **Price in WhatsApp:** still undecided whether the AI states prices. Keep it configurable; do not hard-code either behavior.

## 6. Visual check

Every UI PR attaches `-compare.png` files for each changed route at both 1440 × 900 and 1280 × 800. Include the matching `docs/design/*.png` when one exists and a before image when comparing a previous run. Use `pnpm --filter @zenthor/web ui:shots -- --routes route-a,route-b`; the base URL defaults to `http://localhost:3000`, matching `pnpm dev`. Set `UI_BASE_URL=http://localhost:3003` for the local review server, `UI_EMAIL` and `UI_PASSWORD` for authenticated routes, and `UI_OUT` for the output directory. UI-0 captures use the local seed and are not staging evidence.
