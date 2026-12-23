# Left out on purpose

Each of these was considered. The reason is next to it.

## AI

**Letting AI calculate or decide.** A wrong claim sent to a supplier costs trust, and "the model said so" is no defence. See [AI proposes, code decides](architecture.md#ai-proposes-code-decides).

**Embeddings and vector search.** They help when the text is too long to read at once. A warehouse contract is a few pages about prices, so the model gets all of it. Search could only miss a clause.

**Learning from users.** Parity remembers answers: which reading of a clause you chose, what a label means, which columns to use. Nothing is trained on them, and nothing is shared between accounts.

**A confidence score.** A model's own "92% sure" isn't based on anything measured. A rule here passes the checks or goes to a person.

## Email

**Sending email.** Parity writes and you send. The message comes from an address the warehouse knows, you see every word before it goes, and Parity never needs access to your inbox.

**Reading your inbox.** You paste the reply. Reading it automatically needs a mail provider, webhooks and a way to match threads, which is a lot of work and access to save one paste.

## Files

**Scanned contracts.** A scan has no text to check a quote against, and that check is what makes the rest safe. Parity detects a scan and asks for the original PDF.

**Bills as PDF.** Bills are Excel or CSV files. Warehouses with thousands of lines can export them, and a misread number in a bill would become a false claim.

**Skipping bad rows.** If a row can't be read, the upload stops and names the row. Skipping it would make the total wrong without anyone noticing.

## Product

**Teams, roles and payment plans.** It is a portfolio project, and they would show nothing about the problem.

**Converting currencies, and tax.** Parity reads contracts in dollars, pounds or euros, and each keeps its own currency. Nothing is converted, and totals in two currencies are never added together. Tax is left out.

**A dark theme.** The design is built from light passing through glass. A dark version would be a second design.

## Known gaps

These are not decisions. They are things that would need work before real use.

- Dates such as 03/04/2026 are read month first when the contract is in dollars, and day first otherwise. The file is not checked for hints that it is the other way round.
- Parcel weights in an order file are not read. When a price only covers parcels up to a weight, a higher charge is marked for review and never claimed.
- A label's meaning is saved per warehouse. If a warehouse has two contracts that name their charges differently, a saved label can point to a charge the second contract doesn't have.
- The five-day reminder is only in Redis. If Redis loses its data, the reminder doesn't fire, though you can still ask for a follow-up yourself.
- There is no rate limit on sign-in or on creating guests.
- The AI scores come from short, typed, made-up contracts. See [accuracy](accuracy.md).
