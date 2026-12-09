// Unit tests for the page/limit rules of long lists and the penalty settings (no database needed).
// Run: npm test
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsePaging, requirePenaltySettings, optionalFlag } from '../../src/utils/validate.js';

function throws400(fn, message) {
  assert.throws(fn, (err) => {
    assert.equal(err.status, 400);
    if (message) assert.match(err.message, message);
    return true;
  });
}

describe('page and limit of long lists', () => {
  it('starts on page 1 with the default limit', () => {
    assert.deepEqual(parsePaging({}, { defaultLimit: 50, maxLimit: 200 }), { page: 1, limit: 50, offset: 0 });
  });

  it('works out where a page starts', () => {
    assert.deepEqual(parsePaging({ page: '3', limit: '20' }, { defaultLimit: 50, maxLimit: 200 }), {
      page: 3,
      limit: 20,
      offset: 40,
    });
  });

  it('never returns more than the largest limit', () => {
    assert.equal(parsePaging({ limit: '100000' }, { defaultLimit: 50, maxLimit: 200 }).limit, 200);
  });

  it('refuses a page or limit that is not a whole number from 1', () => {
    throws400(() => parsePaging({ page: '0' }, { defaultLimit: 50, maxLimit: 200 }), /Page/);
    throws400(() => parsePaging({ page: 'abc' }, { defaultLimit: 50, maxLimit: 200 }), /Page/);
    throws400(() => parsePaging({ limit: '-5' }, { defaultLimit: 50, maxLimit: 200 }), /Limit/);
    throws400(() => parsePaging({ limit: '2.5' }, { defaultLimit: 50, maxLimit: 200 }), /Limit/);
  });
});

describe('penalty settings', () => {
  it('accepts a rate with up to 2 decimals and a red zone in months', () => {
    assert.deepEqual(requirePenaltySettings({ rate_percent: '5.25', red_zone_months: 3 }), {
      rate: 5.25,
      months: 3,
    });
    assert.deepEqual(requirePenaltySettings({ rate_percent: 0, red_zone_months: '12' }), { rate: 0, months: 12 });
  });

  it('refuses a missing rate instead of turning it into 0 %', () => {
    throws400(() => requirePenaltySettings({ rate_percent: null, red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ rate_percent: '', red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ rate_percent: '  ', red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ rate_percent: true, red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ rate_percent: [], red_zone_months: 3 }), /Penalty rate/);
  });

  it('refuses a rate outside 0 to 50 and a red zone outside 2 to 12 months', () => {
    throws400(() => requirePenaltySettings({ rate_percent: 50.5, red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ rate_percent: -1, red_zone_months: 3 }), /Penalty rate/);
    throws400(() => requirePenaltySettings({ rate_percent: 5, red_zone_months: null }), /Red zone/);
    throws400(() => requirePenaltySettings({ rate_percent: 5, red_zone_months: 1 }), /Red zone/);
    throws400(() => requirePenaltySettings({ rate_percent: 5, red_zone_months: 2.5 }), /Red zone/);
  });

  it('refuses a missing body', () => {
    throws400(() => requirePenaltySettings(undefined), /Penalty rate/);
  });
});

describe('yes/no options', () => {
  it('is true only for true or "true"', () => {
    assert.equal(optionalFlag(true, 'Part month'), true);
    assert.equal(optionalFlag('true', 'Part month'), true);
    assert.equal(optionalFlag(false, 'Part month'), false);
    assert.equal(optionalFlag(undefined, 'Part month'), false);
  });

  it('refuses anything else', () => {
    throws400(() => optionalFlag('yes', 'Part month'), /Part month/);
    throws400(() => optionalFlag(1, 'Part month'), /Part month/);
  });
});
