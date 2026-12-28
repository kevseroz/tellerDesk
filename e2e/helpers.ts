import { randomBytes } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

// The demo staff users from the seed (src/db/seed.ts).
export const TELLER = {
  email: 'teller@tellerdesk.test',
  password: 'teller-demo-pass',
  name: 'Deniz Kaya',
};
export const ADMIN = {
  email: 'admin@tellerdesk.test',
  password: 'admin-demo-pass',
  name: 'Selin Arslan',
};

type StaffUser = typeof TELLER;

export async function logIn(page: Page, user: StaffUser) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}

export async function logOut(page: Page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
}

// Adds a customer and opens their page. The name gets a random ending, so no other
// test or earlier run has it: searching for it finds only this customer.
export async function addCustomer(page: Page, name: string): Promise<string> {
  const ending = randomBytes(3).toString('hex');
  const fullName = `${name} ${ending}`;

  await page.goto('/customers');
  // first(): on an empty bank the empty list has a second "New customer" button.
  await page.getByRole('button', { name: 'New customer' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New customer' });
  await dialog.getByLabel('Full name').fill(fullName);
  await dialog.getByLabel('Email').fill(`customer.${ending}@example.test`);
  await dialog.getByRole('button', { name: 'Create customer' }).click();
  await expect(page.getByText(`${fullName} was added`)).toBeVisible();

  await page.getByLabel('Search customers').fill(fullName);
  await page.getByRole('link', { name: fullName }).click();
  await expect(page.getByRole('heading', { level: 1, name: fullName })).toBeVisible();
  return fullName;
}

// The balance card of the Turkish lira account that is open on the customer page.
export function liraAccount(page: Page) {
  return page.getByRole('region', { name: 'Turkish lira account' });
}

// Opens a Turkish lira account for the customer whose page is open.
export async function openLiraAccount(page: Page) {
  await page.getByRole('button', { name: 'Open account' }).click();
  await page
    .getByRole('dialog', { name: 'Open an account' })
    .getByRole('button', { name: 'Open TRY account' })
    .click();
  await expect(liraAccount(page)).toBeVisible();
}

// Deposits into the open account. amount as typed: "500.00".
export async function deposit(page: Page, amount: string) {
  await liraAccount(page).getByRole('button', { name: 'Deposit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Deposit money' });
  await dialog.getByLabel('Amount').fill(amount);
  await dialog.getByRole('button', { name: `Deposit ₺${amount}` }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`₺${amount} deposited`)).toBeVisible();
}
