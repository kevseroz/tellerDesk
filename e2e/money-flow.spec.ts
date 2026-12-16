import { expect, test, type Page } from '@playwright/test';
import { addCustomer, deposit, liraAccount, logIn, openLiraAccount, TELLER } from './helpers';

test('a teller moves money and sees it in the history and the reports', async ({ page }) => {
  await logIn(page, TELLER);
  const before = await liraTotals(page);

  // The receiver first, so the flow ends on the sender's page.
  const receiver = await addCustomer(page, 'Mert Yıldız');
  await openLiraAccount(page);

  await addCustomer(page, 'Ayla Demir');
  await openLiraAccount(page);
  await deposit(page, '500.00');
  const account = liraAccount(page);
  await expect(account.getByText('₺500.00', { exact: true })).toBeVisible();

  // Find the receiver by name, as a teller would.
  await account.getByRole('button', { name: 'Transfer', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Send a transfer' });
  await dialog.getByLabel('To account').fill(receiver);
  await dialog
    .getByRole('list', { name: 'Matching accounts' })
    .getByRole('button', { name: receiver })
    .click();
  await expect(dialog.getByText(`${receiver} · Turkish lira account`)).toBeVisible();
  await dialog.getByLabel('Amount').fill('120.00');
  await dialog.getByLabel('Description (optional)').fill('Rent for December');
  await dialog.getByRole('button', { name: 'Send ₺120.00' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('₺120.00 sent')).toBeVisible();

  // The sender: new balance, this month's money in and out, both movements (newest first).
  await expect(account.getByText('₺380.00', { exact: true })).toBeVisible();
  await expect(account).toContainText('+₺500.00');
  await expect(account).toContainText('−₺120.00');
  const rows = page.getByRole('region', { name: 'Movements' }).getByRole('row');
  await expect(rows).toHaveCount(3); // the header and two movements
  await expect(rows.nth(1)).toContainText('Transfer out');
  await expect(rows.nth(1)).toContainText('Rent for December');
  await expect(rows.nth(1)).toContainText('−₺120.00');
  await expect(rows.nth(2)).toContainText('Deposit');
  await expect(rows.nth(2)).toContainText('+₺500.00');

  // The receiver, through the link in the movement.
  await rows.nth(1).getByRole('link', { name: 'to account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: receiver })).toBeVisible();
  await expect(liraAccount(page).getByText('₺120.00', { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Transfer in');
  await expect(rows.nth(1)).toContainText('+₺120.00');

  // The bank-wide Reports page counts one more deposit and one more transfer.
  // Compared with before, so it doesn't matter what other tests have done.
  const after = await liraTotals(page);
  expect(after).toEqual({ deposits: before.deposits + 1, transfers: before.transfers + 1 });
});

// The Turkish lira card on the Reports page: every account at the bank, all time.
async function liraTotals(page: Page) {
  await page.goto('/reports');
  const totals = page.getByRole('region', { name: 'Money per currency' });
  await expect(totals).toBeVisible();
  await expect(totals.getByText('Loading totals…')).toHaveCount(0);

  // No card at all while no money has moved at the bank yet.
  const card = totals
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Turkish lira' }) });
  const text = (await card.count()) > 0 ? await card.innerText() : '';
  return { deposits: countOf(text, 'deposit'), transfers: countOf(text, 'transfer') };
}

// "3 deposits" -> 3, and 0 when the text doesn't say.
function countOf(text: string, word: string): number {
  const match = text.match(new RegExp(`(\\d+) ${word}s?\\b`));
  return match ? Number(match[1]) : 0;
}
