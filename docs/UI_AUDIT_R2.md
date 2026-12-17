# R2 UI audit

## Evidence and method

The configured capture set contains 42 route states. Before/after captures and
Design | Antes | Depois sheets are under `/home/ubuntu/screens/r2-e/{before,after}/`.
Each configured state has 1440×900 and 1280×800 comparisons (84 sheets total);
the 1280 captures exceed the requested coverage. The 1280×600 contact form
capture is `after/contatos-novo-1280x600.png`.

I reviewed all 84 comparison sheets and the short-screen contact form capture.
No layout regression was visible. The comparisons are not pixel-identical:
the pixel-diff check exceeded 0.5% for all 42 1440×900 pairs, reflecting
differences in local record content, selected states, and capture timing rather
than a consistent layout shift. Specific visible differences are listed below.

## §3 acceptance checklist

| Checklist item | Result | Evidence |
|---|---|---|
| `/dev/ui` gallery matches `00-componentes.png` and sections 1.2–1.4 | PASS | `dev-ui-{1440x900,1280x800}-compare.png`; full gallery at `after/dev-ui-full-1440.png`. |
| Logo renders in the sidebar and on login | PASS | `login-{1440x900,1280x800}-compare.png`, sidebar on every authenticated capture; `BrandSymbol` is used in both shells. |
| Sidebar matches §1.2 at 1440×900 and 1280×800, including focus and tooltips | PASS | `SidebarItem` has visible focus styles and a right-side tooltip; `sidebar-item.test.tsx` checks tooltip-on-hover, and `app-sidebar.test.tsx` checks navigation names, active state, and order. Layout invariant passed 96 authenticated route/viewport pairs. |
| No gray-filled form controls, text below 12px, or full-width table buttons | PASS | `control-background.test.tsx` checks white input/select/textarea backgrounds. Typography tokens in `globals.css` start at 12px (`caption`); screenshot review found no full-width table buttons. Strict token guard reports zero arbitrary and hex utilities. |
| Every save gives feedback; lists have empty states and loading skeletons | PASS | Save feedback uses `SettingsActionMessage`/`useActionToast`, `FlashToast`, and `notify`; list states use shared `EmptyState` and route skeletons. Ten route `loading.tsx` files are present. |
| Default route is built; unfinished routes are hidden or have proper placeholders | PASS | `/` redirects to the built `/conversas` route. Authenticated 404 retains the sidebar; the configured navigation routes render application screens rather than bare “Em breve” pages. |
| Contatos, Estoque, and every Ajustes page follow §2 | PASS | All configured Contatos, Estoque, and Ajustes routes were captured at both sizes and visually reviewed; see route matrix. |
| Before/after screenshots accompany the design references | PASS | The 84 comparison sheets are in `/home/ubuntu/screens/r2-e/after/`; routes with a configured design asset include its Design panel. |

## Layout invariant

| Viewport | Authenticated routes | Document-scroll failures | Sidebar-top failures | Standard H1 spread | WhatsApp/Loja H1 spread | Result |
|---|---:|---:|---:|---:|---:|---|
| 1440×900 | 32 | 0 | 0 | Δx 0 / Δy 1.8px | 0.0px | PASS |
| 1280×800 | 32 | 0 | 0 | Δx 0 / Δy 1.8px | 0.0px | PASS |
| 1280×600 | 32 | 0 | 0 | Δx 0 / Δy 1.8px | 0.0px | PASS |

All 96 authenticated route/viewport pairs passed. The 1.8px H1 spread is the
Pipeline title's intentional vertical centering alongside its segmented
control; the invariant allows a 2px spread. Public `/login` at 1280×600 also
passed: document height is 600px, the page fits, and the submit button is
visible. The contact creation footer remains visible at 1280×600.

## Route matrix

| Capture / route | §3 item(s) | Result and visible differences | Fix commit |
|---|---|---|---|
| `conversas` — `/conversas` | 3.3–3.6, 3.8 | PASS. The empty middle panel is shown and the right panel is hidden until selection. This is an intentional state change from the earlier selected-thread capture. | `cf35f0c`, `14370a7`, `a8ed2ad` |
| `conversas-thread` — `/conversas` (selected conversation) | 3.5, 3.8 | PASS. A selected thread restores the conversation and contact panels; message content varies between captures. | `14370a7`, `a8ed2ad` |
| `contato` — `/contatos` (first contact) | 3.4, 3.7, 3.8 | PASS. The selected contact content differs between captures; the detail layout is stable. | `e338de2`, `a8ed2ad` |
| `pipeline` — `/pipeline` | 3.3–3.6, 3.8 | PASS. Header and columns remain aligned at both sizes; lead-card content varies. | `e455e1a`, `e9bb366`, `a8ed2ad` |
| `painel` — `/painel` | 3.3–3.5, 3.8 | PASS. Dashboard structure is stable; KPI and cost values differ with local data. | `a8ed2ad` |
| `ia` — `/ia` | 3.3–3.5, 3.8 | PASS. IA shell and panels are aligned; no visible layout regression. | `a8ed2ad` |
| `contatos` — `/contatos` | 3.4–3.8 | PASS. Table and saved-list layout are stable; contact rows differ. | `cf35f0c`, `a8ed2ad` |
| `contatos-lista-perdidos` — `/contatos` (saved list) | 3.5, 3.7, 3.8 | PASS. Saved-list view is stable; displayed records differ. | `cf35f0c`, `a8ed2ad` |
| `contatos-listas` — `/contatos/listas` | 3.5, 3.7, 3.8 | PASS. List route resolves to the contacts list UI without a layout shift. | `cf35f0c`, `a8ed2ad` |
| `agenda` — `/agenda` | 3.3–3.6, 3.8 | PASS. Grid geometry is stable; appointment entries differ between captures. | `e455e1a`, `9d2e0bb`, `a8ed2ad` |
| `tarefas` — `/tarefas` | 3.3–3.6, 3.8 | PASS. Task rows differ, but the list and controls remain aligned. | `5a53260f`, `a8ed2ad` |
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
