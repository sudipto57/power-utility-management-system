// Unit tests for the input rules in src/utils/validate.js (no database needed).
// Run: npm test
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clean,
  requireText,
  requireOneOf,
  optionalOneOf,
  requireUuid,
  requireDate,
  emailProblem,
  requireEmail,
  requireUsername,
  passwordProblem,
  requirePhone,
  requireWholeNumber,
  today,
} from '../../src/utils/validate.js';
import { generateNumber } from '../../src/utils/generateNumber.js';

// Checks that fn() throws an ApiError with this status (and, if given, a message that matches)
function throws400(fn, message) {
  assert.throws(fn, (err) => {
    assert.equal(err.status, 400);
    if (message) assert.match(err.message, message);
    return true;
  });
}

describe('clean and requireText', () => {
  it('trims text and turns empty text into null', () => {
    assert.equal(clean('  Rahim  '), 'Rahim');
    assert.equal(clean('   '), null);
    assert.equal(clean(undefined), null);
  });

  it('rejects missing or too long text', () => {
    assert.equal(requireText(' Dhaka ', 'City'), 'Dhaka');
    throws400(() => requireText('', 'City'), /City is required/);
    throws400(() => requireText('abcdef', 'Code', 5), /at most 5 characters/);
  });
});

describe('allowed values', () => {
  it('accepts only values from the list', () => {
    assert.equal(requireOneOf('Residential', ['Residential', 'Commercial'], 'Type'), 'Residential');
    throws400(() => requireOneOf('Industrial', ['Residential', 'Commercial'], 'Type'), /must be one of/);
  });

  it('lets an optional value be empty', () => {
    assert.equal(optionalOneOf('', ['A'], 'Type'), null);
  });
});

describe('today in Bangladesh (the live server runs on UTC)', () => {
  it('is already the new day from midnight in Dhaka, when UTC is still on the day before', () => {
    assert.equal(today(new Date('2026-12-31T17:59:59Z')), '2026-12-31'); // 11:59 PM in Dhaka
    assert.equal(today(new Date('2026-12-31T18:00:00Z')), '2027-01-01'); // midnight in Dhaka
    assert.equal(today(new Date('2027-01-01T03:00:00Z')), '2027-01-01'); // 9 AM in Dhaka
  });

  it('gives new bill numbers the year in Dhaka', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-31T21:00:00Z') }); // 3 AM on 1 Jan 2027 in Dhaka
    const emptyTable = { query: async () => ({ rows: [{ last_number: 0 }] }) };
    assert.equal(await generateNumber(emptyTable, 'bill'), 'BILL-2027-001');
  });
});

describe('ids and dates', () => {
  it('accepts a real UUID only', () => {
    const id = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
    assert.equal(requireUuid(id), id);
    throws400(() => requireUuid('CUST-001'), /Invalid id/);
  });

  it('accepts only days that exist on the calendar', () => {
    assert.equal(requireDate('2028-02-29', 'Date'), '2028-02-29'); // leap year
    throws400(() => requireDate('2026-02-30', 'Date'));
    throws400(() => requireDate('05/11/2026', 'Date'));
  });
});

describe('email rules', () => {
  it('accepts normal addresses', () => {
    for (const email of ['jane.doe@company.com', 'user+tag@example.org', 'team_123@sub-domain.co.uk']) {
      assert.equal(emailProblem(email), null, email);
    }
  });

  it('explains what is wrong', () => {
    assert.match(emailProblem('no-at-sign.com'), /exactly one @/);
    assert.match(emailProblem('a..b@example.com'), /two dots/);
    assert.match(emailProblem('name@example'), /ending like \.com/);
  });

  it('saves emails in small letters', () => {
    assert.equal(requireEmail('Rahim@Example.COM'), 'rahim@example.com');
  });
});

describe('username rules', () => {
  it('accepts a good username and lowercases it', () => {
    assert.equal(requireUsername('Rahim.Uddin'), 'rahim.uddin');
  });

  it('rejects short, symbol-heavy or reserved names', () => {
    throws400(() => requireUsername('ab'), /3 to 20/);
    throws400(() => requireUsername('rahim..uddin'), /two symbols/);
    throws400(() => requireUsername('_rahim'), /start and end/);
    throws400(() => requireUsername('admin'), /reserved/);
  });
});

describe('password rules', () => {
  it('accepts a strong password or a long passphrase', () => {
    assert.equal(passwordProblem('Blue#River7Lamp'), null);
    assert.equal(passwordProblem('green river paper lamp'), null);
  });

  it('rejects weak passwords with a reason', () => {
    assert.match(passwordProblem('Ab1#'), /at least 8/);
    assert.match(passwordProblem('alllowercase'), /capital letter/);
    assert.match(passwordProblem('Password#123x'), /too easy to guess/);
    assert.match(passwordProblem('Xy#1234zzQ'), /easy runs/);
  });

  it('rejects passwords that contain personal details', () => {
    assert.match(passwordProblem('Rahim#2026xyz', { fullName: 'Rahim Uddin' }), /name, username or email/);
  });
});

describe('phone numbers', () => {
  it('saves a Bangladeshi number with +880', () => {
    assert.equal(requirePhone('01712-345678'), '+8801712345678');
    assert.equal(requirePhone('+8801712345678'), '+8801712345678');
  });

  it('rejects numbers that cannot be right', () => {
    throws400(() => requirePhone('12345'));
    throws400(() => requirePhone('01712abc678'), /only have digits/);
  });
});

describe('whole numbers (meter readings)', () => {
  it('accepts whole numbers in range', () => {
    assert.equal(requireWholeNumber('250', 'Reading'), 250);
  });

  it('rejects decimals, negatives and numbers too big for the database', () => {
    throws400(() => requireWholeNumber('2.5', 'Reading'));
    throws400(() => requireWholeNumber(-1, 'Reading'));
    throws400(() => requireWholeNumber(3000000000, 'Reading'), /at most/);
  });
});
