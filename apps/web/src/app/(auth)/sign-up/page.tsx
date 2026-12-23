import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { AuthForm } from '@/ui/AuthForm';

export const metadata: Metadata = { title: 'Create your account', description: 'Create a free Parity account, or continue as a guest, and check your first warehouse bill in a few minutes.', alternates: { canonical: '/sign-up' } };

export default async function Page() {
  const user = await currentUser();
  if (user === 'asleep') return <AuthForm mode="sign-up" guest={false} unsure />;
  if (user && !user.isGuest) redirect('/app');
  return <AuthForm mode="sign-up" guest={!!user} />;
}
