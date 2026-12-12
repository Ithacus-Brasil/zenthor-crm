# Zenthor EV CRM — Project Brief

> **Audience:** Devin (autonomous software engineer).
> **Purpose:** Single source of truth for building the Zenthor EV CRM. Read it fully before starting.
> **Language rule:** All code, comments, docs and commit messages in **English**. All **user-facing UI text in Brazilian Portuguese (pt-BR)**. Dates `DD/MM/YYYY`, currency `R$`, timezone `America/Sao_Paulo`.

---

## Table of Contents
1. [How to work on this project](#1-how-to-work-on-this-project)
2. [Business context](#2-business-context)
3. [Tech stack](#3-tech-stack)
4. [Glossary](#4-glossary)
5. [Functional requirements](#5-functional-requirements)
   - 5.1 Chat (WhatsApp inside the CRM)
   - 5.2 Contacts
   - 5.3 Pipeline
   - 5.4 Visits, calendar and tasks
   - 5.5 Lost-lead recovery and lists
   - 5.6 Inventory
   - 5.7 AI agent
   - 5.8 Dashboard
   - 5.9 Settings
6. [Roles and permissions](#6-roles-and-permissions)
7. [Messaging catalog and rules](#7-messaging-catalog-and-rules)
8. [Default values](#8-default-values)
9. [Non-functional requirements](#9-non-functional-requirements)
10. [Out of scope](#10-out-of-scope)
11. [Data migration](#11-data-migration)
12. [Reference: useful behaviors of the current CRM](#12-reference-useful-behaviors-of-the-current-crm)
13. [Definition of done](#13-definition-of-done)

Requirement IDs (e.g. `CHAT-03`) are used so plans, tasks, PRs and tests can reference them.

---

## 1. How to work on this project

You are expected to work **autonomously** from planning to delivery.

### 1.1 Workflow
1. **Plan first.** Create `docs/ARCHITECTURE.md` (components, hosting, data flow, WhatsApp server, AI), `docs/DATA_MODEL.md` (tables, relations, RLS policies) and `docs/PLAN.md` (phases → small tasks in execution order, each with requirement IDs and acceptance criteria). Commit them in the first PR.
2. **Execute phase by phase**, following `docs/PLAN.md`. Suggested phase order (adjust if you have a better reason, and record why):
   1. Foundation: repo, Next.js app, Supabase project, auth, roles/RLS, layout and navigation in pt-BR, CI.
   2. Inventory (needed by chat and AI).
   3. Contacts.
   4. WhatsApp connector service + Chat.
   5. Pipeline.
   6. Visits, calendar, tasks, "My day".
   7. Automated messages and follow-up cadences.
   8. AI agent (settings, test chat, logs, handoff).
   9. Lost-lead recovery, saved lists, assisted send.
   10. Dashboard.
   11. Hardening: monitoring, backups, performance, docs.
3. **Small PRs.** One task per PR. The reviewer has basic programming knowledge: each PR description must explain in plain English what changed, why, which requirement IDs it covers, and step-by-step how to test it.
4. **Track progress** in `docs/PROGRESS.md` (done / in progress / next / blockers). Update it in every PR.
5. **Decide and document.** When this brief is silent or ambiguous, pick the simplest reasonable option, record it in `docs/DECISIONS.md` (decision, alternatives, reason) and keep going. Do not stop for minor choices.
6. **Only stop and ask the human** for things you cannot do yourself:
   - credentials, API keys, paid accounts, domain/DNS;
   - scanning the WhatsApp QR code;
   - connecting the store's **real** WhatsApp number (never do it without explicit approval);
   - anything irreversible in production;
   - a conflict in this brief that changes scope.
   Batch questions together, and continue with other tasks while waiting.

### 1.2 Engineering rules
- Separate **staging** and **production** environments. Use a test WhatsApp number in staging.
- Automated tests for business rules (messaging rules, permissions/RLS, AI handoff, stock decrement, lost-reason flows).
- Database changes only through versioned migrations.
- Secrets only in environment variables; document them in `README.md` (`.env.example`).
- `README.md` must explain local setup, environments and deployment.
- **UI:** Every screen follows `docs/UI_GUIDELINES.md` and matches its image in `docs/design/`. The linked Figma file is the source of truth (Figma wins over an image; if the guide and image disagree, ask). Every PR that adds or changes a screen includes screenshots of the implemented screens.

---

## 2. Business context

- **Company:** Zenthor EV (legal entity: Ithacus Comércio Importação e Exportação Ltda.), a store selling electric scooters/motorcycles ("autopropelidos") in Goiânia, Brazil.
- **Problem:** they use a paid third-party CRM (uCars) designed for car dealerships. It is expensive, has bugs, and most of its modules are unused. This project replaces it with a simpler CRM built for their business.
- **How sales work today:**
  - ~380 new leads/month. ~83% come from Meta ads (click-to-WhatsApp); the rest message the WhatsApp number directly.
  - Everything happens on **WhatsApp**. An AI does the first reply, then a salesperson takes over.
  - Few products: a handful of models (e.g. ZTR, ZTX, ZWS), each in several colors, priced around R$ 13,000–14,000.
  - Payment: down payment + installments on **credit card**. **No financing.**
  - Team: 4 users (owners/admins, sales manager, finance/sales).
- **Minimum to replace the current CRM:** Chat + Inventory + AI. Pipeline, follow-ups, visit confirmations and tasks are also required in the first version.

---

## 3. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Web app (frontend + backend) | **Next.js** (App Router, TypeScript) | |
| Database, auth, storage, realtime | **Supabase** | Postgres + RLS, Supabase Auth, Storage, Realtime |
| Web hosting | **Vercel** | |
| Code | **GitHub** | |
| WhatsApp connector | **QR-code based (unofficial)**, e.g. Evolution API (Baileys) | Must run on a **separate, always-on server** (Vercel cannot hold persistent connections). Prefer a São Paulo region. |
| Background jobs / scheduler | Your choice | Needed for scheduled messages, cadences, auto-lost, reminders |
| AI | Your choice of LLM provider | Must support **image understanding** and **audio transcription**. Justify the choice in `docs/DECISIONS.md`. |

You may propose changes to the stack if there is a strong reason; record them in `docs/DECISIONS.md`.

---

## 4. Glossary

| Term | Meaning |
|---|---|
| Contact | A person (lead or customer). One record per person for life. |
| Lead | A contact that has not bought yet. |
| Customer | A contact that has bought (same record, different status). |
| Salesperson | User with the `seller` role. Portuguese: *vendedor*. |
| Handoff | The AI transferring a conversation to a salesperson. |
| Qualified | A lead with name, city and model of interest filled. |
| Visit | An in-store appointment with a lead. |
| Cadence | A sequence of follow-up touches over time. |
| Assisted send | The system pre-fills a message; a human reviews and clicks send. |
| Opt-out | Contact flag "does not want to receive messages". |
| Lead source types | **Seeds** (referrals), **Nets** (marketing: Meta ads, Instagram, Mercado Livre…), **Spears** (store-initiated outreach). From the book *Predictable Revenue*. |

---

## 5. Functional requirements

Rules updated on 12/12/2026 from `docs/UI_GUIDELINES.md` §5 (owner decisions D-34…D-40).

### 5.1 Chat (WhatsApp inside the CRM)

| ID | Requirement |
|---|---|
| CHAT-01 | Admin connects the store's **WhatsApp Business** number by scanning a QR code shown in the CRM. Connection status is always visible. |
| CHAT-02 | On connection, **import the chat history** that WhatsApp syncs to the linked device (enable full history sync). |
| CHAT-03 | Conversation list with search (name, phone, message text), filters (unread, assignee, pipeline stage, source) and unread counters. |
| CHAT-04 | Message types: text, images, video, audio, documents, location. |
| CHAT-05 | **Must feel like WhatsApp Web:** sent messages appear instantly (optimistic UI) with status *sending / sent / delivered / read*, and a retry action on failure. Incoming messages and "typing…" appear in real time. |
| CHAT-06 | **Edit a sent message** (within WhatsApp's allowed window). |
| CHAT-07 | **Send multiple photos at once.** |
| CHAT-08 | **Send photos directly from the inventory gallery** without re-uploading. |
| CHAT-09 | Record and send voice notes with good quality; file uploads show a progress bar. |
| CHAT-10 | Quick replies: saved templates triggered with "/" and supporting variables (`{name}`, `{model}`, `{store_name}`). |
| CHAT-11 | Contact side panel next to the conversation: contact fields, stage, assignee, tags, and quick actions (schedule visit, create task, mark won/lost). |
| CHAT-12 | **Pause / resume the AI** per conversation. |
| CHAT-13 | A separate inbox, outside the pipeline, for non-sales conversations (suppliers, internal matters). A conversation can be moved there and back. |
| CHAT-14 | **Saved files library** (screens 1b and 11): catalogs, spec sheets, videos, location and text files, organized by category and optionally by model. Each file has an **"IA pode enviar"** flag (the AI may send only flagged files) and a monthly send counter. Only manager/admin upload or delete. From the composer, a picker sends model photos (grouped by model + color with stock count; out-of-stock faded; multi-select; optional model caption) and library files. |

### 5.2 Contacts

| ID | Requirement |
|---|---|
| CONT-01 | **One record per person** from first contact to purchase. Lead and customer are the same entity with a status. |
| CONT-02 | Structured fields (used by filters and reports): name, phone, city, model of interest, source type + source detail, assignee, tags, notes, **opt-out**. |
| CONT-03 | Source uses three types — Seeds / Nets / Spears — each with a detail value (e.g. Nets → Meta ad). |
| CONT-04 | For leads coming from ads, store the ad referral data when WhatsApp provides it. |
| CONT-05 | Activity history per contact: stage changes, visits, tasks, won/lost, who did it and when. |
| CONT-06 | **Export contacts to CSV** (respecting the user's visibility). |

### 5.3 Pipeline

| ID | Requirement |
|---|---|
| PIPE-01 | Kanban with two phases; stages are editable by admins. Defaults: **Pre-sales (AI):** New lead → AI handling → Qualified. **Sales (salesperson):** Negotiating → Visit scheduled → Attended → **Won** / **Lost**. (UI labels in pt-BR: Novo lead, IA atendendo, Qualificado, Em negociação, Visita agendada, Compareceu, Ganho, Perdido.) |
| PIPE-02 | Drag cards between stages; filters by assignee, source, model, tag. |
| PIPE-03 | Card shows name, channel, last message preview, time in stage, assignee, model of interest, unread count. |
| PIPE-04 | **Marking as Lost requires a reason** from an admin-editable list. Reason-specific fields: Preço → expected price (optional); Modelo ou cor indisponível → model/color and back-in-stock alert; Comprou em outro lugar → where. Recovery date is pre-filled from the reason's delay and editable. Confirming cancels the open visit and tasks and adds the contact to the matching saved list. |
| PIPE-05 | Marking as Won records model, color (shows stock), total value, payment method (Cartão de crédito, Pix, Dinheiro, Entrada + cartão — **no financing**), and sale date; optional down payment, installments, delivery type + date, and note. It **decrements stock by 1** for that model + color, moves to Ganho, and cancels pending reminders/follow-ups. |
| PIPE-06 | New contacts enter "New lead" automatically; when the AI starts handling they move to "AI handling". |

### 5.4 Visits, calendar and tasks

| ID | Requirement |
|---|---|
| VIS-01 | **Scheduling a visit (by a salesperson or by the AI) does all of this atomically:** creates the calendar event (date, time, model of interest, salesperson), moves the lead to "Visit scheduled", adds it to the salesperson's "My day" on that date, and schedules the visit-confirmation messages (section 7). |
| VIS-02 | At visit time the salesperson marks **Attended** (lead → "Attended") or **No-show** (creates a "reschedule" task and cancels pending confirmations). |
| VIS-03 | Rescheduling or cancelling updates the calendar and replaces/cancels scheduled messages. |
| VIS-04 | Calendar with day, week and month views, filterable by salesperson. |
| TASK-01 | **"My day"** view per salesperson: today's visits, follow-ups, recovery tasks and other tasks; overdue items highlighted. |
| TASK-02 | Task fields: title, type (call, WhatsApp, visit, other), contact, assignee, due date/time, priority, status, optional suggested message. |
| TASK-03 | Tasks with a suggested message open the conversation with the message pre-filled; the user reviews and sends (assisted send). |

### 5.5 Lost-lead recovery and lists

| ID | Requirement |
|---|---|
| LIST-01 | **Saved lists (segments):** saved, named filters (e.g. "Lost – price – ZTX – last 60 days"). Filters: lost reason, date range, model, city, source, assignee, tag, stage. Lists update dynamically. |
| LIST-02 | **Recovery by reason:** marking a lead as Lost creates a recovery task after the delay configured for that reason. |
| LIST-03 | **Back-in-stock alert:** when a model + color goes from 0 to >0 units, notify and create recovery tasks for contacts lost with reason "model/color unavailable" for that item. |
| LIST-04 | **Assisted send to a list:** user picks a list and a message template; the CRM opens each conversation one after another with the message pre-filled (variables resolved); the user reviews and clicks send for each. **No automatic bulk sending.** Opted-out contacts are excluded. |
| LIST-05 | Export a list to CSV. |

### 5.6 Inventory

| ID | Requirement |
|---|---|
| INV-01 | Catalog by **model**: brand, model, version, year, specs (power W, top speed km/h, range km; battery voltage V, capacity Ah, type, removable; wheel size, brakes, dashboard), included items/accessories, description, photos, video URL, selling price, default payment condition. |
| INV-02 | **Quantity per color** within each model (e.g. ZTX → white 5, gray 3). |
| INV-03 | Photo gallery per model and **per color, uploaded on the model page** (screen 10): multi-file drop zone, JPG/PNG up to 10 MB, auto-resized for WhatsApp, drag to reorder, first photo = main photo. Reused by chat (CHAT-08, CHAT-14) and by the AI. |
| INV-04 | Inventory is the AI's source of truth: the AI **never offers a model/color with zero units**. |
| INV-05 | Stock changes are logged (who, when, before/after). |

### 5.7 AI agent

A **single conversational AI agent** handles WhatsApp conversations with leads. Time-based messages are sent by the automation engine with fixed templates (section 7), not by the AI.

#### Expected conversation flow
| ID | Step |
|---|---|
| AI-01 | Greet and ask for the **name**. |
| AI-02 | Ask for the **city**. |
| AI-03 | Find out the **model of interest**; send photos and info **gradually, in short messages** — never one long block. |
| AI-04 | Give the price and the default payment condition (down payment + credit card installments) **only when the setting "IA informa preços" is on**. Whether the AI states prices is still an open owner decision: keep it configurable, never hard-code either behavior. |
| AI-05 | **Hand off** when the lead wants to negotiate (discount, different down payment, multiple cards, special conditions), asks for a human, or the AI cannot answer. |
| AI-06 | May schedule a visit (following city rules), using store address, map link and opening hours. Scheduling triggers VIS-01. |

#### Handoff rules
| ID | Rule |
|---|---|
| AI-10 | "Qualified" = name, city and model of interest filled. |
| AI-11 | If qualification fails or the lead asks for a human, hand off anyway and flag the qualification as incomplete. |
| AI-12 | On handoff: send the lead a natural transition message, assign a salesperson (configurable round-robin), move the lead to the Sales phase, and notify the salesperson. **No AI-generated summary**; the structured fields the AI filled stay in the contact side panel. |
| AI-13 | **Never** say it will transfer to a salesperson without actually doing it. |
| AI-14 | **No AI after takeover.** Once a salesperson takes over a conversation, the CRM makes no AI calls for it: no replies, suggestions, analysis or summaries. Only exception: the on-demand "Transcrever áudio" button (AI-21). |

#### Required capabilities
| ID | Capability |
|---|---|
| AI-20 | Understand **images** sent by the lead (e.g. a photo of a scooter asking "do you have this one?"). |
| AI-21 | Voice notes: WhatsApp does not send a transcript. Transcribe automatically (OpenAI) **only while the AI is handling** the lead. After takeover, show a "Transcrever áudio" button on each voice note (on demand; the transcript is stored and shown under the audio). |
| AI-22 | Query inventory, including quantity per color. |
| AI-23 | Fill structured contact fields automatically (name, city, model of interest). **Never store extracted data as free text in notes.** |
| AI-24 | Handle common requests such as "send me the catalog" (send available models with photos). |
| AI-25 | Remember what the lead already said in the conversation; never ask again for information already given (e.g. visit date/time). |
| AI-26 | Human-like pacing: a few seconds between messages and a "typing…" indicator. |

#### Known problems of the current AI that must NOT happen
- Robotic language; everything sent in a single message.
- Does not understand photos or voice notes.
- Talks about **financing** (products are paid by credit card installments; no financing).
- Unaware of stock quantity; offers units that do not exist.
- Insists on store visits for leads living in other cities.
- Sends meaningless fillers like "one moment, I'll get back to you".
- Does not understand requests like "catalog".
- Hands off without greeting or collecting data — sometimes without actually handing off.
- Asks again for information the lead already gave.

#### Admin-editable configuration (no code)
| ID | Block | Examples |
|---|---|---|
| AI-30 | Store info | Address, map link, opening hours per weekday, holidays (shared with Settings) |
| AI-31 | Payment | Accepted methods and default condition |
| AI-32 | Forbidden rules | "Never mention financing", "Never offer discounts" |
| AI-33 | FAQ | Warranty, in-house workshop, test ride, delivery, catalog |
| AI-34 | Cities | Where store visits make sense; what to do with leads from other cities |
| AI-35 | Qualification | Which data to collect before handoff |
| AI-36 | Handoff | When to hand off and to whom (round-robin) |
| AI-37 | Tone | Formal/casual, emojis on/off, max length per message |
| AI-38 | Instructions | Free-text instructions / script for the agent |

#### Tooling for training the AI
| ID | Requirement |
|---|---|
| AI-40 | **Test chat** in the CRM that simulates a lead using the saved configuration, without sending anything to WhatsApp. |
| AI-41 | **Log of every AI turn**: input, output, tools/data consulted, reason for handoff. Reviewable by admins. |
| AI-42 | Global on/off for the agent, plus per-conversation pause (CHAT-12). |
| AI-43 | The AI appears as a pseudo-assignee ("IA") while handling a lead. |

### 5.8 Dashboard

| ID | Metric / feature |
|---|---|
| DASH-01 | Leads by source type (Seeds / Nets / Spears) and by detail. |
| DASH-02 | First response time (median and average). |
| DASH-03 | Stage conversion: lead → qualified → visit scheduled → attended → won. |
| DASH-04 | Visit attendance rate. |
| DASH-05 | Sales count and revenue for the month vs. **monthly target** (editable by managers). |
| DASH-06 | **Reverse-funnel forecast:** using current conversion rates, how many leads, qualified leads and visits are still needed to hit the target. |
| DASH-07 | Losses by reason and by model. |
| DASH-08 | Performance per salesperson (conversations, visits, sales, conversion). |
| DASH-09 | AI performance (handled, qualified, handed off, time to handoff). |
| DASH-10 | Date range filter. Sellers see only their own numbers. |
| DASH-11 | **CRM costs** (admin only, screen 4): every OpenAI call is logged with purpose, model, tokens or audio minutes and computed cost; monthly AI budget bar (default US$ 30) with an alert to admins at 80%; fixed monthly costs and the USD→BRL rate are set in Settings. |

### 5.9 Settings

| ID | Setting |
|---|---|
| SET-01 | Store info (same data used by the AI). |
| SET-02 | Users and roles. |
| SET-03 | WhatsApp connection: status, QR code, reconnect. |
| SET-04 | Pipeline stages, lost reasons and recovery delays per reason. |
| SET-05 | Automated messages: text, timing, rules, on/off per message type. |
| SET-06 | Quick replies and follow-up templates. |
| SET-07 | Tags. |
| SET-08 | Round-robin configuration for handoff. |
| SET-09 | Costs: fixed monthly costs (name, amount, currency), USD→BRL rate, monthly AI budget (default US$ 30). Admin only. |

---

## 6. Roles and permissions

Three fixed roles, enforced with **Supabase RLS** (not only in the UI). Design the model so configurable roles can be added later.

| Role | Can see | Can do |
|---|---|---|
| `seller` | Own contacts and conversations + unassigned ones | Chat, move in pipeline, schedule visits, mark won/lost, create tasks, use lists and assisted send, export own contacts. Cannot change prices or settings. |
| `manager` | Everything | Everything a seller can + reassign, full dashboard, edit inventory and prices, edit cadences/quick replies, set monthly target. |
| `admin` | Everything | Everything a manager can + users, WhatsApp connection, AI configuration and training, store info, stages, lost reasons, CRM costs. |

---

## 7. Messaging catalog and rules

### 7.1 Who sends each message
| # | Message | When | Sender |
|---|---|---|---|
| M1 | First reply | Lead sends first message | AI |
| M2 | Qualification and product info | During conversation | AI |
| M3 | Visit scheduling | Lead agrees to visit | AI or salesperson |
| M4 | Handoff notice | AI hands off | AI (to lead) + internal notification (to salesperson) |
| M5 | Visit-day good morning | Morning of visit day | Automation (fixed template) |
| M6 | Pre-visit reminder | 30 minutes before visit time — off by default; per-visit toggle; global default editable in Settings | Automation (fixed template) |
| M7 | Post-visit | Next day, if not won | Salesperson (suggested text, assisted send) |
| M8 | No-show | After marking no-show | Salesperson (suggested text) |
| M9 | Negotiation follow-up | Per cadence | Salesperson (suggested text) |
| M10 | Lost-lead recovery | Delay per lost reason | Salesperson (suggested text) |
| M11 | Back in stock | Model/color restocked | Salesperson (suggested text) |

"Suggested text" = the system creates a task on the right day with the message pre-filled; the salesperson reviews and sends.

### 7.2 Visit-confirmation rules
| ID | Rule |
|---|---|
| MSG-01 | Visit scheduled for the same day → **do not** send M5. |
| MSG-02 | Visit scheduled less than 2 hours before its time → **do not** send M6. |
| MSG-03 | Lead sent a message on the visit day before M5's time → **do not** send M5. |
| MSG-04 | Visit cancelled or rescheduled → cancel old scheduled messages and schedule new ones. |

### 7.3 General rules
| ID | Rule |
|---|---|
| MSG-10 | When the lead replies, the active sequence stops and the salesperson takes over. |
| MSG-11 | Automated messages are only sent within store opening hours. |
| MSG-12 | Max 1 automated message per contact per day and none within 4 hours of the previous one (exception: M6). |
| MSG-13 | After the last follow-up without reply, the lead moves to Lost with reason "stopped responding" after the configured delay. |
| MSG-14 | Opted-out contacts never receive automated messages and never appear in lists. |
| MSG-15 | A salesperson can pause automated messages for a contact. |
| MSG-16 | Messages typed by humans are sent **immediately** (no pacing queue). Anti-ban pacing applies only to AI and automations. |
| MSG-17 | All templates, timings and on/off switches are editable in Settings (SET-05). |
| MSG-18 | Suggested messages (post-visit, follow-up, recovery, back in stock) are fixed templates with variables, never AI-generated. |

---

## 8. Default values

All editable in the CRM. Seed them in the database.

| Setting | Default |
|---|---|
| Lost reasons (pt-BR labels) | Preço; Forma de pagamento; Comprou em outro lugar; Mora longe / outra cidade; Parou de responder; Modelo ou cor indisponível; Só pesquisando; Outro |
| Auto-lost after no reply | 7 days after the last follow-up |
| Recovery delay by reason | Price / payment → 30 days; Stopped responding → 15 days; Just browsing → 45 days |
| Visit confirmation times | M5 at 08:00 on visit day (automatic); M6 30 minutes before visit time (off by default, per-visit toggle) |
| Negotiation follow-up cadence | 1, 3 and 7 days without reply |
| Store opening hours | Mon–Fri 08:00–18:00, Sat 08:00–12:00, Sun closed |

---

## 9. Non-functional requirements

### 9.1 WhatsApp reliability (QR-code connector)
| ID | Requirement |
|---|---|
| NFR-01 | Session persisted: restarting the server does not require a new QR scan. |
| NFR-02 | Auto-reconnect; if not reconnected within a few minutes, alert admins and show status in the CRM. |
| NFR-03 | Every inbound and outbound message is stored in the database immediately; the CRM reads from the database, not from WhatsApp. |
| NFR-04 | Outbound send queue with retries and idempotency (no duplicates). |
| NFR-05 | Media downloaded asynchronously and stored in Supabase Storage. |
| NFR-06 | Pin the connector/library version; upgrade only after testing in staging. |
| NFR-07 | **Channel provider abstraction:** WhatsApp access goes through an interface so the official Meta Cloud API (coexistence mode) can replace the QR connector later without rewriting the CRM. |
| NFR-08 | During the pilot, the current CRM stays linked to the same number (WhatsApp allows up to 4 linked devices). Do not break that. |

### 9.2 Performance
| ID | Requirement |
|---|---|
| NFR-10 | Real-time updates via Supabase Realtime. |
| NFR-11 | Conversations load newest messages first and paginate older ones on scroll. |
| NFR-12 | Chat and pipeline remain fast with tens of thousands of messages. |

### 9.3 Data, security, operations
| ID | Requirement |
|---|---|
| NFR-20 | LGPD: opt-out respected everywhere; personal data protected by RLS. |
| NFR-21 | Automated database backups. |
| NFR-22 | Error tracking and basic monitoring (web app, WhatsApp server, background jobs). |
| NFR-23 | Audit trail for key actions (assignments, stage changes, stock changes, settings changes). |

---

## 10. Out of scope

Do **not** build in this version:
- Automatic bulk messaging / campaigns (the store uses the phone's broadcast list).
- Phone/voice calls through the CRM.
- Post-sales.
- Contracts, quotes and documents.
- Invoicing (NF-e), finance, expenses, per-unit cost/profit.
- Marketplace publishing (Mercado Livre, OLX, etc.).
- Multiple stores/branches and multiple pipelines.
- Dialer / VoIP.

---

## 11. Data migration

- The current CRM has been in use only briefly. The relevant data are the **WhatsApp conversations**, imported through history sync when the number is linked (CHAT-02).
- Leads, stages and assignees from the current CRM do not need to be migrated.
- Inventory will be re-entered manually (few models). Provide a simple admin form; bulk import is optional.

---

## 12. Reference: useful behaviors of the current CRM

Use as **functional inspiration only**, not as a UI to copy:
- Contact side panel next to the chat with inline editing.
- Stage automations in a trigger → action format (lead enters stage, time in stage, tag added, keyword received → move stage, assign, create task, send message, activate AI).
- Per-conversation AI pause button.
- Quick replies with "/" shortcut and variables.
- First response time metric.
- Change history for contacts and inventory.
- AI uses store address, map and opening hours when confirming visits.

---

## 13. Definition of done

The first version is done when:
1. All requirement IDs in sections 5–9 are implemented and covered by `docs/PLAN.md`.
2. Business-rule tests pass in CI.
3. Staging works end-to-end with a test WhatsApp number: inbound lead → AI qualification → handoff → visit scheduled → confirmations sent per rules → attended → won (stock decremented) → dashboard updated.
4. Production is deployed, documented in `README.md`, and ready for the store's real number to be linked after human approval.
5. `docs/PROGRESS.md` shows no open blockers.
