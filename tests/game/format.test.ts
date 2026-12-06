import { describe, expect, it } from 'vitest';
import { formatDuration, formatMult, formatNumber, formatPercent } from '../../src/game/format';

describe('formatNumber', () => {
  it('small numbers with commas', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(7)).toBe('7');
    expect(formatNumber(1234)).toBe('1,234');
    expect(formatNumber(9999.9)).toBe('9,999');
    expect(formatNumber(1.5)).toBe('1.5');
  });
  it('japanese units with 4 significant digits (truncated)', () => {
    expect(formatNumber(1e4)).toBe('1万');
    expect(formatNumber(12345)).toBe('1.234万');
    expect(formatNumber(123456)).toBe('12.34万');
    expect(formatNumber(99999999)).toBe('9999万');
    expect(formatNumber(1e8)).toBe('1億');
    expect(formatNumber(123456789)).toBe('1.234億');
    expect(formatNumber(3.2e12)).toBe('3.2兆');
    expect(formatNumber(1e16)).toBe('1京');
    expect(formatNumber(5e20)).toBe('5垓');
    expect(formatNumber(1e48)).toBe('1極');
  });
  it('exponential beyond 極', () => {
    expect(formatNumber(1.5e60)).toBe('1.50e60');
    expect(formatNumber(1e52)).toBe('1.00e52');
  });
  it('edge cases', () => {
    expect(formatNumber(-12345)).toBe('-1.234万');
    expect(formatNumber(Infinity)).toBe('∞');
    expect(formatNumber(NaN)).toBe('0');
  });
});

describe('other formatters', () => {
  it('mult / percent / duration', () => {
    expect(formatMult(1.5)).toBe('x1.5');
    expect(formatMult(2)).toBe('x2');
    expect(formatMult(1.25)).toBe('x1.25');
    expect(formatMult(123456)).toBe('x12.34万');
    expect(formatPercent(0.125)).toBe('12.5%');
    expect(formatDuration(45)).toBe('45秒');
    expect(formatDuration(8 * 3600)).toBe('8時間');
    expect(formatDuration(3 * 3600 + 12 * 60)).toBe('3時間12分');
  });
});
