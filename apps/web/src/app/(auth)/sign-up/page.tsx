import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { AuthForm } from '@/ui/AuthForm';

export const metadata: Metadata = { title: 'Create your Parity account' };

export default async function Page() {
  const user = await currentUser();
  if (user && !user.isGuest) redirect('/app');
  return <AuthForm mode="sign-up" guest={!!user} />;
}
