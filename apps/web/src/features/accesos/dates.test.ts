import { describe, expect, it } from 'vitest';
import { dateInputToIso, isoToDateInput, tomorrowInput } from './dates';

describe('dates', () => {
  it('ida y vuelta del input date', () => {
    const iso = dateInputToIso('2027-03-15');
    expect(iso).not.toBeNull();
    expect(isoToDateInput(iso)).toBe('2027-03-15');
  });
  it('vacío es null', () => {
    expect(dateInputToIso('')).toBeNull();
    expect(isoToDateInput(null)).toBe('');
  });
  it('mañana', () => {
    expect(tomorrowInput(new Date(2026, 11, 31, 10))).toBe('2027-01-01');
  });
});
