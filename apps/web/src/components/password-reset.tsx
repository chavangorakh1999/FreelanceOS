'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, ErrorNote, Field, Input, Spinner } from '@/components/ui';
import { api } from '@/lib/api';

/** Ask for a reset link. The answer is the same whether or not the address has an account. */
export function ForgotPasswordForm({ base, loginHref }: { base: '/auth' | '/portal/auth'; loginHref: string }) {
  const [email, setEmail] = useState('');
  const router = useRouter();
  const m = useMutation({
    mutationFn: () => api<{ devLink?: string; devMode?: true }>(`${base}/password-reset`, { body: { email } }),
    // No mailer (development): skip the email and go straight to choosing a new password.
    onSuccess: (r) => { if (r.devLink) router.push(new URL(r.devLink).pathname); },
  });
  if (m.isSuccess && m.data?.devLink) return <Spinner />;
  if (m.isSuccess && m.data?.devMode) return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">No account with that email</h1>
      <p className="text-ink-2">No email is sent on this server, so it says so directly: <strong>{email}</strong> doesn’t have an active account here. Check the spelling or sign in with another address.</p>
      <Button onClick={() => m.reset()} className="self-start">Try another email</Button>
      <Link href={loginHref} className="text-sm text-accent hover:underline">Back to sign in</Link>
    </div>
  );
  if (m.isSuccess) return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">Check your email</h1>
      <p className="text-ink-2">If <strong>{email}</strong> has an account, a link to choose a new password is on its way. It works once, for one hour.</p>
      <Link href={loginHref} className="text-sm text-accent hover:underline">Back to sign in</Link>
    </div>
  );
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!m.isPending) m.mutate(); }}>
      <div><h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">Forgot your password?</h1><p className="text-muted">Enter your email and we’ll send you a link to choose a new one.</p></div>
      <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
      <ErrorNote error={m.error} />
      <Button type="submit" variant="primary" disabled={m.isPending} className="h-11">{m.isPending ? 'Sending…' : 'Send reset link'}</Button>
      <Link href={loginHref} className="text-sm text-accent hover:underline">Back to sign in</Link>
    </form>
  );
}

/** Choose a new password from an emailed link. Every signed-in device is signed out afterwards. */
export function ResetPasswordForm({ base, token, loginHref, forgotHref }: { base: '/auth' | '/portal/auth'; token: string; loginHref: string; forgotHref: string }) {
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const check = useQuery({ queryKey: ['reset', base, token], queryFn: () => api<{ valid: boolean }>(`${base}/password-reset/${encodeURIComponent(token)}`), retry: false });
  const m = useMutation({ mutationFn: () => api(`${base}/password-reset/confirm`, { body: { token, password: pw } }) });
  if (check.isLoading) return <Spinner />;
  if (m.isSuccess) return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">Password changed</h1>
      <p className="text-ink-2">Sign in with your new password. Any other device that was signed in has been signed out.</p>
      <Link href={loginHref} className="btn-ink inline-flex h-11 items-center justify-center rounded-control px-4 text-sm font-medium">Sign in</Link>
    </div>
  );
  if (!check.data?.valid) return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">This link has expired</h1>
      <p className="text-ink-2">Reset links work once and for one hour. Ask for a new one.</p>
      <Link href={forgotHref} className="btn-ink inline-flex h-11 items-center justify-center rounded-control px-4 text-sm font-medium">Send a new link</Link>
    </div>
  );
  const mismatch = again.length > 0 && again !== pw;
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!m.isPending && !mismatch) m.mutate(); }}>
      <div><h1 className="text-[30px] font-semibold leading-9 tracking-[-0.03em]">Choose a new password</h1><p className="text-muted">At least 12 characters. A short sentence works well.</p></div>
      <Field label="New password">{(id) => <Input id={id} type="password" autoComplete="new-password" required minLength={12} value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>
      <Field label="Type it again" error={mismatch ? 'The two passwords are different' : undefined}>{(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />}</Field>
      <ErrorNote error={m.error} />
      <Button type="submit" variant="primary" disabled={m.isPending || pw.length < 12 || again !== pw} className="h-11">{m.isPending ? 'Saving…' : 'Set new password'}</Button>
    </form>
  );
}
