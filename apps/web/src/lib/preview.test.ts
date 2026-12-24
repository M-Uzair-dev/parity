import { expect, test } from "vitest";
import { BILL_COLUMNS } from "@/pricing";
import { readTable } from "./preview";

const table = (...parts: BlobPart[]) =>
  readTable(new File(parts, "bill.csv"), BILL_COLUMNS);
const read = async (text: string) => (await table(text)).preview;

test("columns keep the order of the file and show its first three rows", async () => {
  expect(
    await read(
      "Service,Order Number,Total\nPICK,A-1,2.95\n\nSTORAGE,,520.00\nFUEL,,11.27\nLABELS,,125.25\n",
    ),
  ).toEqual([
    { name: "Service", usable: true, cells: ["PICK", "STORAGE", "FUEL"] },
    { name: "Order Number", usable: true, cells: ["A-1", "", ""] },
    { name: "Total", usable: true, cells: ["2.95", "520.00", "11.27"] },
  ]);
});
test("quoted commas, line breaks and quotes stay inside their cell", async () => {
  expect(
    (
      await read('\uFEFFItem;Total\r\n"Pick; ""express""\nnext day";"1,50"\r\n')
    ).map((c) => [c.name, c.cells]),
  ).toEqual([
    ["Item", ['Pick; "express"\nnext day']],
    ["Total", ["1,50"]],
  ]);
});
test("columns without a name, or an earlier copy of a repeated one, are shown but cannot be chosen", async () => {
  expect(
    (await read("Qty,,Qty\n1,x,2\n")).map((c) => [c.name, c.usable]),
  ).toEqual([
    ["Qty", false],
    ["", false],
    ["Qty", true],
  ]);
});
test("a title above the table is skipped, and an ordinary file is sent as it is", async () => {
  const { file, original, preview } = await table(
    'ACME LTD INVOICE,,\nCurrency,GBP,\n\nCharge Description,Qty,Line Total (£)\n"Pick, first",1,2.40\n',
  );
  expect(preview.map((c) => c.name)).toEqual([
    "Charge Description",
    "Qty",
    "Line Total (£)",
  ]);
  expect(original?.name).toBe("bill.csv");
  expect(await file.text()).toBe(
    '"Charge Description","Qty","Line Total (£)"\n"Pick, first","1","2.40"',
  );
  expect((await table("Item,Qty,Total\nA,1,2\n")).original).toBeUndefined();
});
test("a pound sign saved by Excel on Windows is kept", async () => {
  const { file } = await table(
    "Item,Qty,Total\nPick,1,",
    new Uint8Array([0xa3]),
    "2.40\n",
  );
  expect(await file.text()).toContain("£2.40");
});
