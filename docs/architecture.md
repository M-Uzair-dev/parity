# Architecture and decisions

## The parts

```mermaid
flowchart LR
  Browser --> Web["Website<br/>Next.js"]
  Web -- "/api/*" --> API["API<br/>NestJS"]
  API --> PG[(PostgreSQL)]
  API -- adds jobs --> Redis[(Redis)]
  Redis --> Worker["Worker<br/>same process as the API"]
  Worker --> PG
  Worker --> Gemini
```

The browser only talks to the website, which passes `/api` on to the API. Slow work goes into a queue: reading a contract, suggesting what bill labels mean, writing an email. The screen asks for the status every 1.2 seconds until the job is done.

There are four kinds of job.

| Job | Started by | What it does |
|---|---|---|
| `read` | Uploading a contract or an amendment | Reads the PDF into price rules |
| `match` | A bill with labels not seen before | Suggests which charge each label means |
| `dispute` | A new dispute, a rewrite note, a reply, a missing credit | Runs the agent for one event |
| `remind` | Marking an email as sent | Wakes the agent after five days without a reply |

## AI proposes, code decides

This rule shaped most of the project. Language models read messy text well and are unreliable at arithmetic. So the model reads, and everything that has a right answer is code.

When the model reads a contract, it fills in a fixed form. Prices come back as text, copied from the page. Then code checks three things:

- the quote exists in the contract, word for word
- every number in the rule appears in that quote
- the rule fits one of six price types: flat, per unit, first item plus additional, tiered, percentage, minimum

If a check fails, the rule is marked "Check it by hand" and is never used for pricing.

Some clauses can be read in two ways. "$1.10 up to 100 labels, then $0.95" doesn't say whether all labels get the lower price or only those after the first hundred. The model returns both readings as complete rules, and you pick one. The choice is saved, so applying it needs no second AI call.

## Money is a whole number

Amounts are stored as whole numbers of 1/10,000 dollar, pound or euro, so $3.30 is `33000`. Floating point turns 0.1 + 0.2 into 0.30000000000000004, and a tool that argues over $0.25 can't have that. Four decimals are enough for unit prices such as $0.125. Each line is rounded to the cent, half up.

The calculator is plain TypeScript with no database and no AI. It works in a fixed order: single lines, then monthly tiers, then percentages, then minimums, because each step needs the results of the one before. If one input is unknown, whatever depends on it is reported as "cannot be checked".

Both apps need the calculator, because the landing page demo really calculates. Each app has its own copy in `src/pricing` so they can be deployed separately, and a test fails if the copies differ. The usual answer is a shared package, and that worked too. Two folders that deploy on their own were worth 300 duplicated lines here.

## The dispute agent

The agent is a LangGraph graph with one thread per dispute. Each event wakes it once. It looks things up, hands in a result and goes back to sleep.

Its tools can only read: the findings, a clause, the history, credits on later bills. It has no way to change a record. To finish, it must call a hand-in tool, and code judges what it handed in. A draft is refused if it has

- an amount that isn't in the findings, the contract or the conversation
- a line or page number that doesn't belong to this dispute
- a leftover placeholder such as `[Your name]`
- a missing total, for a first email

The agent is told why and tries again. After eight steps without an accepted answer, or when the AI is down, a plain email written by code is used.

Contracts, bill labels and vendor replies are handed to the model as data. One of the replies in the accuracy test tries to give the agent instructions.

If you ask the agent to drop a charge from the claim, it can only suggest that. You confirm, code changes the claim, and the agent updates the wording.

## Surviving a crash

Every job may run twice, and the second run must do no harm.

- An event is saved in PostgreSQL before it goes into the queue. At startup, the API queues anything that was saved but not finished.
- Each event has its own id. Whoever clears that id first saves the result, so a repeated job can't write a second draft.
- The agent's progress is saved after each step, also in PostgreSQL, so a run that was cut off carries on from its last finished step.

Redis can therefore lose its data and the work is still found again. The one exception is listed in [what was left out](left-out.md).

## The database

| Table | Why it exists |
|---|---|
| `User` | An account, or a guest |
| `Vendor` | One warehouse, with the bill columns you chose last time |
| `Contract`, `ContractFile` | The agreement and its PDFs. An amendment is a second file |
| `Rule` | One price, with its quote, page and dates |
| `LabelMapping` | What a warehouse's own wording means, such as `STOR-PLT`. Asked once |
| `Bill`, `BillLine`, `Order` | The uploaded bill and the item count of each order |
| `Finding` | One problem on one line, with the sum behind it |
| `Dispute`, `Draft`, `Message` | The conversation and every version of each email |
| `Event` | The activity log |

An amendment never overwrites a price. Rules have start dates, and each line uses the rule that was in force on its service date.

Uploaded files are stored in PostgreSQL. They are at most 10 MB, and a contract and its rules are then saved and deleted together. Object storage would be the choice for more or larger files.

## Smaller choices

- **Polling.** Jobs take a few seconds to a minute. A request every 1.2 seconds is simpler than a socket and survives a restart.
- **The worker runs inside the API.** One process is enough at this size and fits a free host. The code is already separate, so it can move out later.
- **The sign-in cookie** is `httpOnly` and belongs to the website's own address. Passwords are hashed with scrypt.
- **Guests** get a real account without an email address, so they go through the same code as everyone else. Signing up keeps their work. Guests older than eight days are deleted when the API starts.
- **Queue errors** are written once and then counted. Past 100 errors in ten seconds the API stops itself. This came from a real incident: a missing package produced the same error so fast that the log filled 40 GB.
