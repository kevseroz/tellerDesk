import { useEffect, useId, useRef, type ReactNode } from 'react';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
};

// A modal built on the browser's own <dialog> element. showModal() gives us for free:
// - the rest of the page can't be clicked or tabbed into (focus stays in the dialog),
// - Escape closes it,
// - it's shown above everything else, and focus goes back to the button that opened it.
export function Dialog({ open, onClose, title, description, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // React decides `open`; this keeps the real <dialog> in step with it.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape or dialog.close(): tell the parent, which sets open to false.
      onClose={onClose}
      // A click on the dimmed backdrop lands on the <dialog> itself, not on its content.
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-panel p-0 text-ink shadow-modal backdrop:bg-scrim open:animate-dialog-in motion-reduce:animate-none"
    >
      {open && (
        <div className="p-6 sm:p-7">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-pretty text-muted">{description}</p>}
          <div className="mt-6">{children}</div>
        </div>
      )}
    </dialog>
  );
}
