import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { z } from "zod";

const name = () => process.env.CHAT_MODEL ?? "gemini-3.5-flash-lite";
export const chat = () =>
  new ChatGoogleGenerativeAI({
    model: name(),
    apiKey: process.env.GOOGLE_API_KEY,
    temperature: 0,
    maxRetries: 2,
  });
/** No answer after this long counts as a failed try, and the job starts again. */
export const PATIENCE = { timeout: 75_000 };

/** Gemini writes "may be empty" as nullable: true, and rejects the list of types that JSON Schema uses. */
export function geminiSchema(schema: z.ZodType): Record<string, unknown> {
  const tidy = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(tidy);
    if (typeof node !== "object" || !node) return node;
    return Object.fromEntries(
      Object.entries(node)
        .filter(
          ([k, v]) =>
            k !== "$schema" &&
            k !== "additionalProperties" &&
            !(typeof v === "number" && Math.abs(v) === Number.MAX_SAFE_INTEGER),
        )
        .map(([k, v]) => [k, tidy(v)]),
    );
  };
  return tidy(z.toJSONSchema(schema, { target: "openapi-3.0" })) as Record<
    string,
    unknown
  >;
}

/** Fills in a fixed form. With AI_CACHE set to a folder, the same question to the same model is only paid for once. */
export async function fillForm<S extends z.ZodType>(
  schema: S,
  title: string,
  system: string,
  input: string,
): Promise<z.infer<S>> {
  const cache = process.env.AI_CACHE,
    file =
      cache &&
      `${cache}/${createHash("sha256")
        .update(JSON.stringify([name(), title, system, input]))
        .digest("hex")}.json`;
  if (file && existsSync(file))
    return schema.parse(JSON.parse(readFileSync(file, "utf8")));
  const answer = await chat()
    .withStructuredOutput(geminiSchema(schema), { name: title })
    .invoke(
      [
        ["system", system],
        ["human", input],
      ],
      PATIENCE,
    );
  const checked = schema.parse(answer);
  if (file) {
    mkdirSync(cache!, { recursive: true });
    writeFileSync(file, JSON.stringify(checked));
  }
  return checked;
}
