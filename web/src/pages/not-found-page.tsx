import { NotFoundState } from '../components/not-found-state';

export function NotFoundPage() {
  return (
    <NotFoundState
      title="Page not found"
      text="The address may be mistyped, or the page no longer exists."
    />
  );
}
