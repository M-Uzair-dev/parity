import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt, 64)).toString("hex")}`;
}
/** Does the same work when there is no such account, so the answer time gives nothing away. */
export async function passwordMatches(
  password: string,
  stored: string | null | undefined,
) {
  const [salt, key] = (stored ?? `${"00".repeat(16)}:${"00".repeat(64)}`).split(
    ":",
  ) as [string, string];
  return (
    timingSafeEqual(
      await derive(password, Buffer.from(salt, "hex"), 64),
      Buffer.from(key, "hex"),
    ) && !!stored
  );
}
