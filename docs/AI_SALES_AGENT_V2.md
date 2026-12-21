# Z-Thor v2: an AI that sells like a good salesperson

Status: proposal approved by the store owner on 2026-12-21. Owner: backend (packages/ai, worker). UI review: frontend.

This is not a list of new rules to append to the prompt. The owner asked to change how the agent **thinks**. Today it reacts to rules one at a time. It should reason like a real consultative salesperson. A real salesperson knows where the conversation is, remembers what they already asked, answers first and qualifies along the way, and only passes the lead on when there is something useful to pass.

## 1. What went wrong (real test-chat transcripts)

| # | Customer said | AI did | Problem |
|---|---|---|---|
| 1 | "Quanto tá a moto?" | "Um dos nossos vendedores já te chama aqui." + "Para te informar o preço, preciso saber o nome e o modelo…" | It hands off before knowing anything and asks a qualifying question in the same turn, which is contradictory. The handoff came from the price path (`priceFallback` → forced `price_question`, or the model's own `price_question` call) even though name and model were unknown. It also reads as gatekeeping: "to tell you the price I need X". |
| 2 | "Quais as formas de pagar" | "Aceitamos Cartão de crédito, Pix, Dinheiro e Entrada + cartão como formas de pagamento." | It is correct but robotic. There is no greeting (first message), it is a list read out loud, and it doesn't move the sale forward. |
| 3 | "Quanto tá" | "…modelo de scooter ou moto elétrica…" | The store doesn't sell scooters. The identity line in `prompt.ts` is hard-coded ("loja de scooters e motos elétricas"). |
| 4 | "Quais tem" | "Temos os modelos Zenthor ZTR, ZTX e ZWS, todos com qualidade muito superior à média do mercado, autonomia de 70 a 80 km, carga máxima de 200 kg e resistência à chuva (IP67)." then "Qual modelo você gostaria de saber mais? E em qual cidade você está?" | It sent no photos (it should send one per model). It is one long comma-spliced sentence of claims that sounds like an ad, not like someone explaining, so it has low credibility. It asks two questions. |
| 4b | (customer kept asking other things and ignored the city question) | It asked "em qual cidade você está?" again, word for word | No memory of what it already asked or whether the customer answered. |
| 4c | asked about a model that doesn't exist | "não está disponível" | It should say "não trabalhamos com esse modelo" when the model is neither in stock nor one we used to sell. "Not available" suggests we have it but it's out of stock. |
| 5 | "Tem financiamento?" | "Para esses modelos não trabalhamos com financiamento, mas dá para parcelar no cartão." | The customer feels dismissed. A very common question deserves a warm, explanatory answer that keeps the conversation going. |

Also from the owner:
- A registered FAQ answer must also cover **variations** of the same question, not only the exact wording.
- Qualification does **not** have to come at the end. It is woven into the conversation whenever it fits naturally.

## 2. The mental model: a consultative salesperson

The agent works through these goals. **They are not a fixed sequence.** On every turn it decides which one matters now.

1. **Welcome.** Make the customer feel well received. In the first reply, greet briefly in the customer's register.
2. **Understand.** Find out what the customer actually wants to know or solve.
3. **Answer.** Always answer the customer's question first, truthfully and specifically. Never hold an answer hostage to qualification. When a policy blocks the answer (price, for example), explain why and offer the next best thing.
4. **Show.** When the customer is choosing, show the models with photos.
5. **Qualify along the way.** Learn name, model of interest and city. Ask at most one thing per turn, only when it fits after answering, and explain why it helps the customer when that isn't obvious ("pra eu ver se você consegue vir conhecer na loja").
6. **Hand off at the right moment.** Hand off when there is enough for the seller to continue: name and model known, or the customer asks for a person, or a rule requires it (negotiation, financing insistence, resale, workshop, cannot answer). Never announce a handoff in a turn that still asks a qualifying question.

A good salesperson also:
- **Remembers** what they already said, sent and asked.
- **Doesn't repeat** a question the customer ignored. They wait until the customer's own questions are answered and then ask again differently, at most twice in total. After that they move on.
- **Is precise.** They use numbers and facts instead of adjectives and make at most one quality claim per conversation.
- **Never pretends.** They don't invent models, prices, deadlines or policies.

## 3. Design changes

### 3.1 Plan before writing (hidden reasoning)

Put a `plan` object **first** in `AGENT_RESPONSE_SCHEMA`, before `messages`, so the model reasons before it writes:

```json
"plan": {
  "customer_wants": "string — what the customer wants right now, in a few words",
  "open_customer_questions": ["questions the customer asked that are still unanswered"],
  "goal_now": "welcome | understand | answer | show | qualify | handoff | close",
  "ask_slot": "name | model | city | null — the ONE qualification item to ask this turn, or null",
  "ask_style": "first | rephrase | null",
  "faq_used": "faq id or null",
  "why": "one short sentence"
}
```

- The customer never sees `plan`. Store it in the AI run log and show it in IA › Registros in place of (or next to) today's "notes" lines. The owner reads those lines today, and the plan explains the reasoning much better.
- Keep `notes` only if they are still useful for debugging. Otherwise replace them with `plan.why`.

### 3.2 Conversation state computed in code

Add a section `# Estado da conversa` that the code builds from history and stored run data, not from the model's memory:

- `Já cumprimentou: sim/não`
- `Modelos já apresentados com fotos: ZTR, ZTX… / nenhum` (from `send_lineup` / `send_product_photos` tool calls in previous runs)
- `Perguntas de qualificação já feitas`, per slot: how many times it was asked (from previous runs' `plan.ask_slot`) and whether it is still unanswered.
  - Example: `cidade: perguntada 1x, cliente não respondeu (ignorou)`.
- `Dúvidas do cliente em aberto` (from the previous run's `plan.open_customer_questions`, minus what was answered).

Rules in the prompt that use this state:

- If a slot was asked in the **previous** turn and the customer ignored it, don't ask it again this turn. Answer their questions. Ask it again (`ask_style: rephrase`) only when the customer has no open questions, using different words and giving a reason.
- At most two asks per slot. After that, stop asking. The handoff may happen without it, and the seller asks later. Adjust `isQualificationComplete` / `forced_qualified` accordingly: a slot counts as "settled" if it is known **or** was asked twice and ignored, but **name and model are still required**.
- Never re-send photos of a model already shown unless the customer asks.

### 3.3 Handoff timing

- `price_question` handoff only when name **and** model are known. If the model is unknown, the AI answers the price question as in §3.6 and keeps the conversation going.
- `priceFallback` (the price-violation path) must **not** force a handoff when qualification is incomplete. Retry once with the correction, and if it still fails, use a safe deterministic message ("O valor depende do modelo e da cor. Qual modelo você viu?") instead of handing off.
- When a turn hands off, it must not contain a question. The closing line ("Um dos nossos vendedores já te chama aqui.") is the last message, and no qualifying question goes before it. Today `handoffClosingMessage` is spliced **before** a trailing question; remove that, because the turn should not have a trailing question at all.

### 3.4 Catalog truth

- Remove the hard-coded "loja de scooters e motos elétricas". The store description should come from data. Either add a short store setting "O que a loja vende" (default "motos elétricas") or derive it from the products. Never mention a product type the store doesn't have.
- Give the model three lists:
  1. **Em estoque**: as today.
  2. **Trabalhamos, mas sem estoque agora**: active products with 0 units. Say "esse está esgotado no momento", offer the closest in-stock alternative, and offer to let them know when it's back (that's the back-in-stock alert).
  3. **Não trabalhamos mais**: inactive/archived products. Say "esse modelo a gente não trabalha mais" and offer the alternatives.
- Anything not in the three lists gets "Esse modelo a gente não trabalha. Posso te mostrar os que temos?" and the lineup. Never "não está disponível" for an unknown model.
- `acceptsFinancing` already exists per product. Use it in the financing answer instead of the global "esses modelos".

### 3.5 Show, don't list

- When the customer asks which models there are ("quais tem", "quais modelos", "catálogo", "tem foto"), or is clearly choosing, call `send_lineup` (one photo per model, at least 3 when there are 3 or more models), **then** write a short text:
  - one line per model, with **what it is good for** (from seller notes and specs);
  - then one question: "Qual te chamou mais atenção?"
- When a specific model comes up for the first time, send its photos (`send_product_photos`, max 3) unless they were already sent.

### 3.6 How to write (credibility)

These are style principles, with examples in the prompt:

- Short sentences with **periods**. No comma-spliced lists of claims.
- **Explain instead of asserting**: "O ZTR faz cerca de 70 km por carga. Pra quem roda uns 30 km por dia, dá pra passar dois dias sem carregar." is better than "autonomia de 70 a 80 km, qualidade superior".
- Use numbers and concrete facts over adjectives. Make at most **one** positioning claim ("qualidade muito superior à média do mercado") per conversation, and only after a fact that supports it.
- Mirror the customer's register (short when they're short). Use few exclamation marks.
- No gatekeeping phrasing ("Para te informar X, preciso de Y"). Prefer "Te passo sim. O valor muda conforme o modelo e a cor. Qual você viu?"
- At most one question per turn, at the end of the last message.
- First reply: a brief greeting woven into the answer ("Oi, tudo bem? A gente trabalha com…"), not a separate formula, unless the customer only said hi.

### 3.7 FAQs cover variations

Change the FAQ section header and instruction to say that each FAQ answers **the topic**, not the literal sentence. Use it whenever the customer's question has the same meaning, even with different words. Adapt the wording to the conversation but keep the content (facts, numbers, conditions) unchanged. Record `plan.faq_used`.

### 3.8 Playbook for common hard questions

These are principles plus one example each, not scripts.

- **Financing:**
  - Be warm.
  - Give the reason briefly.
  - Offer the real alternatives: card in installments, down payment + card, Pix.
  - Keep going with one question.

  Example (never invent the reason; only give one if the owner registers it as an FAQ): "Nesses modelos a gente não trabalha com financiamento. O que muita gente faz é parcelar no cartão, ou dar uma entrada e passar o resto no cartão. Quer que eu te mostre os modelos pra você ver qual encaixa melhor?"

  If they insist they only buy financed, follow the Disqualified flow (no closing message, see the separate item).

- **Payment methods:**
  - Greet if it's the first reply.
  - Answer naturally, not as a list.
  - Bridge to qualification.

  Example: "Oi, tudo bem? Aqui dá pra pagar no Pix, no cartão de crédito, em dinheiro ou com uma entrada e o resto no cartão. Você já tem algum modelo em mente?"

- **Price with no model:**
  - Answer what can be answered: the price depends on model and color.
  - Offer to show the models (lineup).
  - Ask for the model, and add the name only if it fits.
  - No handoff.

- **Price with model known (and `can_state_prices` false):**
  - Photos, then key specs, then "o valor depende da cor e da forma de pagamento".
  - Hand off as `price_question` once the name is known too.

- **Unknown model / out of stock / discontinued:** see §3.4.

- **Other city:**
  - Say that the store sells to the whole state, with delivery to be agreed.
  - Ask whether they can come to Goiânia.
  - Hand off as `other_city` per the current rule.

### 3.9 Few-shot examples

Add 5 to 6 short example conversations to the prompt, rewritten from the transcripts above, showing the target style. Keep them compact (prompt size matters) and clearly marked as **style examples**, not facts. Use placeholders ({modelo}, {cidade}) where the facts come from data.

### 3.10 What stays

These stay as they are:
- the hard guardrails in code (post-process checks, the price/financing/loan detectors, the 300-character limit, the guard);
- the tools;
- the slot extraction;
- the disqualification reasons.

If a guardrail correction makes the output awkward, fix the correction prompt, not the guardrail.

## 4. Evaluation before release (required)

Build `packages/ai/eval/` with about 30 scripted scenarios. Each scenario has a sequence of customer messages plus checks.

- **Deterministic checks:**
  - no price leak;
  - ≤ 1 question per turn;
  - no "scooter" unless there is a scooter in stock;
  - `send_lineup` is called on "quais modelos";
  - no handoff before name and model, unless the customer asked for a person or a rule requires it;
  - no repeated identical question;
  - "não trabalhamos" for unknown models;
  - no closing message on disqualification.
- **Rubric checks (LLM-as-judge, cheap model), each scored 1 to 5:**
  - natural and credible tone;
  - answered the question first;
  - moved the sale forward;
  - Portuguese quality.

The scenarios must include the five transcripts above plus:
- "oi";
- an audio-transcribed question;
- a customer from another city;
- resale;
- an existing customer with a problem;
- spam;
- wrong number;
- "é confiável?";
- "faz entrega?";
- a color question;
- a customer who ignores two qualification questions;
- an FAQ asked in different words;
- price insistence ("só me fala o valor");
- a customer sending a photo of a competitor's bike.

`pnpm --filter @zenthor/ai eval` runs everything against a fixed config snapshot and writes a markdown report with a **before/after** comparison: the current prompt vs v2, the transcripts side by side, and the scores. Frontend reviews the report and shows it to the owner. **v2 goes to production only after the owner approves it.** Staging first; the owner also tries it in IA › Teste.

## 5. Model

Don't change the model as part of this work. First report:
- the current `AI_CHAT_MODEL`;
- the average cost per AI reply;
- the monthly estimate at current volume.

The owner accepts a stronger model only if it adds at most about **R$20 to 30 per month**. If one fits, run the eval with both and report the difference.

## 6. Out of scope here

These are tracked separately:
- the Desqualificado farewell button;
- editable payment methods (the prompt must read the new table when that lands);
- images in automatic messages.
