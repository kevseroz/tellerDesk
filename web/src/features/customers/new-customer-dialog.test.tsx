import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, renderWithProviders } from '../../test-utils';
import { NewCustomerDialog } from './new-customer-dialog';

function renderDialog() {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(<NewCustomerDialog open onClose={onClose} onCreated={onCreated} />);
  return { onCreated, onClose };
}

async function fillAndSubmit({ fullName = 'Ayşe Yılmaz', email = 'ayse@mail.com', phone = '' }) {
  const user = userEvent.setup();
  if (fullName) await user.type(screen.getByLabelText('Full name'), fullName);
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (phone) await user.type(screen.getByLabelText(/Phone/), phone);
  await user.click(screen.getByRole('button', { name: 'Create customer' }));
}

describe('NewCustomerDialog', () => {
  it('shows the field errors and sends nothing while a field is wrong', async () => {
    const fetchMock = mockApi(() => ({ status: 201, body: {} }));
    renderDialog();

    await fillAndSubmit({ fullName: '', email: 'not-an-email', phone: '12' });

    expect(screen.getByText('Enter the full name.')).toBeTruthy();
    expect(screen.getByText('Enter an email like name@example.com.')).toBeTruthy();
    expect(screen.getByLabelText(/Phone/).getAttribute('aria-invalid')).toBe('true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows "already exists" under the email when the API says 409', async () => {
    mockApi(() => ({
      status: 409,
      body: {
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'A customer with this email already exists',
        },
      },
    }));
    const { onCreated } = renderDialog();

    await fillAndSubmit({});

    expect(await screen.findByText('A customer with this email already exists.')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("puts the API's validation messages under the right fields", async () => {
    mockApi(() => ({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request is invalid',
          details: [{ path: 'email', message: 'Invalid email address' }],
        },
      },
    }));
    renderDialog();

    await fillAndSubmit({});

    expect(await screen.findByText('Invalid email address')).toBeTruthy();
  });

  it('shows other errors above the buttons and keeps what was typed', async () => {
    mockApi(() => ({ status: 503 }));
    renderDialog();

    await fillAndSubmit({});

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Something went wrong on the server',
    );
    expect(screen.getByLabelText('Full name')).toHaveProperty('value', 'Ayşe Yılmaz');
  });

  it('closes on Cancel', async () => {
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalled();
  });
});
