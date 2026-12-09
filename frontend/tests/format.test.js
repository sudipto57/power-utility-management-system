// Unit tests for the formatting helpers in src/utils/format.js (money, numbers, dates, names).
// Run: npm test
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, formatNumber, formatMoneyShort, formatDate, formatMonth, firstName, initials, addDaysISO } from '../src/utils/format.js';

describe('money and numbers (Bangladeshi grouping)', () => {
  it('shows Taka with two decimals', () => {
    assert.equal(formatMoney(1537), '৳1,537.00');
    assert.equal(formatMoney(308896.4), '৳3,08,896.40');
  });

  it('treats empty or wrong values as 0', () => {
    assert.equal(formatMoney(null), '৳0.00');
    assert.equal(formatNumber('abc'), '0');
  });

  it('groups big numbers in lakh', () => {
    assert.equal(formatNumber(150000), '1,50,000');
  });

  it('writes big amounts in lakh and crore', () => {
    assert.equal(formatMoneyShort(265350), '৳2.65 lakh');
    assert.equal(formatMoneyShort(12500000), '৳1.25 crore');
    assert.equal(formatMoneyShort(950), '৳950.00');
  });
});

describe('dates', () => {
  it('formats a date without moving it to another day', () => {
    assert.equal(formatDate('2026-11-05'), '05 Nov 2026');
    assert.equal(formatDate('2026-11-05T23:30:00Z'), '05 Nov 2026');
  });

  it('writes the month a bill is for', () => {
    assert.equal(formatMonth('2026-11-01'), 'November 2026');
    assert.equal(formatMonth(''), '-');
  });

  it('shows a dash when there is no date', () => {
    assert.equal(formatDate(null), '-');
  });

  it('adds days as YYYY-MM-DD', () => {
    assert.match(addDaysISO(20), /^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('names', () => {
  it('skips titles like Md. in greetings', () => {
    assert.equal(firstName('Md. Rafiqul Islam'), 'Rafiqul');
    assert.equal(firstName('Sumaiya Khanam'), 'Sumaiya');
  });

  it('makes two-letter initials', () => {
    assert.equal(initials('Rahim Uddin'), 'RU');
    assert.equal(initials(''), '?'); // no name: a question mark in the avatar
  });
});
