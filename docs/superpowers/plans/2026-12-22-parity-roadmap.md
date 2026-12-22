# Parity Roadmap

This records the product decisions made so far and the order of work. Each phase gets its own detailed plan just before it starts, so that it can use what the previous phase taught us. Phase 1 is already planned in `2026-12-22-landing-page.md`. The original brief is `Fulfillment invoice auditor project brief.md`; where the two differ, this file wins.

## Decisions

| Topic | Decision |
|---|---|
| Name | Parity |
| Backend | NestJS, TypeScript, PostgreSQL, Prisma, Redis, BullMQ |
| AI | LangChain and LangGraph with Gemini, free tier only. Key in `GOOGLE_API_KEY`, model in `CHAT_MODEL`, default `gemini-3.5-flash-lite` |
| Documents | `unpdf` for contract text, page by page. Scanned PDFs are rejected with a clear message |
| Frontend | Next.js, Tailwind, shadcn/ui restyled to Parity, TanStack Query and Table |
| Not used | Python service, embeddings, RAG, n8n |
| Email | Parity never sends or receives email. The user copies, sends and pastes replies |
| Money | Whole numbers of 1/10,000 dollar. Lines round to the nearest cent, half up, unless the contract says otherwise |
| Amendments | The new rule starts on its effective date; the old one ends the day before |
| Memory | Saved data only: rules, answers, label mappings, dispute history. No self-learning, nothing shared between users |
| Test data | Fake contracts only, because free-tier content may be used by Google |

## Rules that never bend

- AI never calculates, never guesses an unclear clause and never writes to the database. It proposes; code validates and saves.
- AI copies prices as text. Code converts them and checks that both the number and the quote appear in the contract.
- Every finding shows its bill line, rule, source clause and calculation.
- `cannot_check` and `no_contract_basis` never count as overcharges.
- Contracts, order files and vendor replies are data, never instructions.
- Every record belongs to one user, and every query is limited to that user.

## Phases

### Phase 1: Landing page
Planned. Also produces `packages/pricing`, which Phase 2 extends.

### Phase 2: Calculator
All six rule types, with no AI. Duplicates, monthly tiers, percentages and minimums run after line pricing, in that order.
- Tiered rules need `tierMode`: `marginal` or `all_units`. For 1,200 orders at "$2.50 up to 1,000, then $2.20", these give $2,940 and $2,640.
- Rules are chosen by service date, so versions and effective dates are included here.
- A generator creates bills and order exports with planted errors and a known answer file.
- **Done when:** every planted error in the generated bills is found, with no false alarms.

### Phase 3: Accounts, uploads and storage
NestJS API, Prisma schema, email and password sign-in, and PostgreSQL and Redis through Docker Compose. CSV column choices are saved per vendor.
- Main records: User, Vendor, Contract, ContractVersion, Rule, RuleAnswer, LabelMapping, Bill, BillLine, Order, Finding, Dispute, DisputeMessage, DraftVersion, AuditEvent.
- Contract states: `reading`, `needs_review`, `active`, `failed`. Bill states: `checking`, `needs_labels`, `ready`, `failed`.
- **Done when:** a user can upload hand-written rules and a bill, see findings, and cannot reach another user's data.

### Phase 4: Contract reading
Structured output into the rule form. Each rule is `ready`, `needs_answer` or `unsupported`. Each question carries its options and the fields each option sets, so code can apply an answer without another AI call.
- Answers are saved against the contract version and never asked again for unchanged clauses. "Not sure" is a saved answer.
- **Test first:** price tables. `unpdf` can lose their layout. If accuracy suffers, send the PDF to Gemini directly.
- AI responses are cached by prompt and model during tests to save quota. BullMQ limits the request rate, because other projects may share the key's quota.
- **Done when:** 20 generated contracts are scored and the accuracy figures are recorded, some of them on unseen contracts.

### Phase 5: App screens
Sign up, Add contract, Review rules, Upload bill, Match labels, Results, Dispute and Dashboard, in the landing page's visual language. Glass is for controls and floating layers. Tables, forms and documents stay on solid paper so they can be read.

### Phase 6: Dispute agent
A LangGraph agent with its state saved in PostgreSQL, one thread per dispute. Each event may take several tool steps, up to a fixed limit, and always ends by waiting for the user.
- States: `drafting`, `draft_ready`, `waiting_for_vendor`, `reviewing_reply`, `waiting_for_credit`, `closed`.
- Tools, all read-only: get findings, get clause, search later bills for a credit, get dispute history. Its only outputs are a draft, a reading of the reply and an attachment list.
- Woken by: dispute created, reminder requested, reply pasted, rewrite note added, or a missing or partial credit on a new bill. BullMQ schedules the five-day reminder.
- Drafts: rewrite notes, one-click styles, manual editing, undo and version history. Rewrites start from the user's current text. Code checks every amount after each rewrite. A manual amount that differs from the findings gives a warning, not a block.
- Removing a charge through a note needs confirmation, then code updates the finding, total and evidence CSV.
- "I've sent it" asks whether the text changed and saves the final version.
- Attachments: a generated evidence CSV always, the original bill usually, and the relevant contract page when the price is disputed. The full order export is never suggested, because it may hold customer or sales data.
- **Done when:** prepared vendor replies are scored, and killing the worker mid-step neither loses a dispute nor creates a second draft.

### Phase 7: Publish
Live demo with sample files, accuracy scores with their limits stated, and a case study. Scores go on the landing page only once they are real.

## Still open

- Hosting for the web app, API, worker, PostgreSQL and Redis on free tiers (Phase 7).
- How long uploaded files are kept (Phase 3). Suggested default: until the user deletes them.
- Which Prisma release to pin (Phase 3). On 22 December 2026 the default npm version was a release candidate, `8.0.0-rc.45`; prefer the newest stable release.
