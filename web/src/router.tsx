import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { AppLayout } from './components/app-layout';
import { ActivityPage } from './features/activity/activity-page';
import { RequireLogin } from './features/auth/require-login';
import { AccountRedirect } from './features/accounts/account-redirect';
import { CustomerDetailPage } from './features/customers/customer-detail-page';
import { CustomersPage } from './features/customers/customers-page';
import { LoginPage } from './pages/login-page';
import { NotFoundPage } from './pages/not-found-page';
import { RouteErrorPage } from './pages/route-error-page';

// URL -> page. The login page stands alone; every other page needs a logged-in user and
// is shown inside AppLayout (header + navigation).
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: (
      <RequireLogin>
        <AppLayout />
      </RequireLogin>
    ),
    // Opening /reports directly: its code (lazy, below) is fetched before the first
    // render. For that moment there's only a quiet "Loading…" for screen readers.
    hydrateFallbackElement: (
      <p role="status" className="sr-only">
        Loading…
      </p>
    ),
    children: [
      {
        // A route without a path that only catches errors: when a page crashes,
        // RouteErrorPage is shown inside the layout instead of the whole app going blank.
        errorElement: <RouteErrorPage />,
        children: [
          { index: true, element: <Navigate to="/customers" replace /> },
          { path: 'customers', element: <CustomersPage /> },
          // One page for a customer and their accounts. Without an account in the URL,
          // the customer's first account is shown.
          { path: 'customers/:customerId', element: <CustomerDetailPage /> },
          { path: 'customers/:customerId/accounts/:accountId', element: <CustomerDetailPage /> },
          { path: 'accounts/:accountId', element: <AccountRedirect /> },
          // Loaded only when Reports is opened: the chart library is big, and the
          // customer pages don't need it.
          {
            path: 'reports',
            lazy: () =>
              import('./features/reports/reports-page').then((module) => ({
                Component: module.ReportsPage,
              })),
          },
          // Admins only: the audit log. A teller who opens the URL is told so.
          { path: 'activity', element: <ActivityPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
