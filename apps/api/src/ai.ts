import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { z } from "zod";

const modelName = () => process.env.CHAT_MODEL ?? "gemini-3.5-flash-lite";

export const chat = () =>
  new ChatGoogleGenerativeAI({
    model: modelName(),
    apiKey: process.env.GOOGLE_API_KEY,
    temperature: 0,
    maxRetries: 2,
  });

/** No answer after this long counts as a failed try, and the job starts again. */
export const PATIENCE = { timeout: 75_000 };

/** Asks the AI to fill in a fixed form, and checks that the answer has the right shape. */
export async function fillForm<S extends z.ZodType>(
  schema: S,
  title: string,
  system: string,
  input: string,
): Promise<z.infer<S>> {
  const cacheFile = cacheFileFor([modelName(), title, system, input]);
  if (cacheFile && existsSync(cacheFile)) {
    return schema.parse(JSON.parse(readFileSync(cacheFile, "utf8")));
  }

  const model = chat().withStructuredOutput(geminiSchema(schema), {
    name: title,
  });
  const messages: [string, string][] = [
    ["system", system],
    ["human", input],
  ];
  const answer = schema.parse(await model.invoke(messages, PATIENCE));

  if (cacheFile) writeFileSync(cacheFile, JSON.stringify(answer));
  return answer;
}

/** With AI_CACHE set to a folder, the same question to the same model is only paid for once. */
function cacheFileFor(question: string[]): string | null {
  const folder = process.env.AI_CACHE;
  if (!folder) return null;

  mkdirSync(folder, { recursive: true });
  const id = createHash("sha256")
    .update(JSON.stringify(question))
    .digest("hex");
  return `${folder}/${id}.json`;
}

/** Turns a Zod schema into the kind Gemini accepts: "may be empty" is nullable: true, not a list of types. */
export function geminiSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
  return withoutUnsupported(jsonSchema) as Record<string, unknown>;
}

/** Removes the parts of a JSON Schema that Gemini rejects, at every depth. */
function withoutUnsupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withoutUnsupported);
  if (typeof node !== "object" || !node) return node;

  const kept = Object.entries(node).filter(
    ([key, value]) =>
      key !== "$schema" &&
      key !== "additionalProperties" &&
      !isLargestInteger(value),
  );
  return Object.fromEntries(
    kept.map(([key, value]) => [key, withoutUnsupported(value)]),
  );
}

/** Zod adds these as the limits of every whole number. */
const isLargestInteger = (value: unknown) =>
  typeof value === "number" && Math.abs(value) === Number.MAX_SAFE_INTEGER;
