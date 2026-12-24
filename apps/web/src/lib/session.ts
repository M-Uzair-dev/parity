import { cookies } from "next/headers";
import type { User } from "./api";

/** Who is signed in, asked from the API with the visitor's own cookie. */
export async function currentUser(): Promise<User | null> {
  const cookie = (await cookies()).toString();
  if (!cookie.includes("parity_token")) return null;
  const res = await fetch(
    `${process.env.API_URL ?? "http://127.0.0.1:3200"}/api/auth/me`,
    {
      headers: { cookie },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (res.status >= 500) throw new Error(`The API answered ${res.status}`);
  return res.ok ? ((await res.json()) as User) : null;
}
