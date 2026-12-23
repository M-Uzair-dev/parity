import { cookies } from 'next/headers';
import type { User } from './api';

/** Who is signed in, asked from the API with the visitor's own cookie. A sleeping server never holds up the page. */
export async function currentUser(): Promise<User | null | 'asleep'> {
  const cookie = (await cookies()).toString();
  if (!cookie.includes('parity_token')) return null;
  const res = await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:3200'}/api/auth/me`, { headers: { cookie }, cache: 'no-store', signal: AbortSignal.timeout(1500) }).catch(() => null);
  if (!res || res.status >= 500) return 'asleep';
  return res.ok ? ((await res.json()) as User) : null;
}
