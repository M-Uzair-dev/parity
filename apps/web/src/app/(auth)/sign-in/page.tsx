import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { AuthForm } from '@/ui/AuthForm';

export const metadata: Metadata = { title: 'Sign in to Parity' };

export default async function Page() {
  const user = await currentUser();
  if (user === 'asleep') return <AuthForm mode="sign-in" guest={false} unsure />;
  if (user && !user.isGuest) redirect('/app');
  return <AuthForm mode="sign-in" guest={!!user} />;
}
