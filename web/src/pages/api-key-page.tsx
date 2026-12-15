import { useState, type FormEvent } from 'react';
import { saveApiKey, wasApiKeyRejected } from '../api/api-key';
import { ApiError, apiRequest, errorMessage } from '../api/client';
import { AlertIcon, KeyIcon } from '../components/icons';
import { Logo } from '../components/logo';
import { MintRings } from '../components/mint-rings';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/text-field';

// The first screen: asks for the API key, tests it against the API, then saves it.
export function ApiKeyPage() {
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string>();
  const [checking, setChecking] = useState(false);
  // Read once: was the saved key just rejected by the API (401)?
  const [rejected] = useState(wasApiKeyRejected);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // stay on the page, we send the request ourselves
    const key = apiKey.trim();
    if (!key) {
      setError('Enter the API key.');
      return;
    }

    setChecking(true);
    setError(undefined);
    try {
      // The smallest authenticated request: if it works, the key is right.
      await apiRequest('/customers', { query: { pageSize: 1 }, apiKey: key });
      saveApiKey(key); // App re-renders and shows the app; this page goes away
    } catch (requestError) {
      setError(
        requestError instanceof ApiError && requestError.status === 401
          ? 'This API key was not accepted. Check it and try again.'
          : errorMessage(requestError),
      );
      setChecking(false);
    }
  }

  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden px-4 py-12">
      <MintRings className="-top-40 -right-40" />
      <section
        aria-labelledby="api-key-title"
        className="w-full max-w-md rounded-3xl bg-panel p-6 shadow-modal sm:p-8"
      >
        <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <Logo />
          TellerDesk <span className="font-normal text-muted">Back office</span>
        </div>
        <h1 id="api-key-title" className="mt-8 text-xl font-semibold tracking-tight">
          Connect to the API
        </h1>
        <p className="mt-1 text-sm text-pretty text-muted">
          Enter the API key once. It's kept in this browser, so you won't be asked again.
        </p>

        {rejected && (
          <p className="mt-5 flex items-start gap-2 rounded-xl bg-warn-bg px-3.5 py-3 text-sm text-warn-ink">
            <AlertIcon className="mt-0.5" />
            The saved API key stopped working. Enter the current one.
          </p>
        )}

        <form noValidate onSubmit={handleSubmit} className="mt-6 flex flex-col gap-5">
          <TextField
            label="API key"
            type="password"
            name="apiKey"
            autoComplete="off"
            spellCheck={false}
            autoFocus // the only thing to do on this screen
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            error={error}
            hint={
              <>
                For local development it's <code className="font-medium text-ink">API_KEY</code> in
                the project's <code className="font-medium text-ink">.env</code> file.
              </>
            }
          />
          <Button
            type="submit"
            variant="primary"
            disabled={checking}
            aria-busy={checking}
            className="h-11"
          >
            <KeyIcon />
            {checking ? 'Checking…' : 'Continue'}
          </Button>
        </form>
      </section>
    </main>
  );
}
