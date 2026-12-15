import { useSyncExternalStore } from 'react';

// The API key is typed in once and kept in this browser (localStorage).
// It is NOT a secret from the person using the browser: anything in a browser can be read.
// It only identifies this app to the API. A real product would put a login (OAuth) in front.
const STORAGE_KEY = 'tellerdesk.apiKey';

// React components that show something based on the key (the whole app does) subscribe here,
// so they re-render when the key is saved or removed.
const listeners = new Set<() => void>();

// True when the API said 401 to the saved key, so the key screen can explain why it's back.
let rejected = false;

export function getApiKey(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

export function saveApiKey(key: string): void {
  localStorage.setItem(STORAGE_KEY, key);
  rejected = false;
  notify();
}

export function forgetApiKey({ rejectedByApi = false } = {}): void {
  localStorage.removeItem(STORAGE_KEY);
  rejected = rejectedByApi;
  notify();
}

export function wasApiKeyRejected(): boolean {
  return rejected;
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The current key in a component. useSyncExternalStore is React's hook for reading
// a value that lives outside React (here: localStorage) and re-rendering when it changes.
export function useApiKey(): string | null {
  return useSyncExternalStore(subscribe, getApiKey);
}
