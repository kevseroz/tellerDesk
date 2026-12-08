import { useSyncExternalStore } from 'react';
import { CheckIcon } from './icons';

// Short confirmations after an action ("Customer created").
// Any code can call showToast(); <Toaster /> (in the layout) shows the current one.
type Toast = { id: number; text: string };

let current: Toast | null = null;
let nextId = 1;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setCurrent(toast: Toast | null) {
  current = toast;
  listeners.forEach((listener) => listener());
}

export function showToast(text: string) {
  setCurrent({ id: nextId++, text });
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => setCurrent(null), 4000);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function Toaster() {
  const toast = useSyncExternalStore(subscribe, () => current);
  return (
    // The live region is always on the page, so screen readers announce what appears in it.
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6"
    >
      {toast && (
        // key: a new toast is a new element, so its entrance animation plays again.
        <div
          key={toast.id}
          className="flex animate-toast-in items-center gap-2.5 rounded-full bg-forest px-5 py-3 text-sm text-lime shadow-modal motion-reduce:animate-none"
        >
          <CheckIcon />
          {toast.text}
        </div>
      )}
    </div>
  );
}
