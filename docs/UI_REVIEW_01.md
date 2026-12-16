# UI Review 01 – staging, 2026-12-16

Reviewed on `https://staging.crm.zenthorev.com.br` at a 1440 × 900 viewport, logged in as an admin.
Reference: `docs/UI_GUIDELINES.md`, `docs/design/*.png` and the Figma file.

**Owner verdict:** the current UI is not approved. The sidebar and the buttons are the main complaints. Treat this document as a blocking spec: fix section 1 (global) before building any new screen, because every screen built on the current primitives will need rework.

Built and reviewed: Login, Contatos (list + Novo contato), Estoque (list + Novo modelo), Ajustes (WhatsApp, Loja e horários, Usuários, Etapas do funil, Motivos de perda, Etiquetas, Origens), user menu.
Not built ("Em breve"): Conversas, Pipeline, Agenda, Tarefas, Painel, IA.

---

## 0. Process changes (do these first)

1. **Component gallery at `/dev/ui`** (admin only, staging only). It shows every primitive in every state: Button (all variants × sizes × default/hover/active/focus/disabled/loading), Input, Select, Textarea, Checkbox, Toggle, Tag, Badge, Avatar, Table, Card, Modal, Toast, Empty state, Sidebar item. Compare it with `docs/design/00-componentes.png` before using the primitives anywhere.
2. **Visual check in every UI PR:** a Playwright script that logs in with a seeded staging user, opens each changed route at 1440 × 900 and at 1280 × 800, and attaches the screenshots next to the matching `docs/design/*.png`. A PR without the side-by-side is not ready for review.
3. **Fix the primitives, not the pages.** Every value below goes into the design tokens and the shared components. No page-level overrides of colors, sizes, radii or spacing (no arbitrary Tailwind values like `text-[10px]`, `h-[30px]`, `#xxxxxx` in pages). Add a lint rule or a CI grep that fails on hex colors and arbitrary size values outside the tokens file.

---

## 1. Global issues

### 1.1 Logo is broken (P0)

The sidebar logo and the login logo render as a broken image. Stop loading it as a remote or relative `<img>`. Use the attached SVGs, inlined as React components:

- `public/brand/zenthor-symbol-negative.svg`: all white, for the navy sidebar. Render at **40 × 38px**.
- `public/brand/zenthor-symbol.svg`: navy + green, for light backgrounds (login card). Render at **56 × 53px** on login.

Both have `role="img"` and `aria-label="Zenthor EV"`. The sidebar logo links to the default route (see 1.9).

### 1.2 Sidebar (P0, owner's main complaint)

Current problems: icons and labels are too small (labels look ~10px and thin), low contrast for inactive items, active state is a cramped box that does not read as "selected", the green bar is detached, vertical rhythm is uneven, there's a large dead zone between "IA" and "Ajustes", the "IA" link has no accessible name, and links lack `aria-current`.

Exact spec (1440 × 900):

