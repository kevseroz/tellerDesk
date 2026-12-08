import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="flex flex-col items-center gap-1 py-24 text-center">
      <p className="text-sm font-medium text-muted">404</p>
      <h1 className="text-xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted">
        The address may be mistyped, or the page no longer exists.
      </p>
      <Link
        to="/customers"
        className="mt-4 rounded-full px-4 py-2.5 text-sm font-medium shadow-elev transition-colors duration-150 hover:bg-hover"
      >
        Go to customers
      </Link>
    </section>
  );
}
