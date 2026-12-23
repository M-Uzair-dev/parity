import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { AuthForm } from '@/ui/AuthForm';

export const metadata: Metadata = { title: 'Sign in', description: 'Sign in to Parity to see your bills and disputes.', alternates: { canonical: '/sign-in' } };

export default async function Page() {
  const user = await currentUser();
  if (user === 'asleep') return <AuthForm mode="sign-in" guest={false} unsure />;
  if (user && !user.isGuest) redirect('/app');
  return <AuthForm mode="sign-in" guest={!!user} />;
}
