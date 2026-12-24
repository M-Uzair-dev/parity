import { z } from "zod";

/** The forms the agent fills in to finish its work. The descriptions are instructions for the AI. */
const email = {
  subject: z.string().describe("Short and specific, with the invoice number"),
  body: z.string().describe("Plain text, no markdown"),
};

export const Draft = z.object({
  ...email,
  attachments: z
    .array(z.enum(["evidence", "bill", "contract"]))
    .describe(
      "evidence: a file with every disputed line. bill: the original bill. contract: only when a price is disputed",
    ),
});

export const LeaveOut = z.object({
  groups: z
    .array(z.number().int())
    .min(1)
    .describe("Numbers of the finding groups to leave out"),
});

export const Reading = z.object({
  outcome: z
    .enum(["accepted", "partly_accepted", "refused", "question"])
    .describe(
      "accepted: they will credit everything. partly_accepted: they will credit some of it. refused: no credit. question: they ask for something first",
    ),
  amount: z
    .string()
    .nullable()
    .describe(
      "The credit they agree to, copied exactly from their reply. Null when they name none",
    ),
  summary: z.string().describe("What they said, in one or two plain sentences"),
  answer: z
    .object(email)
    .nullable()
    .describe(
      "The next email to send. Null only when they accepted everything",
    ),
});
