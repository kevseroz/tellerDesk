import { createBrowserRouter, Navigate } from 'react-router';
import { AppLayout } from './components/app-layout';
import { AccountRedirect } from './features/accounts/account-redirect';
import { CustomerDetailPage } from './features/customers/customer-detail-page';
import { CustomersPage } from './features/customers/customers-page';
import { NotFoundPage } from './pages/not-found-page';
import { ReportsPage } from './pages/reports-page';
import { RouteErrorPage } from './pages/route-error-page';

// URL -> page. Every page is shown inside AppLayout (header + navigation).
export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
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
          { path: 'reports', element: <ReportsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
