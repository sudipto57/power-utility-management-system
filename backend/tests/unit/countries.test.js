// Unit tests for the phone rules per country in src/utils/countries.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRY_LIST, checkPhone, checkFullPhone } from '../../src/utils/countries.js';

describe('country list', () => {
  it('has Bangladesh with calling code 880', () => {
    const bd = COUNTRY_LIST.find((c) => c.code === 'BD');
    assert.ok(bd);
    assert.equal(bd.dial, '880');
  });

  it('has no country twice', () => {
    const codes = COUNTRY_LIST.map((c) => c.code);
    assert.equal(new Set(codes).size, codes.length);
  });
});

describe('checkPhone', () => {
  it('removes spaces, dashes and the first 0', () => {
    assert.deepEqual(checkPhone('BD', '01712 345-678'), { ok: true, phone: '+8801712345678' });
  });

  it('accepts the number typed again with its calling code', () => {
    assert.deepEqual(checkPhone('BD', '8801712345678'), { ok: true, phone: '+8801712345678' });
  });

  it('asks for a country when none is chosen', () => {
    assert.equal(checkPhone('', '1712345678').ok, false);
  });
});

describe('checkFullPhone', () => {
  it('reads a number without + as Bangladeshi', () => {
    assert.equal(checkFullPhone('01712345678').phone, '+8801712345678');
  });

  it('rejects an unknown calling code', () => {
    assert.equal(checkFullPhone('+999123456').ok, false);
  });
});
