import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DateRangeField, type DayRange } from './date-range-field';

// "Today" is fixed: Wednesday 9 December 2026. Only Date is faked, so timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

// The field with real state around it, like a page uses it.
function setup(initial: DayRange = { from: '', to: '' }) {
  const changes: DayRange[] = [];
  function Page() {
    const [range, setRange] = useState(initial);
    return (
      <DateRangeField
        label="Dates"
        value={range}
        onChange={(next) => {
          changes.push(next);
          setRange(next);
        }}
      />
    );
  }
  render(<Page />);
  return { changes, trigger: () => screen.getByRole('button', { name: /^Dates/ }) };
}

// The calendar's day buttons are named by the date: "Tuesday, 1 December 2026". The comma
// in front keeps "1 December" from also matching 11, 21 and 31 December.
const day = (text: string) => screen.getByRole('button', { name: new RegExp(`, ${text}`) });

describe('DateRangeField', () => {
  it('shows the range on its button', () => {
    const { trigger } = setup({ from: '2026-12-01', to: '2026-12-08' });

    expect(trigger().textContent).toBe('1 Dec 2026 – 8 Dec 2026');
  });

  it('takes the first click as the start and the second as the end', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('1 December 2026'));
    expect(screen.getByText('1 Dec 2026. Pick another day for a range.')).toBeTruthy();
    expect(changes).toEqual([]); // nothing applied after one click

    await userEvent.click(day('7 December 2026'));

    expect(changes).toEqual([{ from: '2026-12-01', to: '2026-12-07' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger().textContent).toBe('1 Dec 2026 – 7 Dec 2026');
    expect(document.activeElement).toBe(trigger()); // focus goes back to the button
  });

  it('shows the range a click would pick while the mouse is on a day', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('1 December 2026'));
    await userEvent.hover(day('5 December 2026'));

    expect(screen.getByText('1 Dec 2026 – 5 Dec 2026: click to pick it')).toBeTruthy();
    // The days between are coloured as part of the range (the cell gets a "middle" class).
    expect(day('3 December 2026').closest('[role=gridcell]')?.className).toMatch(/range_middle/);
    expect(changes).toEqual([]); // only a preview: nothing is applied

    // Off the days: back to the start alone.
    await userEvent.unhover(day('5 December 2026'));
    expect(screen.getByText('1 Dec 2026. Pick another day for a range.')).toBeTruthy();
    expect(day('3 December 2026').closest('[role=gridcell]')?.className).not.toMatch(
      /range_middle/,
    );
  });

  it('shows the same preview when moving with the arrow keys', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('1 December 2026'));
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');

    expect(screen.getByText('1 Dec 2026 – 3 Dec 2026: click to pick it')).toBeTruthy();
    await userEvent.keyboard('{Enter}');
    expect(changes).toEqual([{ from: '2026-12-01', to: '2026-12-03' }]);
  });

  it('previews backwards too, when the mouse is before the start', async () => {
    const { trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('7 December 2026'));
    await userEvent.hover(day('2 December 2026'));

    expect(screen.getByText('2 Dec 2026 – 7 Dec 2026: click to pick it')).toBeTruthy();
  });

  it('swaps the days when the end is clicked first', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('7 December 2026'));
    await userEvent.click(day('1 December 2026'));

    expect(changes).toEqual([{ from: '2026-12-01', to: '2026-12-07' }]);
  });

  it('can pick a single day by clicking it twice', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('3 December 2026'));
    await userEvent.click(day('3 December 2026'));

    expect(changes).toEqual([{ from: '2026-12-03', to: '2026-12-03' }]);
  });

  it("doesn't let a day after today be picked, or a future month be opened", async () => {
    const { trigger } = setup();

    await userEvent.click(trigger());

    expect((day('9 December 2026') as HTMLButtonElement).disabled).toBe(false);
    expect((day('10 December 2026') as HTMLButtonElement).disabled).toBe(true);
    const next = screen.getByRole('button', { name: /next month/i });
    expect(next.getAttribute('aria-disabled') === 'true' || next.hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('says a range is optional before any day is picked', async () => {
    const { trigger } = setup();

    await userEvent.click(trigger());

    expect(screen.getByText('Pick a day, or two days for a range.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull(); // nothing to keep yet
  });

  it('keeps a single day with Done', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('3 December 2026'));
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(changes).toEqual([{ from: '2026-12-03', to: '2026-12-03' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger().textContent).toBe('3 Dec 2026');
    expect(document.activeElement).toBe(trigger());
  });

  it('clears the range', async () => {
    const { changes, trigger } = setup({ from: '2026-12-01', to: '2026-12-08' });

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(changes).toEqual([{ from: '', to: '' }]);
    expect(trigger().textContent).toBe('All time');
  });

  it('keeps a lone first day as a one-day range when clicking outside', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('3 December 2026'));
    await userEvent.click(document.body);

    expect(changes).toEqual([{ from: '2026-12-03', to: '2026-12-03' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger().textContent).toBe('3 Dec 2026');
  });

  it('keeps it too when the button is pressed again', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('3 December 2026'));
    await userEvent.click(trigger());

    expect(changes).toEqual([{ from: '2026-12-03', to: '2026-12-03' }]);
  });

  it('changes nothing when closed before any day was picked', async () => {
    const { changes, trigger } = setup({ from: '2026-12-01', to: '2026-12-08' });

    await userEvent.click(trigger());
    await userEvent.click(document.body);

    expect(changes).toEqual([]);
    expect(trigger().textContent).toBe('1 Dec 2026 – 8 Dec 2026');
  });

  it('closes on Escape without changing anything', async () => {
    const { changes, trigger } = setup();

    await userEvent.click(trigger());
    await userEvent.click(day('1 December 2026'));
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(changes).toEqual([]);
    expect(document.activeElement).toBe(trigger());
  });
});
