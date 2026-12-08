import { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from './icons';
import { showToast } from './toaster';

type Props = {
  text: string; // what goes to the clipboard
  label: string; // what the button does, for screen readers ("Copy account number")
  copiedMessage: string; // the toast after copying ("Account number copied")
};

// A small icon button that copies text. The icon turns into a check for a moment, and the
// toast says what was copied (the toast is also read out by screen readers).
export function CopyButton({ text, label, copiedMessage }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []); // no timer after the page is gone

  async function copy() {
    try {
      // Only works on https or localhost (a "secure context"), like crypto.randomUUID.
      await navigator.clipboard.writeText(text);
    } catch {
      showToast("Couldn't copy. Select the number and copy it by hand.");
      return;
    }
    setCopied(true);
    showToast(copiedMessage);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      aria-label={label}
      onClick={copy}
      // 24px to look at, 44px to tap (the ::before reaches 10px further on every side).
      className="relative inline-grid size-6 place-items-center rounded-md align-middle text-lime-ink transition-[background-color,color,transform] duration-150 ease-out before:absolute before:-inset-2.5 hover:bg-white/60 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus active:scale-[0.96]"
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}
