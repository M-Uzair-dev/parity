import { z } from "zod";

export const env = z
  .object({
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
    GOOGLE_API_KEY: z.string().default(""),
    CHAT_MODEL: z.string().default("gemini-3.5-flash-lite"),
    API_PORT: z.coerce.number().default(3200),
    /** Set by hosts such as Render. The API then answers from outside this machine. */
    PORT: z.coerce.number().optional(),
    NODE_ENV: z.string().default("development"),
  })
  .parse(process.env);