| Element | Spec |
|---|---|
| Container | `width: 88px`, full height, `background: #001D3D`, `padding: 20px 8px 16px`, flex column, `align-items: center` |
| Logo | 40 × 38px, `margin-bottom: 24px` |
| Nav list | flex column, `gap: 4px` |
| Nav item | `width: 72px`, `min-height: 56px`, `padding: 8px 4px`, `border-radius: 10px`, flex column, `align-items: center`, `gap: 4px`, whole box clickable |
| Icon | Lucide, **22px**, `stroke-width: 1.75` |
| Label | Archivo **11px / 500**, `line-height: 14px`, single line, no truncation (all labels fit in 72px) |
| Inactive | icon + label `rgba(216,223,230,0.75)` (#D8DFE6 at 75%) |
| Hover | `background: rgba(255,255,255,0.06)`, icon + label `#FFFFFF`, `transition: background-color 120ms ease` |
| Active | `background: rgba(255,255,255,0.12)`, icon + label `#FFFFFF`, label weight 600; **green indicator** `3px × 24px`, `#369A46`, `border-radius: 0 2px 2px 0`, positioned at the **left edge of the sidebar** (`left: 0`, vertically centered on the item), not inside the item |
| Focus-visible | `outline: 2px solid #FFFFFF; outline-offset: 2px` |
| Bottom group | `margin-top: auto`: Ajustes item (same item style), then avatar 36px circle (`background: rgba(255,255,255,0.16)`, initials 13px/600 white), `gap: 12px` |
| Tooltip | on hover/focus, show the full label to the right (`placement: right`, 8px offset), delay 400ms |
| A11y | `<nav aria-label="Navegação principal">`; each link has an accessible name (visible label, not `aria-hidden`) and `aria-current="page"` when active |
| Height < 760px | reduce item `min-height` to 48px and hide labels' extra spacing; nav must never overlap the bottom group (make the nav scrollable if needed) |

Order: Conversas, Contatos, Pipeline, Agenda, Tarefas, Estoque, Painel, IA · (bottom) Ajustes, avatar. Hide routes that are not built yet (see 1.9).

### 1.3 Buttons (P0, owner's second complaint)

Current problems: primary buttons are too small and look heavy (bold text in a cramped box), secondary buttons have inconsistent heights, "Salvar perfil" is a full-width button inside table rows, "Sistema" looks like a disabled button but it's a label, "Desativar" looks like a tag, "Cancelar"/"Voltar para o estoque" are floating text with no affordance, disabled buttons ("Desconectar", "Anterior") are almost invisible, and up/down arrow buttons are tiny.

One `Button` component, used everywhere:

| Prop | Values |
|---|---|
| `variant` | `primary`, `secondary`, `ghost`, `destructive`, `destructive-solid`, `link` |
| `size` | `sm` 32px, `md` 40px (default), `lg` 44px |
| `iconLeft` / `iconRight` / `iconOnly` | Lucide 16px (sm/md) or 18px (lg), `gap: 8px`; icon-only buttons are square (32/40/44) and require `aria-label` + tooltip |
| `loading` | spinner 16px replaces the left icon, label stays, button disabled, width does not change |

Base: `padding: 0 16px` (sm: `0 12px`), `border-radius: 8px`, Archivo **14px / 500** (sm: 13px / 500), `line-height: 20px`, `white-space: nowrap`, `transition: background-color 120ms, border-color 120ms, box-shadow 120ms`.

| Variant | Default | Hover | Active | Disabled |
|---|---|---|---|---|
| primary | bg `#001D3D`, text `#FFF` | bg `#0B2A4E` | bg `#00142B` | bg `#001D3D` at 40% opacity, `cursor: not-allowed` |
| secondary | bg `#FFF`, border `1px #CBD4DC`, text `#001D3D` | bg `#F2F5F7`, border `#5E6D79` | bg `#E6ECF1` | text `#5E6D79` at 60%, border `#CBD4DC` at 60% |
| ghost | transparent, text `#001D3D` | bg `#F2F5F7` | bg `#E6ECF1` | text at 40% |
| destructive | bg `#FFF`, border `1px #F1C7C2`, text `#B42318` | bg `#FEF3F2` | bg `#FDE4E1` | 40% opacity |
| destructive-solid (only inside confirm dialogs) | bg `#B42318`, text `#FFF` | bg `#9A1D14` | bg `#801810` | 40% opacity |
| link | no padding, text `#001D3D`, 500, underline on hover | | | |

Focus-visible (all variants): `box-shadow: 0 0 0 3px rgba(0,29,61,0.20)`; no default browser outline.

Rules:
- **One primary button per view** (per page header, per modal, per form footer).
- Labels are verbs that say what happens: "Criar modelo", not "Salvar alterações", on a create form; "Salvar" only on edit forms.
- Never full-width inside tables or cards, except the login submit button and mobile layouts.
- Back navigation = breadcrumb (see 1.6), not a floating text button.
- Destructive actions ask for confirmation in a modal with `destructive-solid`.

### 1.4 Form controls (P0)

Current problems: two different input styles (white in Contatos filters, grey filled in forms), labels are too small, required fields aren't marked, native number spinners show, the "Fechado" checkbox is misaligned, and the time inputs show native placeholders (`--:--`).

`Input`, `Select`, `Textarea` share:

| State | Spec |
|---|---|
| Default | `height: 40px`, `padding: 0 12px`, `background: #FFFFFF`, `border: 1px solid #CBD4DC`, `border-radius: 8px`, text 14px / 400 `#001D3D` |
| Placeholder | `#5E6D79` at 80% |
| Hover | border `#5E6D79` |
| Focus | border `#001D3D`, `box-shadow: 0 0 0 3px rgba(0,29,61,0.12)` |
| Disabled / read-only | `background: #F2F5F7`, text `#5E6D79` |
| Error | border `#B42318`, message below 12px `#B42318`, `aria-invalid="true"`, `aria-describedby` |

- **No grey filled inputs.** White everywhere.
- Label: 13px / 500 `#001D3D`, `margin-bottom: 6px`. Required: append ` *` in `#B42318` and set `required`. Helper text: 12px `#5E6D79`, `margin-top: 4px`.
- Select: custom chevron (Lucide `chevron-down` 16px, `#5E6D79`), same height as inputs.
- Textarea: `min-height: 88px`, `padding: 10px 12px`, vertical resize only.
- Number inputs: hide spinners; use `inputMode="numeric"`; units shown as a suffix inside the field ("km", "W", "dias"), not only in the label.
- Currency: `R$` prefix, pt-BR mask (`1.234,56`).
- Checkbox 16px, radius 4, checked `#001D3D` with white check; Toggle 36 × 20 (see guide). Clickable label.
- Form grid: 2 columns, `column-gap: 24px`, `row-gap: 16px`; single column below 900px.

### 1.5 Typography scale (P1)

Several labels and table texts render around 10–11px. Minimum size anywhere is **12px**; body text is 14px.

| Token | Size / weight / line-height |
|---|---|
| `page-title` | 24 / 700 / 30 |
| `page-subtitle` | 14 / 400 / 20, `#5E6D79` |
| `section-title` (card title) | 16 / 600 / 22 |
| `section-subtitle` | 13 / 400 / 18, `#5E6D79` |
| `body` | 14 / 400 / 20 |
| `label` | 13 / 500 / 18 |
| `caption` / table header | 12 / 500 / 16, `#5E6D79` |
| `kpi` | 32 / 700 / 36 |

### 1.6 Page layout (P1)

- Page padding: `32px` horizontal, `24px` top, `40px` bottom.
- **Page header**: breadcrumb (13px, `#5E6D79`, e.g. "Estoque / Novo modelo", links on each segment) → title + subtitle on the left, actions on the right (secondary actions, then one primary). Header `margin-bottom: 24px`.
- **Max content width**: settings and form pages are capped at `max-width: 960px` (forms currently stretch to ~1300px, making inputs absurdly wide). Lists, tables, kanban and dashboards use full width.
- Cards: `padding: 20px 24px`, radius 12, border `1px #CBD4DC`, no shadow, `gap` between cards 16px.
- **Form pages** (Novo contato, Novo modelo, and later edit pages): sticky footer bar at the bottom of the viewport (`height: 64px`, white, top border `#CBD4DC`, actions right-aligned: "Cancelar" secondary + primary), shown when the form is dirty or always on create pages. Warn before leaving with unsaved changes.

### 1.7 WhatsApp disconnected banner (P1)

Currently a tall red banner on every page, duplicated by a second red chip on the WhatsApp page.

- Make it a compact bar: `height: 40px`, full width of the content area, `background: #FEF3F2`, bottom border `#F1C7C2`, icon `alert-circle` 16px `#B42318`, text 13px / 500 `#B42318`, action on the right as `Button variant=secondary size=sm` "Reconectar" (admins only; sellers see "Avise um administrador").
- Do not show it on `/ajustes/whatsapp` (the page already shows the status).
- Sticky at the top of the content area, not inside the page flow.

### 1.8 Feedback states (P1)

- **Toasts** for save/create/delete results: bottom-right, 360px wide, 4s, success with green left border `#369A46`, error with `#B42318`. Every save must produce one; currently saves give no visible feedback.
- **Loading**: skeletons matching the final layout (tables: 5 skeleton rows; cards: blocks). No layout shift.
- **Empty states**: centered in the card, `padding: 48px 24px`: Lucide icon 32px `#5E6D79`, title 16/600, one line of explanation 14px `#5E6D79`, primary CTA. Examples:
  - Contatos: "Nenhum contato ainda" · "Os contatos aparecem aqui quando chegam pelo WhatsApp ou são cadastrados." · [Novo contato]
  - Estoque: "Nenhum modelo cadastrado" · "Cadastre os modelos para a IA e a equipe enviarem fotos e informações." · [Novo modelo]

### 1.9 Navigation and unfinished pages (P1)

- The default route after login is `/tarefas`, which shows "Em breve". The first screen the owner sees is empty. Set the default route to the first **built** screen (today: `/contatos`; when Conversas ships, `/conversas`).
- Hide nav items for unbuilt routes behind a feature flag, or show them with a proper placeholder: icon, "Em construção", one line on what the screen will do, and a link to the design image. Never a bare "Em breve".
- Custom 404 is fine; add the sidebar to it so users aren't stranded.

### 1.10 Accessibility baseline (P1)

- Every interactive element is reachable by keyboard and shows the focus-visible style.
- Icon-only controls have `aria-label`.
- Hit targets are at least 32 × 32 (40 × 40 preferred).
- Contrast: `#5E6D79` on `#F2F5F7` is the minimum allowed pairing for text; never use `#5E6D79` below 12px.

---

## 2. Screen-specific issues

### 2.1 Login
- Broken logo (1.1). Use `zenthor-symbol.svg` at 56px above the title.
- Add a show/hide password toggle (icon-only ghost button inside the field), an inline error message for wrong credentials, and `loading` on the submit button.
- Inputs follow 1.4 (white, not grey).

### 2.2 Contatos (list), must match `06-contatos-e-listas.png`
- Replace the 10-field filter wall + "Filtrar"/"Limpar" with the design: **left column of saved lists** (272px) and above the table a **search input (debounced 300ms, filters as you type)** + **filter chips** (each applied filter is a removable chip; "+ Filtro" opens a popover with the available fields). No "Filtrar" button.
- Table per guide §3: header row on `#F2F5F7`, rows 52px, name 14/600, hover `#F7F9FA`, whole row clickable (opens the contact), checkbox column for bulk actions.
- Pagination: "Mostrando 1–25 de N" on the left, compact prev/next icon buttons on the right; hide when there is one page.

### 2.3 Novo contato / Novo modelo
- Breadcrumb instead of "Cancelar"/"Voltar para o estoque" text at the top (1.6).
- Sticky footer with "Cancelar" + "Criar contato" / "Criar modelo" (1.3, 1.6). Today the create page says "Salvar alterações".
- Required fields marked (contact: Nome or Telefone; model: Marca, Modelo, Preço).
- "Não enviar mensagens" checkbox: rename to "Não receber mensagens automáticas (opt-out)" with helper text.
- Novo modelo: after creation, redirect to the model page (`10-estoque-modelo.png`) where colors, quantities and photos are managed. Group the spec fields into 2 cards (Ficha técnica, Preço e pagamento) instead of 6 small cards; "Modelo ativo" becomes a Toggle in the page header.

### 2.4 Estoque (list), must match `09-estoque.png`
- Header: "Mostrar inativos" becomes a filter chip / segmented control ("Ativos | Inativos | Todos"), not a button.
- Model cards per design once models exist (main photo, units, quantity per color, "Sem estoque" tag).

### 2.5 Ajustes (all pages)
- Settings sub-nav matches `12-ajustes-whatsapp.png`: 240px, white, right border, group labels 11/600 uppercase `#5E6D79`, items 13/500, `padding: 8px 10px`, radius 8, selected `#D8DFE6` background + 600 weight.
- Content capped at 960px (1.6).
- **WhatsApp**: match `12-ajustes-whatsapp.png`: status card with icon, green dot + "Conectado" / red dot + "Desconectado", number, actions on the right. When disconnected, show the **QR code inline** in the card (240px) with the 3 steps next to it, instead of a separate "Conectar" button. Remove the duplicate red chip. "Desconectar" only appears when connected.
- **Loja e horários**: one card per section; opening hours as a 7-row table: Day | Toggle "Aberto" | Abre | Fecha; times disabled when closed (no "Fechado" checkbox, no `--:--` placeholders); one "Salvar" in the sticky footer for the whole page.
- **Usuários**: table Nome | E-mail | Perfil | Status | ⋯. Perfil is a Select that saves on change (with a toast); no "Salvar perfil" buttons. Status is a Badge (green dot "Ativo" / grey "Inativo"). Row menu (⋯): "Redefinir senha", "Desativar" (confirm modal). Current user row shows a "Você" tag and no destructive actions. "Novo usuário" becomes a header button that opens a modal; generate the temporary password automatically and show it once with a copy button instead of an "initial password" field.
- **Etapas do funil**: per stage, an inline-editable row (drag handle `grip-vertical` 16px for reordering instead of ↑↓ buttons, name input, "Sistema" as a Tag (not a button), row menu for delete). One save per page or autosave on blur with a toast; no "Salvar etapa" button per row. "Adicionar etapa" as a ghost button with a `plus` icon at the end of each list.
- **Motivos de perda**: table Motivo | Retomar após | ⋯, inline editable; empty retomada shows "Sem retomada"; "dias" suffix inside the input; same save model as Etapas.
- **Etiquetas**: list of tags rendered as the Tag component in their color; create with a name input + a palette of 8 preset swatches (24px circles, selected = 2px `#001D3D` ring) + live preview. Remove the tiny native color inputs.
- **Origens**: same list pattern, grouped by type (Semente / Rede / Lança) with a Tag per type.

### 2.6 User menu
- Fine overall. Add the user's e-mail under the name (12px `#5E6D79`), 8px padding items, 36px item height, icons 16px, "Sair" last and separated by a divider.

---

## 3. Acceptance checklist for the fix PR(s)

- [ ] `/dev/ui` gallery exists and matches `00-componentes.png` and sections 1.2–1.4.
- [ ] Logo renders on the sidebar and the login page.
- [ ] Sidebar matches 1.2 at 1440 × 900 and 1280 × 800, with keyboard focus and tooltips.
- [ ] No grey filled inputs anywhere; no text under 12px; no full-width buttons inside tables.
- [ ] Every save shows a toast; every list has an empty state and a loading skeleton.
- [ ] Default route is a built screen; unbuilt routes are hidden or have a proper placeholder.
- [ ] Contatos, Estoque and every Ajustes page are reworked per section 2.
- [ ] PR shows before/after screenshots side by side with `docs/design/*.png`.
