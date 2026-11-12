import { describe, expect, it } from 'vitest';
import { normalisePhone } from './phone';

describe('normalisePhone', () => {
  it('adds the default country', () => expect(normalisePhone('98470 12345')).toBe('+919847012345'));
  it('accepts a country code without a plus', () => expect(normalisePhone('919847012345')).toBe('+919847012345'));
  it('keeps international numbers', () => expect(normalisePhone('+971 50 123 4567')).toBe('+971501234567'));
  it('strips a leading zero', () => expect(normalisePhone('09847012345')).toBe('+919847012345'));
  it('rejects invalid numbers', () => {
    expect(normalisePhone('12345')).toBeNull();
    expect(normalisePhone('not a number')).toBeNull();
  });
});
