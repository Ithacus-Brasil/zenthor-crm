# T11.3b performance runbook

## Dataset and method

The deterministic performance seed creates 500 contacts, one sales conversation per contact, and 100 deterministic messages per conversation. The seeded relations were analyzed before measurement.

| Dataset state | Contacts | Conversations | Messages |
| --- | ---: | ---: | ---: |
| Before seed | 109 | 6 | 4 |
| After seed | 609 | 506 | 50,504 |
| After cleanup | 109 | 6 | 4 |

The 50,500 messages in the performance conversations are 50,000 deterministic seed rows plus 500 system notices. Each seeded conversation receives one notice when its first outbound, user-sent, non-imported message invokes `messages_record_conversation_takeover`; the seed omits the `imported` column, so it remains false despite setting the message-import GUC. The cleanup removes every message in the performance conversations, then the performance contacts, restoring the verified local baseline of 109 contacts, 6 conversations, and 4 messages.

For each database query, run `EXPLAIN (ANALYZE, BUFFERS)` three times as `authenticated`, once for an admin and once for a seller. Set `request.jwt.claims` to that user's `sub` and `role` inside each transaction. Report the median `Execution Time` and the plan's leading nodes. The default contacts page does not exclude anonymized contacts. Its data page and PostgREST exact count are measured separately; pipeline contact data pages and exact counts are also separate queries.

HTTP timings use the running `next dev` server on port 3003, an admin headless login, two warm-ups, then ten measured requests per route. Timings use `curl -s -o /dev/null -w '%{time_total}'`; the table reports milliseconds.

## Role-scoped database measurements

The first six rows are the conversation-list, thread, and search shapes. Contact and pipeline card data and exact counts are kept separate to match the app's PostgREST requests.

The first two timing columns were measured with the existing correlated `EXISTS` search branch; the trial columns were measured after temporarily replacing it with an `IN (SELECT ...)` branch. All queries used three authenticated-role `EXPLAIN (ANALYZE, BUFFERS)` runs per user. The search rewrite was removed because its `moto` RPC was substantially slower.

| Query | Admin before (ms) | Admin trial (ms) | Seller before (ms) | Seller trial (ms) | Leading plan nodes |
| --- | ---: | ---: | ---: | ---: | --- |
| Conversas first page — `list_conversation_page_ids` RPC | 161.910 | 163.973 | 98.031 | 112.554 | `Function Scan` |
| Conversas first page — embedded follow-up select | 14.502 | 11.518 | 18.997 | 13.889 | `Nested Loop` → embedded relation lookups |
| Thread — newest messages page | 38.320 | 31.163 | 35.684 | 67.349 | `Limit` → `Sort` → nested message/relation lookups |
| Thread — older messages page | 17.907 | 37.663 | 23.797 | 20.158 | `Limit` → `Sort` → nested message/relation lookups |
| Search `moto` — RPC | 1,296.984 | 21,450.399 | 478.135 | 19,954.761 | `Function Scan` |
| Search `moto` — embedded follow-up select | 14.822 | 10.840 | 13.142 | 22.947 | `Nested Loop` → embedded relation lookups |
| Contatos first page — data | 28.636 | 31.875 | 27.563 | 27.006 | `Limit` → `Sort` → `Nested Loop` → `Seq Scan contacts` → tag aggregate |
| Contatos first page — exact count | 22.730 | 13.732 | 17.517 | 18.511 | `Aggregate` → `Index Only Scan contacts` |
| Pipeline open cards — data | 9.881 | 9.718 | 21.664 | 11.453 | `Limit` → `Sort` → `Nested Loop` → `Bitmap Heap Scan contacts` |
| Pipeline open cards — exact count | 10.095 | 11.303 | 9.012 | 11.545 | `Aggregate` → `Bitmap Heap Scan contacts` → `Bitmap Index Scan` |
| Pipeline won cards — data | 1.417 | 1.219 | 2.200 | 1.161 | `Limit` → `Sort` → `Nested Loop` → `Bitmap Heap Scan contacts` |
| Pipeline won cards — exact count | 1.576 | 1.169 | 1.183 | 1.191 | `Aggregate` → `Bitmap Heap Scan contacts` → `Bitmap Index Scan` |
| Pipeline lost cards — data | 4.121 | 1.653 | 1.784 | 2.095 | `Limit` → `Sort` → `Nested Loop` → `Bitmap Heap Scan contacts` |
| Pipeline lost cards — exact count | 3.775 | 1.554 | 1.635 | 1.532 | `Aggregate` → `Bitmap Heap Scan contacts` → `Bitmap Index Scan` |

The search rewrite's raw RPC runs were 1,296.984 / 836.054 / 1,393.762 ms (admin) before, versus 22,276.504 / 19,917.716 / 21,450.399 ms in the trial; seller runs were 476.506 / 478.135 / 481.564 ms before and 18,082.202 / 23,411.619 / 19,954.761 ms in the trial. It was not retained; the local function was restored and the migration file removed.

Supporting pipeline lookups, freshly remeasured with the final function definition:

| Query | Admin median (ms) | Seller median (ms) | Leading plan nodes |
| --- | ---: | ---: | --- |
| Pipeline conversations for card contacts | 58.403 | 20.443 | `Sort` → `Bitmap Heap Scan conversations` → `Bitmap Index Scan conversations_contact_id_idx` |
| Pipeline assigned-profile lookup | 0.509 | 0.500 | `Seq Scan profiles` |
| Pipeline sales for won contacts | 2.990 | 1.938 | `Sort` → `Seq Scan sales` |

