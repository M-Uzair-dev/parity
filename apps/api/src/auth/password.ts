import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const KEY_BYTES = 64;
const SALT_BYTES = 16;

const deriveKey = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;

/** Saved as "salt:key", both written in hex. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, KEY_BYTES);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

/** Used when there is no such account. No password matches it. */
const NO_ACCOUNT = `${"00".repeat(SALT_BYTES)}:${"00".repeat(KEY_BYTES)}`;

/** Does the same work when there is no such account, so the answer time gives nothing away. */
export async function passwordMatches(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  const [salt = "", key = ""] = (stored ?? NO_ACCOUNT).split(":");
  const typedKey = await deriveKey(
    password,
    Buffer.from(salt, "hex"),
    KEY_BYTES,
  );
  const matches = timingSafeEqual(typedKey, Buffer.from(key, "hex"));
  return matches && Boolean(stored);
}
