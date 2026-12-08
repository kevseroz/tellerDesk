import { Navigate, useParams } from 'react-router';
import { useAccount } from '../../api/accounts';
import { isNotFoundError } from '../../api/client';
import { ErrorState } from '../../components/error-state';
import { NotFoundState } from '../../components/not-found-state';
import { accountUrl } from './account-url';

// /accounts/:accountId. Some links only know an account's id (the "to account" link of a
// transfer), not its customer. This page asks the API for the account, then moves on to
// the customer's page with that account selected. `replace`: the back button skips it.
export function AccountRedirect() {
  const { accountId = '' } = useParams();
  const account = useAccount(accountId);

  if (account.data) return <Navigate to={accountUrl(account.data)} replace />;

  if (account.isError) {
    return isNotFoundError(account.error) ? (
      <NotFoundState
        title="Account not found"
        text="This account doesn't exist. The link may be wrong or incomplete."
      />
    ) : (
      <div className="rounded-2xl bg-panel shadow-elev">
        <ErrorState
          title="Couldn't load this account"
          error={account.error}
          onRetry={() => account.refetch()}
        />
      </div>
    );
  }

  return (
    <p role="status" className="py-24 text-center text-sm text-muted">
      Opening the account…
    </p>
  );
}
