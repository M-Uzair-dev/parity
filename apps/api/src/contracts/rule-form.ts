import { z } from "zod";

/** The fixed form the AI fills in. Prices stay as text: code turns them into money. */
const type = z.enum([
  "flat",
  "per_unit",
  "first_plus_additional",
  "tiered",
  "percentage",
  "minimum",
  "unsupported",
]);
const tiers = z.array(
  z.object({
    upTo: z
      .number()
      .int()
      .nullable()
      .describe("Last unit this price covers. Null for the final tier"),
    price: z.string(),
  }),
);
const tierMode = z
  .enum(["marginal", "all_units"])
  .describe(
    "marginal: each unit pays the price of its own band. all_units: the monthly total decides one price for every unit",
  );

const Priced = z.object({
  type,
  price: z
    .string()
    .nullable()
    .describe(
      'Copied exactly with its currency sign, such as "$2.50" or "£2.50". For first_plus_additional this is the first item. Null for tiered and percentage',
    ),
  additionalPrice: z
    .string()
    .nullable()
    .describe("Only for first_plus_additional: the price of each further item"),
  unit: z
    .string()
    .nullable()
    .describe(
      'Singular: item, order, return, pallet, carton, hour, label. Keep a word that narrows it, such as "returned item". For per_unit and tiered',
    ),
  tiers: tiers.nullable().describe("Only for tiered, lowest first"),
  tierMode: tierMode.nullable(),
  percent: z
    .string()
    .nullable()
    .describe('Only for percentage, such as "12.5"'),
  appliesTo: z
    .array(z.string())
    .nullable()
    .describe(
      "For percentage and minimum: the `charge` keys it is based on. Empty when it covers all other charges",
    ),
  effectiveFrom: z
    .string()
    .nullable()
    .describe("YYYY-MM-DD, only if the text gives a start date for this price"),
  effectiveTo: z
    .string()
    .nullable()
    .describe("YYYY-MM-DD, only if the text gives an end date for this price"),
});
export type PricedForm = z.infer<typeof Priced>;

export const RuleForm = Priced.extend({
  charge: z
    .string()
    .describe(
      "Short snake_case key for the service, such as pick_pack, storage_pallet, returns, receiving, account_management, fuel_surcharge, monthly_minimum",
    ),
  name: z
    .string()
    .describe('Plain name of the service, such as "Pick and pack"'),
  sourceQuote: z
    .string()
    .describe(
      "The clause or whole table row, copied word for word, including its prices",
    ),
  page: z.number().int(),
  problem: z
    .string()
    .nullable()
    .describe("Only for unsupported: one plain sentence on why no type fits"),
  question: z
    .object({
      text: z
        .string()
        .describe("One short plain question about the unclear point"),
      options: z.array(
        z.object({
          label: z.string(),
          rule: Priced.describe("The whole rule if this option is chosen"),
        }),
      ),
    })
    .nullable()
    .describe(
      "Only when the clause can fairly be read in more than one way that changes the price",
    ),
});
export const ContractForm = z.object({ rules: z.array(RuleForm) });
export type RuleFormValue = z.infer<typeof RuleForm>;
