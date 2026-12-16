import { expect, test, type Page } from '@playwright/test';
import { addCustomer, deposit, liraAccount, logIn, openLiraAccount, TELLER } from './helpers';

test('a withdrawal larger than the balance is refused and moves no money', async ({ page }) => {
  await logIn(page, TELLER);
  const failedBefore = await notEnoughBalanceCount(page);

  await addCustomer(page, 'Can Öztürk');
  await openLiraAccount(page);
  await deposit(page, '100.00');

  await liraAccount(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Withdraw money' });
  await dialog.getByLabel('Amount').fill('250.00');
  await dialog.getByRole('button', { name: 'Withdraw ₺250.00' }).click();

  // The form stays open and says why, under the amount.
  await expect(dialog.getByText("The balance isn't enough for this amount.")).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  // Nothing moved, as the server sees it (after a reload, not what the page still shows).
  await page.reload();
  await expect(liraAccount(page).getByText('₺100.00', { exact: true })).toBeVisible();
  const rows = page.getByRole('region', { name: 'Movements' }).getByRole('row');
  await expect(rows).toHaveCount(2); // the header and the deposit
  await expect(rows.nth(1)).toContainText('Deposit');

  // The refused attempt is still recorded: the Reports page counts one more failure.
  expect(await notEnoughBalanceCount(page)).toBe(failedBefore + 1);
});

// How many transactions failed for "Not enough balance", on the Reports page (all time).
async function notEnoughBalanceCount(page: Page): Promise<number> {
  await page.goto('/reports');
  const card = page.getByRole('region', { name: 'Success rate' });
  await expect(card).toBeVisible(); // only there once the report has loaded

  // The reason is listed only once it has happened.
  const reason = card.getByRole('listitem').filter({ hasText: 'Not enough balance' });
  if ((await reason.count()) === 0) return 0;
  return Number((await reason.innerText()).match(/(\d+)\s*$/)?.[1]);
}
