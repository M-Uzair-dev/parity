import { describe, expect, test } from "vitest";
import {
  BadFile,
  csvText,
  parseBill,
  parseDate,
  parseOrders,
} from "../src/bills/csv";
import { parseMoney } from "../src/pricing";

const money = (text: string) => parseMoney(text)!;

describe("bill files", () => {
  test("only the separator of the first row splits the columns", () => {
    expect(
      parseBill(Buffer.from("Item,Qty,Total\nPick; pack,1,2.95"), {
        label: "Item",
        quantity: "Qty",
        total: "Total",
      })[0],
    ).toMatchObject({ label: "Pick; pack", total: money("2.95") });
  });

  const columns = {
    label: "Item",
    quantity: "Qty",
    total: "Total",
    date: "Date",
  };
  const bill = (...rows: string[]) =>
    Buffer.from(["Item,Qty,Total,Date", ...rows].join("\n"));

  test("credits, thousands and total rows are understood", () =>
    expect(
      parseBill(
        bill(
          'Storage,42,"$1,756.00",3/31/2026',
          "Credit note,,-20.00,",
          "Total,,1736.00,",
        ),
        columns,
      ),
    ).toMatchObject([
      { quantity: 42, total: money("1756"), serviceDate: "2026-03-31" },
      { total: -money("20") },
    ]));

  test("a bad row is named, never skipped", () =>
    expect(() => parseBill(bill("Storage,42,abc,"), columns)).toThrow(
      new BadFile('Row 2: "abc" is not an amount'),
    ));

  test("dates are read month first, and impossible ones refused", () =>
    expect(
      ["03/04/2026", "25/04/2026", "2026-02-30", "soon"].map((d) =>
        parseDate(d),
      ),
    ).toEqual(["2026-03-04", "2026-04-25", null, null]));

  test("orders with one row per product are added up", () =>
    expect(
      parseOrders(Buffer.from("Order,Qty\nA,2\nA,1\nB,1"), {
        orderId: "Order",
        items: "Qty",
      }),
    ).toEqual(
      new Map([
        ["A", 3],
        ["B", 1],
      ]),
    ));

  test("text that looks like a formula cannot run in Excel", () =>
    expect(csvText([['=HYPERLINK("x")', "-5 note", "ok", -5]])).toContain(
      '"\'=HYPERLINK(""x"")",-5 note,ok,-5',
    ));
});
