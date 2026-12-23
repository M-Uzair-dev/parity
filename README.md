# Parity

Parity checks a warehouse company's bills against the contract. It finds what was overcharged, shows the clause behind every finding, and drafts the emails that ask for the money back.

**[Open Parity](https://parity-henna-pi.vercel.app)** and choose Continue as guest. The free server may need a minute to wake up.

This is a portfolio project. All companies, contracts and bills in it are made up.

## How it works

1. **Add a contract.** AI reads the PDF and fills in a fixed form for each price. Code checks that every quote and every number really appears in the contract. If a clause can be read in two ways, you choose what it means.
2. **Add a bill.** Upload the bill as an Excel or CSV file, with an order export if you have one. AI suggests what each label on the bill means, and you confirm it once.
3. **See the result.** Code recalculates every line. Each finding shows the bill line, the clause and the working.
4. **Dispute it.** An agent writes the email. You can edit it or ask for a change, then send it from your own inbox and paste the reply. The agent reads the reply and prepares the next answer.
5. **Get the credit.** When a later bill shows the credit, the dispute closes itself.

AI never calculates, never decides what an unclear clause means and never saves anything itself. It proposes, and code checks. Charges the contract does not mention are raised as questions and never counted as overcharges.

## Start it

You need Node 24, pnpm and Docker.

```bash
pnpm install
cp .env.example .env   # then fill in GOOGLE_API_KEY and JWT_SECRET
pnpm run setup         # starts PostgreSQL and Redis, and creates the tables
pnpm dev               # website on http://localhost:3100, API on port 3200
```

Choose **Continue as guest** and use the sample files to try everything without an account.

For the faster production version, run `pnpm build` and then `pnpm start`.

> The Gemini free tier may keep what it reads. Upload made-up documents only.

## Where things are

| Folder | What is in it |
|---|---|
| `apps/web` | Next.js website: landing page, sign-in and app screens |
| `apps/api` | NestJS API, background jobs, contract reader and dispute agent |
| `apps/api/src/pricing` | The calculator. Plain TypeScript, no AI. `apps/web/src/pricing` is an exact copy, so each app deploys on its own |

It is built with Next.js, NestJS, PostgreSQL, Prisma, Redis, BullMQ, LangChain, LangGraph and Gemini.

## Put it online

The website and the API are deployed separately. Create them in this order.

1. **Database:** create a free PostgreSQL database on [Neon](https://neon.tech) and copy its connection string.
2. **API and Redis on Render:** choose New, then Blueprint, and pick this repository. `render.yaml` sets up both. Fill in `DATABASE_URL` and `GOOGLE_API_KEY` when asked. The tables are created at the first start.
3. **Website on Vercel:** import the same repository, set Root Directory to `apps/web`, and add `API_URL` with the address of the API, such as `https://parity-api.onrender.com`.

The API holds the background worker, which has to keep running, so it needs a normal server and not Vercel functions. On Render's free plan it sleeps after 15 quiet minutes, and the next visit takes about a minute to wake it. The website opens at once anyway, and says that the server is waking up.

After changing the calculator, copy `apps/api/src/pricing` over `apps/web/src/pricing`. A test fails when the two differ.

## Read more

- [What Parity is](docs/what-parity-is.md): the problem, and one bill from start to finish
- [Architecture and decisions](docs/architecture.md): how it works and why it was built this way
- [Left out on purpose](docs/left-out.md): what it doesn't do, and the known gaps
- [Design language](docs/design-language.md): glass, colour, type, motion and words
- [Accuracy](docs/accuracy.md): how well the AI reads contracts and replies

## Tests

| Command | What it checks |
|---|---|
| `pnpm test` | Calculator, file reading and the checks on AI answers |
| `pnpm e2e --project=chromium` | The website in Chrome. The `journey` tests use the real AI, so the API must be running |
| `pnpm --filter api eval contracts` | How accurately the AI reads contracts. `unseen` and `replies` work too |

Current accuracy, with its limits, is in [docs/accuracy.md](docs/accuracy.md).
