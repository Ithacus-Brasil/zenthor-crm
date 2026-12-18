# R2 UI audit

## Evidence and method

The configured capture set contains 42 route states. Before/after captures and
Design | Antes | Depois sheets are under `/home/ubuntu/screens/r2-e/{before,after}/`.
Each configured state has 1440×900 and 1280×800 comparisons (84 sheets total);
the 1280 captures exceed the requested coverage. The 1280×600 contact form
capture is `after/contatos-novo-1280x600.png`.

The earlier screenshot set alone did not establish whether token conversion
changed rendered styles; pixel-diff thresholds are not used as a regression
verdict. A refreshed computed-style comparison and ten affected comparison
sheets now provide that evidence. Those ten sheets were visually inspected;
the settings route was also re-captured after restoring its 300px detail-panel
maximum width.

## Computed-style comparison

The throwaway Playwright capture records every visible element in `main` and
`aside` at 1440×900, with selector path, text snippet, font size, line height,
font weight, width, height, padding, margin, gap, border radius, and letter
spacing. The comparison matches selector path and text. Final artifacts:

- Base (`c4ea6a8`): `/home/ubuntu/screens/r2-e/style-diff/base-final4.json`
- R2-e: `/home/ubuntu/screens/r2-e/style-diff/r2e-current-final4.json`
- Diff JSON and summary: `/home/ubuntu/screens/r2-e/style-diff/diff-final.json`
  and `diff-final-summary.txt`
- Layout invariant results: `/home/ubuntu/screens/r2-e/style-diff/layout-invariant-final.json`
- Refreshed Design | Antes | Depois sheets:
  `/home/ubuntu/screens/r2-e/style-diff/recapture/compare/` for Agenda,
  Tarefas, Pipeline, Painel, and Contato at 1440×900 and 1280×800.
- Settings route recapture:
  `/home/ubuntu/screens/r2-e/style-diff/recapture/compare/ajustes-mensagens-automaticas-{1440x900,1280x800}-compare.png`.

The final pair covers 42 route states and 9,636 matched elements. It reports
7,276 element-property differences across 3,500 elements, plus 15 added and 14
removed unmatched element records. The original reported comparison had 27,779
differences; it used an earlier capture. The intermediate 7,910 comparison was
discarded after live style inspection contradicted it; the exact cause of that
stale snapshot was not established. The final count uses a refreshed base and a
current capture made after the live inspection. The final pair replaces the
settings-route entries with fresh base/current captures after the max-width fix.

The remaining style changes are accounted for by UI_REVIEW §1.5 and §1.6:

| Computed change | Count and values | Rule |
|---|---|---|
| Font size | 1,898 differences: 1,894 values below 12px raised to 12px (1,851 `11→12`, 20 `10→12`, 18 `9→12`, 5 `10.5→12`), plus four `21→24px` page titles | §1.5 minimum 12px and page-title scale. This includes Pipeline model tags and lead-card initials. |
| Page titles | Five line heights `28→30px`; Pipeline weight `600→700` | §1.5 page title `24/700/30`. Agenda, Contato, Painel, Pipeline, and Tarefas now use `text-page-title`. |
| Line height | 2,855 differences: five page-title lines `28→30px`; remaining 2,850 are 1,726 `14→16px`, 804 `20→18px`, 195 `20→16px`, 114 `13.75→15px`, 8 `16.25→18px`, and 3 `20→22px` | §1.5: 12px/16 caption, 13px/18 label, and 16px/22 section title. Tight badges retain their existing `leading-tight` ratio as text rises to 12px. |
| Card gap | One `.grid-cards` gap `14→16px`, reflected by one diff each in computed `gap`, `column-gap`, and `row-gap` | §1.6 16px card gap. |
| Width, height, margin | 492 width, 1,995 height, and 32 margin-related property differences | Text reflow and alignment resulting from the typography changes above; no padding or border-radius differences. |

The CSS namespace hypothesis was not reproduced: compiled CSS contains
`.text-size-body`, which computes to 14px at runtime. The compiled selectors
`gap-compact`, `py-compact`, `max-w-form-ai`, `leading-compact`, `rounded-tag`,
`z-base`, `opacity-muted`, `aspect-media-card`, and responsive
`xl:grid-cols-dashboard-forecast` were also checked. The dashboard grid's
missing `--spacing-dashboard-right-min` was added at 250px, matching the base
column minimum. The `text-size-emphasis` and `text-size-title-small` line-height
tokens are 20px, avoiding unsupported 24px line-height changes. The conflicting
`max-w-contact-details` utility resolved to the 320px spacing token; the
300px `--container-detail-panel` now supplies `max-w-detail-panel` and both
detail-panel grid columns. The 320px contact-details column remains a distinct
token. Runtime checks confirm the max width is 300px at all three invariant
viewports.

