import { Link } from 'react-router';

type Props = {
  title: string;
  text: string;
  backTo?: string;
  backLabel?: string;
};

// "This thing doesn't exist", with a way out. Used by the 404 page and by detail pages
// when the API answers 404 (for example a customer id that was never created).
export function NotFoundState({
  title,
  text,
  backTo = '/customers',
  backLabel = 'Go to customers',
}: Props) {
  return (
    <section className="flex flex-col items-center gap-1 py-24 text-center">
      <p className="text-sm font-medium text-muted">404</p>
      <h1 className="text-xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="max-w-prose text-sm text-pretty text-muted">{text}</p>
      <Link
        to={backTo}
        className="mt-4 rounded-full px-4 py-2.5 text-sm font-medium shadow-elev transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {backLabel}
      </Link>
    </section>
  );
}