## Conversation ordering index experiment

The baseline list RPC exceeded the 100 ms database target for admin. Its SQL orders by `last_message_at DESC NULLS LAST, id`; the existing `(inbox, last_message_at DESC)` index did not match the null ordering and tie-breaker. A local candidate index on `(inbox, last_message_at DESC NULLS LAST, id)` was applied and measured, then removed. No migration was retained.

| Query | Admin before (ms) | Admin with candidate (ms) | Seller before (ms) | Seller with candidate (ms) |
| --- | ---: | ---: | ---: | ---: |
| Conversas first page — RPC IDs | 130.640 | 152.511 | 71.113 | 92.240 |
| Conversas first page — embedded follow-up | 11.342 | 12.664 | 11.190 | 14.305 |
| Thread — newest messages page | 36.020 | 32.530 | 35.005 | 42.431 |
| Thread — older messages page | 16.754 | 17.794 | 17.086 | 22.117 |
| Search `moto` — RPC | 753.619 | 994.167 | 455.971 | 480.386 |
| Search `moto` — embedded follow-up | 11.656 | 11.465 | 17.172 | 10.843 |

The candidate did not improve the authenticated RPC measurements. With authenticated role and JWT claims, the simple ordering diagnostic remained `Seq Scan conversations` → `Sort`, even with sequential scans disabled. The join variant used the existing `conversations_contact_id_idx` when sequential scans were disabled, but still needed a sort; it did not use the candidate ordering index. The security-invoker RPC runs under this RLS context. A superuser diagnostic did use the candidate index, but that is not the app's execution context. The index was dropped locally and no index migration was committed. Search remains dominated by the messages search path, which the ordering index does not address.

## HTTP timings

Both samples below used `next dev`, two warm-ups, and ten requests per route. The candidate index was present for the second sample; no material database improvement was established.

| Route | Before batching: median / p90 (ms) | After batching: median / p90 (ms) | Result |
| --- | ---: | ---: | --- |
| `/conversas` | 734.4 / 1,298.2 | 695.9 / 810.1 | 10 requests completed |
| `/conversas?c=e49c4a19-3054-4857-a757-2c403c4a5545` | 1,191.2 / 1,610.2 | 868.0 / 991.6 | 10 requests completed |
| `/contatos` | 1,878.8 / 2,952.7 | 1,128.8 / 1,412.9 | 10 requests completed |
| `/pipeline` | HTTP 500; no valid median or p90 | 1,294.8 / 1,645.7 | 10 requests completed with HTTP 200 |

The `/pipeline` failure was caused by oversized `.in(...)` filters derived from the unbounded card-contact list. Loaders now split dynamic ID lists into parallel groups of 100 and merge the results; the pipeline data test verifies three calls and 250 merged contacts. The route returns HTTP 200 on the seeded dataset. Because this is `next dev`, the 1,294.8 ms pipeline median is not a production-build measurement.

## Private trigram message-body search helper

The earlier invoker-side `IN (SELECT ...)` experiment did not avoid per-message RLS and remains rejected. The new search path uses a private `SECURITY DEFINER` helper for message-body queries with at least three trimmed characters; one- and two-character queries retain the correlated `EXISTS`. The outer `list_conversation_page_ids` function remains `SECURITY INVOKER`. `can_see_conversation` delegates to `can_see_contact`, the same visibility predicate used by the conversation select policy, and the outer query continues excluding anonymized contacts.

This comparison used a fresh isolated local stack because the regular local database was at 0 contacts, 0 conversations, and 0 messages rather than the historical 109 / 6 / 4 baseline shown above. One local admin and one local seller profile were created for the run. The unchanged performance seed produced 500 contacts, 500 conversations, and 50,500 messages; the cleanup restored the isolated stack to 0 / 0 / 0. The regular local stack was not modified. These timings are not directly comparable to the earlier 1,296.984 / 478.135 ms baseline because the starting data and role mix differed.

Each query was run three times as `authenticated`, with the respective admin or seller JWT claims set inside each transaction. The RPC's top-level plan was `Function Scan`. After the 12 RPC trials, `messages_body_trgm_idx` reported 12 index scans and 120,000 index tuples read, confirming index use by the helper.

| Query | Before median (ms) | After median (ms) | Improvement |
| --- | ---: | ---: | ---: |
| Search `moto` — admin RPC | 468.251 | 105.429 | 4.44× |
| Search `moto` — seller RPC | 453.355 | 102.105 | 4.44× |
| No match `qzxvnonmatch` — admin RPC | 9,489.955 | 83.724 | 113.35× |
| No match `qzxvnonmatch` — seller RPC | 9,416.445 | 102.808 | 91.59× |

The admin `moto` median is below the 300 ms target. The standalone literal plan for common `moto` selected a sequential scan because it matched 20,000 of 50,500 messages; the selective no-match diagnostic used a bitmap scan on `messages_body_trgm_idx`.

## Outcome

The conversation-list RPC measured 130.640 ms admin in the initial pass and 161.910 ms in the fresh pre-trial run; the function scan is the known slower database query, while `/conversas` remained below one second at a 695.9 ms median. The candidate conversation-ordering index did not improve the authenticated plan and was not retained. The earlier invoker-side search rewrite was also removed after its RPC medians rose from 1,296.984 to 21,450.399 ms admin and from 478.135 to 19,954.761 ms seller. The later private definer helper is a separate, retained search path and meets the admin target on the isolated benchmark above. The earlier performance seed cleanup restored the historical 109 / 6 / 4 baseline; the isolated helper run restored its own 0 / 0 / 0 baseline.
