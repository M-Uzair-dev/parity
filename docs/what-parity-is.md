# What Parity is

Online stores often rent space and labour from a warehouse company, also called a 3PL. The warehouse stores the goods, packs the orders and sends a bill every month. The prices were agreed in a contract, usually a PDF that nobody has opened since it was signed.

A monthly bill can have thousands of lines. Checking one line means finding the right clause, looking up how many items the order had, and doing the sum. Few people do that for a $0.25 difference, so the difference gets paid.

Parity does the checking. You give it the contract and the bill, and it shows which lines cost more than agreed and why. It then writes the email that asks for the money back.

## One bill, start to finish

The sample files use a made-up warehouse called Northdock.

1. A price table on page 2 of the contract lists pallet storage at $15.00 per pallet per month. AI copies that row and the price into a form. Code checks that both really appear on that page.
2. The bill has a line for 42 pallets at $756.00.
3. Code works out 42 x $15.00 = $630.00 and records a finding: $126.00 too much, with the clause and the sum next to it.
4. You start a dispute. An agent writes the email, you edit it if you like, and you send it from your own inbox.
5. The warehouse replies. You paste the reply, and the agent works out what it means and writes the next email.
6. Next month's bill has a line with a credit for that invoice. Parity matches it to the dispute and closes it.

## What it finds

| Finding | Example |
|---|---|
| Wrong price | $18.00 a pallet when the contract says $15.00 |
| Wrong quantity | Three items billed for an order that had two |
| Duplicate | The same order charged twice for the same service |
| No contract basis | An "account review fee" the contract never mentions |
| Cannot be checked | The clause is unclear, or the order is missing from the order file |

Only the first three count as overcharges. The last two are shown as questions, because Parity can't prove them. Undercharges are shown too, but never subtracted quietly from the total.

## What it is not

Parity is a portfolio project. It has no customers, and every company, contract and bill in it is made up. The AI runs on a free tier whose provider may keep what it reads, so don't upload a real contract.