Added/removed unmatched records were inspected separately. They represent
relative conversation-date grouping, a changing dashboard summary, one
additional saved-list row, a textarea `data-slot` selector, the “Falhas
recentes” card, and native selects represented by accessible combobox buttons;
they are not style-property differences. Token cleanup consolidates equivalent
panel widths (360px and 300px), icon columns (28px), label columns (110px), and
pipeline columns (200px), retaining legacy utility aliases. The strict token
guard reports zero arbitrary and zero hex values.

## §3 acceptance checklist

| Checklist item | Result | Evidence |
|---|---|---|
| `/dev/ui` gallery matches `00-componentes.png` and sections 1.2–1.4 | PASS | `dev-ui-{1440x900,1280x800}-compare.png`; full gallery at `after/dev-ui-full-1440.png`. |
| Logo renders in the sidebar and on login | PASS | `login-{1440x900,1280x800}-compare.png`, sidebar on every authenticated capture; `BrandSymbol` is used in both shells. |
| Sidebar matches §1.2 at 1440×900 and 1280×800, including focus and tooltips | PASS | `SidebarItem` has visible focus styles and a right-side tooltip; `sidebar-item.test.tsx` checks tooltip-on-hover, and `app-sidebar.test.tsx` checks navigation names, active state, and order. Layout invariant passed 96 authenticated route/viewport pairs; `max-w-detail-panel` computes to 300px. |
| No gray-filled form controls, text below 12px, or full-width table buttons | PASS | `control-background.test.tsx` checks white input/select/textarea backgrounds. Typography tokens in `globals.css` start at 12px (`caption`); screenshot review found no full-width table buttons. Strict token guard reports zero arbitrary and hex utilities. |
| Every save gives feedback; lists have empty states and loading skeletons | PASS | Save feedback uses `SettingsActionMessage`/`useActionToast`, `FlashToast`, and `notify`; list states use shared `EmptyState` and route skeletons. Ten route `loading.tsx` files are present. |
| Default route is built; unfinished routes are hidden or have proper placeholders | PASS | `/` redirects to the built `/conversas` route. Authenticated 404 retains the sidebar; the configured navigation routes render application screens rather than bare “Em breve” pages. |
| Contatos, Estoque, and every Ajustes page follow §2 | PASS | All configured Contatos, Estoque, and Ajustes routes were captured at both sizes and visually reviewed; see route matrix. |
| Before/after screenshots accompany the design references | PASS | The 84 comparison sheets are in `/home/ubuntu/screens/r2-e/after/`; routes with a configured design asset include its Design panel. |

## Layout invariant

| Viewport | Authenticated routes | Document-scroll failures | Sidebar-top failures | Standard H1 spread | WhatsApp/Loja H1 spread | Result |
|---|---:|---:|---:|---:|---:|---|
| 1440×900 | 32 | 0 | 0 | Δx 0 / Δy 0.8px | 0.0px | PASS |
| 1280×800 | 32 | 0 | 0 | Δx 0 / Δy 0.8px | 0.0px | PASS |
| 1280×600 | 32 | 0 | 0 | Δx 0 / Δy 0.8px | 0.0px | PASS |

All 96 authenticated route/viewport pairs passed. The 0.8px H1 spread is the
Pipeline title's intentional vertical centering alongside its segmented
control; the invariant allows a 2px spread. Public `/login` at 1280×600 passed
previously with a 600px document height and visible submit button; the contact
creation footer also remains visible at 1280×600.

## Route matrix

