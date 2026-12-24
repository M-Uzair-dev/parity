/** The sample files are ordinary uploads, so the sample goes through exactly the same steps as a real document. */
export async function sampleFile(name: string): Promise<File> {
  const res = await fetch(`/samples/${name}`);
  if (!res.ok) throw new Error("The sample file could not be loaded");
  return new File([await res.blob()], name, {
    type: name.endsWith(".pdf") ? "application/pdf" : "text/csv",
  });
}
export const SAMPLE = {
  vendor: "Northdock Fulfilment",
  contract: "northdock-contract.pdf",
  change: "northdock-price-change.pdf",
  bills: [
    {
      number: "20931",
      date: "2026-03-31",
      bill: "northdock-invoice-20931.csv",
      orders: "orders-2026-03.csv",
    },
    {
      number: "21044",
      date: "2026-04-30",
      bill: "northdock-invoice-21044.csv",
      orders: "orders-2026-04.csv",
    },
  ],
};
