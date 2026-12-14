'use client';

import {FormEvent, useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams, useRouter} from 'next/navigation';
import {ShieldCheck} from 'lucide-react';
import {acceptAdminInvite, isApiError, previewAdminInvite} from '@/api';
import {Button} from '@/components/ui/Button';
import {Input} from '@/components/ui/Input';
import {isPasswordPolicyValid} from '@/lib/password-policy';
import {writeApiTokenCookie, writeSessionCookie} from '@/lib/session';

type Preview = {
  email: string;
  roleName: string;
};

export default function AcceptInvitePage() {
  const router = useRouter();
  const params = useParams<{token: string}>();
  const token = decodeURIComponent(params.token ?? '');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setInvalid(null);
      try {
        const next = await previewAdminInvite(token);
        if (!cancelled) {
          setPreview({email: next.email, roleName: next.roleName});
        }
      } catch (err) {
        if (!cancelled) {
          setInvalid(isApiError(err) ? err.message : 'This invite link is no longer valid.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (token) {
      void load();
    } else {
      setInvalid('This invite link is no longer valid.');
      setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Enter your name.');
      return;
    }
    if (!isPasswordPolicyValid(password)) {
      setError(
        'Password must be at least 8 characters and include upper, lower, number, and symbol.',
      );
      return;
    }
    if (password !== passwordConfirmation) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await acceptAdminInvite(token, {
        name: name.trim(),
        password,
        passwordConfirmation,
      });
      if (!res.token || !res.user) {
        setError('Could not finish the invite.');
        return;
      }
      writeSessionCookie(res.user);
      writeApiTokenCookie(res.token);
      router.replace('/');
      router.refresh();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not finish the invite.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen overflow-x-hidden bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 10% 20%, rgba(15, 118, 110, 0.18), transparent 55%), radial-gradient(ellipse 70% 50% at 90% 80%, rgba(110, 203, 245, 0.16), transparent 50%), linear-gradient(165deg, #f3f7f6 0%, #fafaf8 45%, #eef6f5 100%)',
        }}
      />
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-10 px-6 py-12 lg:flex-row lg:items-stretch lg:gap-0 lg:px-10 lg:py-16">
        <section className="login-brand flex flex-1 flex-col justify-center lg:pe-16">
          <div className="inline-flex size-14 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/25">
            <ShieldCheck className="size-7" strokeWidth={1.75} />
          </div>
          <p className="mt-8 text-4xl font-extrabold tracking-tight text-primary sm:text-5xl lg:text-6xl">
            HalaCoach
          </p>
          <h1 className="mt-3 max-w-md text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Admin invite
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
            Set your name and password to open the admin portal.
          </p>
        </section>

        <section className="login-card flex w-full flex-col justify-center lg:w-[26rem] lg:shrink-0">
          <div className="rounded-3xl border border-border/80 bg-card/95 p-5 shadow-[0_24px_60px_-28px_rgba(15,118,110,0.35)] backdrop-blur-sm sm:p-8 lg:p-10">
            <h2 className="text-xl font-bold tracking-tight text-foreground">Accept invite</h2>
            {loading ? (
              <p className="mt-6 text-sm text-muted-foreground">Checking invite...</p>
            ) : null}
            {!loading && invalid ? (
              <div className="mt-6 space-y-4">
                <p className="text-sm text-destructive">{invalid}</p>
                <Link href="/login" className="text-sm font-semibold text-primary">
                  Back to login
                </Link>
              </div>
            ) : null}
            {!loading && preview ? (
              <form className="mt-8 space-y-5" onSubmit={e => void onSubmit(e)}>
                <p className="text-sm text-muted-foreground">
                  {preview.email}
                  <span className="mt-1 block">Role: {preview.roleName}</span>
                </p>
                <Input label="Name" value={name} onChange={e => setName(e.target.value)} autoFocus />
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
                <Input
                  label="Confirm password"
                  type="password"
                  value={passwordConfirmation}
                  onChange={e => setPasswordConfirmation(e.target.value)}
                  autoComplete="new-password"
                />
                <p className="text-xs text-muted-foreground">
                  At least 8 characters, with upper, lower, number, and symbol.
                </p>
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? 'Saving...' : 'Create account'}
                </Button>
              </form>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