| Capture / route | §3 item(s) | Result and visible differences | Fix commit |
|---|---|---|---|
| `conversas` — `/conversas` | 3.3–3.6, 3.8 | PASS. The empty middle panel is shown and the right panel is hidden until selection. This is an intentional state change from the earlier selected-thread capture. | `cf35f0c`, `14370a7`, `a8ed2ad` |
| `conversas-thread` — `/conversas` (selected conversation) | 3.5, 3.8 | PASS. A selected thread restores the conversation and contact panels; message content varies between captures. | `14370a7`, `a8ed2ad` |
| `contato` — `/contatos` (first contact) | 3.4, 3.7, 3.8 | PASS. The page title follows §1.5 at 24/700/30; the selected contact content differs between captures. | `e338de2`, `a8ed2ad` |
| `pipeline` — `/pipeline` | 3.3–3.6, 3.8 | PASS. The page title follows §1.5 at 24/700/30; model tags and lead-card initials meet the 12px minimum. Header and columns remain aligned. | `e455e1a`, `e9bb366`, `a8ed2ad` |
| `painel` — `/painel` | 3.3–3.5, 3.8 | PASS. The 250px dashboard grid minimum matches the base; the page title follows §1.5. KPI and cost values differ with local data. | `a8ed2ad` |
| `ia` — `/ia` | 3.3–3.5, 3.8 | PASS. IA shell and panels are aligned; no visible layout regression. | `a8ed2ad` |
| `contatos` — `/contatos` | 3.4–3.8 | PASS. Table and saved-list layout are stable; contact rows differ. | `cf35f0c`, `a8ed2ad` |
| `contatos-lista-perdidos` — `/contatos` (saved list) | 3.5, 3.7, 3.8 | PASS. Saved-list view is stable; displayed records differ. | `cf35f0c`, `a8ed2ad` |
| `contatos-listas` — `/contatos/listas` | 3.5, 3.7, 3.8 | PASS. List route resolves to the contacts list UI without a layout shift. | `cf35f0c`, `a8ed2ad` |
| `agenda` — `/agenda` | 3.3–3.6, 3.8 | PASS. The page title follows §1.5 at 24/700/30; grid geometry is stable and appointment entries differ between captures. | `e455e1a`, `9d2e0bb`, `a8ed2ad` |
| `tarefas` — `/tarefas` | 3.3–3.6, 3.8 | PASS. The page title follows §1.5 at 24/700/30; task rows differ, but the list and controls remain aligned. | `5a53260f`, `a8ed2ad` |
| `estoque` — `/estoque` | 3.3–3.8 | PASS. Model-card layout is stable; the captures show different model counts. | `2c30765`, `a8ed2ad` |
| `estoque-novo` — `/estoque/novo` | 3.4, 3.7, 3.8 | PASS. Form controls and footer are aligned at both sizes. | `e338de2`, `a8ed2ad` |
| `contatos-novo` — `/contatos/novo` | 3.4, 3.7, 3.8 | PASS. Create form is stable; the footer is visible at 1280×600. | `e338de2`, `a8ed2ad` |
| `estoque-modelo` — `/estoque` (first model) | 3.4, 3.7, 3.8 | PASS. Before shows the loading skeleton; after shows the loaded model details. This is a capture-timing difference, not a layout regression. | `a8ed2ad` |
| `arquivos` — `/estoque/arquivos` | 3.5, 3.7, 3.8 | PASS. File-list content differs between captures; layout is stable. | `a8ed2ad` |
| `estoque-historico` — `/estoque/historico` | 3.5, 3.7, 3.8 | PASS. History content differs; table geometry is stable. | `a8ed2ad` |
| `ajustes-whatsapp` — `/ajustes/whatsapp` | 3.3, 3.5, 3.7, 3.8 | PASS. The disconnected/QR-generation state is visible and was accepted as designed; no QR was scanned. | `e338de2`, `a8ed2ad` |
| `dev-ui` — `/dev/ui` | 3.1, 3.3–3.4, 3.8 | PASS. Gallery primitives and states match the configured component reference. | `a8ed2ad` |
| `login` — `/login` | 3.2, 3.4, 3.8 | PASS. Logo and form are stable; short-screen fit is separately covered by the invariant. | `e338de2`, `a8ed2ad` |
| `user-menu` — `/conversas` (menu open) | 3.2–3.3, 3.8 | PASS. Account menu remains visible and aligned over the conversation list. | `e338de2`, `a8ed2ad` |
| `ajustes` — `/ajustes` | 3.7–3.8 | PASS. Settings navigation and content remain aligned. | `a8ed2ad` |
| `ajustes-loja` — `/ajustes/loja` | 3.7–3.8 | PASS. Store details and opening-hours table remain aligned. | `a8ed2ad` |
| `ajustes-usuarios` — `/ajustes/usuarios` | 3.7–3.8 | PASS. User table and header actions remain aligned. | `a8ed2ad` |
| `ajustes-pipeline` — `/ajustes/pipeline` | 3.7–3.8 | PASS. Stage configuration rows remain aligned. | `a8ed2ad` |
| `ajustes-motivos-de-perda` — `/ajustes/motivos-de-perda` | 3.7–3.8 | PASS. Reasons and return-period controls remain aligned. | `a8ed2ad` |
| `ajustes-etiquetas` — `/ajustes/etiquetas` | 3.7–3.8 | PASS. Empty tag-list state and add action remain aligned. | `a8ed2ad` |
| `ajustes-origens` — `/ajustes/origens` | 3.7–3.8 | PASS. Origin groups remain aligned at both sizes. | `a8ed2ad` |
| `ajustes-respostas-rapidas` — `/ajustes/respostas-rapidas` | 3.5, 3.7–3.8 | PASS. Empty state and create action remain aligned. | `a8ed2ad` |
| `ajustes-mensagens-automaticas` — `/ajustes/mensagens-automaticas` | 3.4–3.5, 3.7–3.8 | PASS. Message settings cards and controls remain aligned. | `a8ed2ad` |
| `ajustes-custos` — `/ajustes/custos` | 3.4, 3.7–3.8 | PASS. Cost settings cards and controls remain aligned. | `bb9bc3c`, `9f646ab`, `c4ea6a8`, `a8ed2ad` |
| `ajustes-sistema` — `/ajustes/sistema` | 3.5, 3.7–3.8 | PASS. System cards remain aligned. The screenshots predate cleanup and show 502 demo rows; final local demo total is zero. | `a8ed2ad` |
| `ia-cidades` — `/ia/cidades` | 3.4–3.5, 3.8 | PASS. City controls and test panel remain aligned. | `a8ed2ad` |
| `ia-instrucoes` — `/ia/instrucoes` | 3.4–3.5, 3.8 | PASS. Instruction field and test panel remain aligned. | `a8ed2ad` |
| `ia-loja` — `/ia/loja` | 3.4–3.5, 3.8 | PASS. Store details and hours remain aligned. | `a8ed2ad` |
| `ia-pagamento` — `/ia/pagamento` | 3.4–3.5, 3.8 | PASS. Payment settings remain aligned. | `a8ed2ad` |
| `ia-passagem` — `/ia/passagem` | 3.4–3.5, 3.8 | PASS. Handoff settings remain aligned. | `a8ed2ad` |
| `ia-perguntas-frequentes` — `/ia/perguntas-frequentes` | 3.4–3.5, 3.8 | PASS. FAQ cards remain aligned; no visible layout regression. | `a8ed2ad` |
| `ia-qualificacao` — `/ia/qualificacao` | 3.4–3.5, 3.8 | PASS. Qualification controls remain aligned. | `a8ed2ad` |
| `ia-registros` — `/ia/registros` | 3.5, 3.8 | PASS. Empty log state and filters remain aligned. | `a8ed2ad` |
| `ia-regras` — `/ia/regras` | 3.4–3.5, 3.8 | PASS. Rule cards and controls remain aligned. | `a8ed2ad` |
| `ia-tom-de-voz` — `/ia/tom-de-voz` | 3.4–3.5, 3.8 | PASS. Voice settings remain aligned. | `a8ed2ad` |

