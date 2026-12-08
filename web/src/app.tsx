import { RouterProvider } from 'react-router/dom';
import { useApiKey } from './api/api-key';
import { ApiKeyPage } from './pages/api-key-page';
import { router } from './router';

// Without an API key every request would fail with 401, so ask for it first.
// When the key is saved (or forgotten), useApiKey re-renders this component.
export function App() {
  const apiKey = useApiKey();
  return apiKey ? <RouterProvider router={router} /> : <ApiKeyPage />;
}
