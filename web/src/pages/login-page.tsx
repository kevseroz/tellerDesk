import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { login, meQuery, safeNextPath, startSession } from '../api/auth';
import { errorMessage } from '../api/client';
import { demoLoginsQuery, type DemoLogin } from '../api/demo';
import { AlertIcon, LogInIcon } from '../components/icons';
import { Logo } from '../components/logo';
import { MintRings } from '../components/mint-rings';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/text-field';

type FieldErrors = { email?: string; password?: string };
type Credentials = { email: string; password: string };

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const queryClient = useQueryClient();
  const me = useQuery(meQuery);
  const demoLogins = useQuery(demoLoginsQuery);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const loginMutation = useMutation({
    mutationFn: (credentials: Credentials) => login(credentials.email, credentials.password),
    // The new user goes into the cache; the check below then opens the page from ?next=.
    onSuccess: (user) => startSession(queryClient, user),
  });

  // Already logged in (or just now): straight to the page that was asked for.
  if (me.data) {
    return <Navigate to={next} replace />;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // stay on the page, we send the request ourselves
    const errors: FieldErrors = {
      email: email.trim() ? undefined : 'Enter your email.',
      password: password ? undefined : 'Enter your password.',
    };
    setFieldErrors(errors);
    if (errors.email || errors.password) return;
    loginMutation.mutate({ email: email.trim(), password });
  }

  // One click on the public demo: fills in the form (so it's clear what happened) and logs in.
  function logInAs(demo: DemoLogin) {
    setEmail(demo.email);
    setPassword(demo.password);
    setFieldErrors({});
    loginMutation.mutate({ email: demo.email, password: demo.password });
  }

  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden px-4 py-12">
      <MintRings className="-top-40 -right-40" />
      <section
        aria-labelledby="login-title"
        className="w-full max-w-md rounded-3xl bg-panel p-6 shadow-modal sm:p-8"
      >
        <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <Logo />
          TellerDesk <span className="font-normal text-muted">Back office</span>
        </div>
        <h1 id="login-title" className="mt-8 text-xl font-semibold tracking-tight">
          Log in
        </h1>
        <p className="mt-1 text-sm text-pretty text-muted">With your bank staff account.</p>

        {/* Only on the public demo: anywhere else the list is empty. */}
        {demoLogins.data && demoLogins.data.length > 0 && (
          <DemoLogins
            logins={demoLogins.data}
            disabled={loginMutation.isPending}
            onPick={logInAs}
          />
        )}

        {/* Wrong password, deactivated user, too many attempts, server down: the API's
            message, in one place for the whole form. role="alert" reads it out at once. */}
        {loginMutation.isError && (
          <p
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-xl bg-warn-bg px-3.5 py-3 text-sm text-warn-ink"
          >
            <AlertIcon className="mt-0.5" />
            {errorMessage(loginMutation.error)}
          </p>
        )}

        <form noValidate onSubmit={handleSubmit} className="mt-6 flex flex-col gap-5">
          {/* autoComplete values let password managers fill both fields. */}
          <TextField
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            spellCheck={false}
            autoFocus // the only thing to do on this screen
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
          />
          <TextField
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
          />
          <Button
            type="submit"
            variant="primary"
            disabled={loginMutation.isPending}
            aria-busy={loginMutation.isPending}
            className="h-11"
          >
            <LogInIcon />
            {loginMutation.isPending ? 'Logging in…' : 'Log in'}
          </Button>
        </form>
      </section>
    </main>
  );
}

const ROLE_LABELS: Record<DemoLogin['role'], string> = { TELLER: 'Teller', ADMIN: 'Admin' };

function DemoLogins({
  logins,
  disabled,
  onPick,
}: {
  logins: DemoLogin[];
  disabled: boolean;
  onPick: (login: DemoLogin) => void;
}) {
  return (
    <section aria-labelledby="demo-title" className="mt-6 rounded-2xl bg-lime-soft p-4">
      <h2 id="demo-title" className="text-sm font-semibold">
        Try the demo
      </h2>
      <p className="mt-0.5 text-sm text-pretty text-lime-ink">
        Made-up customers and money. Everything is reset every night.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {logins.map((demo) => (
          <li
            key={demo.email}
            className="flex items-center gap-3 rounded-xl bg-white/75 py-2.5 pr-2.5 pl-3.5"
          >
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">
                {ROLE_LABELS[demo.role]} · {demo.fullName}
              </p>
              {/* Not truncated: the whole point is to read them. */}
              <p className="text-xs break-all text-muted">{demo.email}</p>
              <p className="text-xs text-muted">Password: {demo.password}</p>
            </div>
            <Button disabled={disabled} onClick={() => onPick(demo)}>
              Log in as {ROLE_LABELS[demo.role].toLowerCase()}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
