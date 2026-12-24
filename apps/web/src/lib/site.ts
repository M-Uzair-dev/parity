const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

/** The public address of the website. Vercel fills in its own, so shared links never point at a developer's computer. */
export const SITE =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (host ? `https://${host}` : "http://localhost:3100");
export const TITLE = "Parity: your bills, checked against what you agreed";
export const DESCRIPTION =
  "Parity compares every line of your warehouse bill with your contract, shows the clause behind each overcharge and writes the dispute email.";
