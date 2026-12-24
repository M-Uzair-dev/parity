import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (app: string) => {
  const folder = new URL(`../../../${app}/src/pricing/`, import.meta.url);
  return Object.fromEntries(
    readdirSync(folder).map((f) => [
      f,
      readFileSync(new URL(f, folder), "utf8").replaceAll("\r\n", "\n"),
    ]),
  );
};

test("the website and the API calculate with the same code", () => {
  expect(read("web")).toEqual(read("api"));
});
