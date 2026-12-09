import { describe, expect, it } from 'vitest';
import {
  businessToday,
  formatAccountNumber,
  formatDayRange,
  formatMoney,
  initials,
  plural,
} from './format';

describe('formatMoney', () => {
  it('shows the currency symbol and two decimals', () => {
    expect(formatMoney('1250.5', 'TRY')).toBe('₺1,250.50');
    expect(formatMoney('0.0000', 'USD')).toBe('$0.00');
    expect(formatMoney('99.99', 'EUR')).toBe('€99.99');
  });

  it('keeps every digit of a very large amount (no float rounding)', () => {
    // As a JS number this would become ...568.00
    expect(formatMoney('12345678901234567.89', 'TRY')).toBe('₺12,345,678,901,234,567.89');
  });
});

describe('formatAccountNumber', () => {
  it('groups the 10 digits as 4-4-2', () => {
    expect(formatAccountNumber('1000000042')).toBe('1000 0000 42');
  });
});

describe('formatDayRange', () => {
  it('names a date filter for people', () => {
    expect(formatDayRange({ from: '', to: '' })).toBe('All time');
    expect(formatDayRange({ from: '2026-12-01', to: '2026-12-08' })).toBe(
      '1 Dec 2026 – 8 Dec 2026',
    );
    expect(formatDayRange({ from: '2026-12-08', to: '2026-12-08' })).toBe('8 Dec 2026');
    expect(formatDayRange({ from: '2026-12-01', to: '' })).toBe('Since 1 Dec 2026');
    expect(formatDayRange({ from: '', to: '2026-12-08' })).toBe('Until 8 Dec 2026');
  });
});

describe('initials', () => {
  it('takes the first letters of the first and the last name', () => {
    expect(initials('Ayşe Nur Karadeniz-Yıldırımoğlu')).toBe('AK');
    expect(initials('Cher')).toBe('C');
  });

  it('uses Turkish capitals (i -> İ)', () => {
    expect(initials('ilker işık')).toBe('İİ');
  });
});

describe('plural', () => {
  it('adds an "s" to every count but 1', () => {
    expect(plural(1, 'deposit')).toBe('1 deposit');
    expect(plural(0, 'deposit')).toBe('0 deposits');
    expect(plural(3, 'deposit')).toBe('3 deposits');
  });
});

describe('businessToday', () => {
  it("is today in Istanbul, which starts 3 hours before UTC's", () => {
    // 21:30 UTC on 8 Dec = 00:30 on 9 Dec in Istanbul.
    expect(businessToday(new Date('2026-12-08T21:30:00Z'))).toBe('2026-12-09');
    expect(businessToday(new Date('2026-12-08T20:59:00Z'))).toBe('2026-12-08');
  });
});