## Visible pixel/content differences

- `/pipeline`: model tags and avatar initials are visibly larger than the base
  because their former 9–11px text now meets the §1.5 12px minimum. The H1 is
  normalized to 24/700/30. The ten re-shot sheets show the expected typography
  changes; Pipeline columns and the Painel grid remain aligned.
- `/agenda`, `/contato`, `/painel`, and `/tarefas`: H1s previously using a
  21px `text-2xl` size now use the §1.5 24/700/30 page-title utility.
- `/ajustes/mensagens-automaticas`: the 1440×900 and 1280×800 recaptures show
  no panel-width regression; the detail panel maximum is restored to 300px.
- `/conversas`: the after capture shows the intentional unselected state with
  the right panel hidden; `conversas-thread` shows the selected state and panel.
- `/agenda`, `/contato`, `/arquivos`, `/estoque`, `/estoque-historico`,
  `/painel`, `/pipeline`, and `/tarefas`: displayed records, appointments, or
  metric values differ between captures. The surrounding layout remains stable.
- `/estoque-modelo`: before is a loading skeleton and after is loaded content.
- `/ajustes/whatsapp`: the disconnected QR-generation state is shown; this is
  the accepted mount behavior.
- `/ajustes/sistema`: screenshots were taken while the local demo fixture had
  502 rows; cleanup afterward returned the total to zero.

The screenshots are under `/home/ubuntu/screens/r2-e/`; no design-only or
reference images were modified.
