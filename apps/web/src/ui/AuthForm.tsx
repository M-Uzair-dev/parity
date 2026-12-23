'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useReady } from '@/components/use-ready';
import { api } from '@/lib/api';
import { serverAwake } from '@/lib/server';
import { Field, Problem } from './kit';

export function AuthForm({ mode, guest, unsure = false }: { mode: 'sign-in' | 'sign-up'; /** Already looking around as a guest */ guest: boolean; /** The server was asleep, so the page does not know who this is yet */ unsure?: boolean }) {
  const [busy, setBusy] = useState<'form' | 'guest' | null>(null);
  const [error, setError] = useState('');
  const [server, setServer] = useState<'asked' | 'asleep' | 'up' | 'down'>(unsure ? 'asleep' : 'asked');
  const router = useRouter(), ready = useReady(), creating = mode === 'sign-up';
  useEffect(() => {
    let left = false;
    const slow = setTimeout(() => setServer(s => (s === 'asked' ? 'asleep' : s)), 1500);
    void serverAwake().then(up => { clearTimeout(slow); if (left) return; setServer(up ? 'up' : 'down'); if (up && unsure) router.refresh(); });
    return () => { left = true; clearTimeout(slow); };
  }, [unsure, router]);

  const go = async (which: 'form' | 'guest', path: string, body?: unknown) => {
    setBusy(which);
    setError('');
    if (!(await serverAwake())) { setError('The server did not start. Please try again in a few minutes.'); setServer('down'); return setBusy(null); }
    try { await api('POST', path, body); location.assign('/app'); }
    catch (e) { setError((e as Error).message); setBusy(null); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void go('form', `/auth/${mode}`, Object.fromEntries(new FormData(e.currentTarget))); };

  const wait = server === 'asleep' ? 'Waiting for the server' : 'One moment';
  return (
    <>
      <h1 className="text-[2.5rem] leading-[1.06] font-medium tracking-[-0.035em]">{creating ? (guest ? 'Save your work' : 'Create your account') : 'Welcome back'}</h1>
      <p className="mt-2 text-soft">{creating ? (guest ? 'Create an account and keep everything you have added.' : 'Check your first bill in a few minutes.') : 'Sign in to see your bills and disputes.'}</p>
      {server === 'asleep' && <div role="status" className="swap mt-6 rounded-2xl bg-[#ebe8ff] px-5 py-4"><p className="font-medium">The server is waking up</p><p className="mt-0.5 text-[15px] text-[#3f395c]">It is a free one that sleeps when nobody is using Parity, and needs about a minute to start. You can fill in the form now.</p><div className="working mt-3.5" /></div>}
      <form method="post" onSubmit={submit} noValidate className="mt-8 grid gap-4.5">
        {creating && <Field label="Name">{id => <input id={id} name="name" autoComplete="name" className="field" readOnly={!ready} />}</Field>}
        <Field label="Email">{id => <input id={id} name="email" type="email" autoComplete="email" className="field" readOnly={!ready} />}</Field>
        <Field label="Password" hint={creating ? 'At least 8 characters' : undefined}>{(id, hint) => <input id={id} name="password" type="password" aria-describedby={hint} autoComplete={creating ? 'new-password' : 'current-password'} className="field" readOnly={!ready} />}</Field>
        <Problem>{error}</Problem>
        <button className="btn btn-ink mt-1 min-h-13" disabled={!ready || !!busy}>{busy === 'form' ? wait : creating ? 'Create account' : 'Sign in'}</button>
      </form>
      {guest
        ? <Link href="/app" className="btn mt-3 min-h-13 w-full">Back to your work</Link>
        : <button type="button" className="btn mt-3 min-h-13 w-full" disabled={!ready || !!busy} onClick={() => go('guest', '/auth/guest')}>{busy === 'guest' ? wait : 'Continue as guest'}</button>}
      <p className="mt-7 text-[15px]">{creating ? <>Already have an account? <Link className="link font-medium" href="/sign-in">Sign in</Link></> : <>New here? <Link className="link font-medium" href="/sign-up">Create an account</Link></>}</p>
    </>
  );
}
