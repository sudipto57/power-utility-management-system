// Unit tests for writing and checking phone numbers (src/utils/phone.js).
// Run: npm test
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// phone.js loads the country list from the API. There is no API here, so '../api/auth' is replaced by this short list.
const COUNTRIES = [
  { code: 'BD', name: 'Bangladesh', dial: '880', min: 10, max: 10, example: '1712345678' },
  { code: 'IN', name: 'India', dial: '91', min: 10, max: 10 },
  { code: 'IT', name: 'Italy', dial: '39', min: 8, max: 11 },
];
const moduleUrl = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const fakeApi = moduleUrl(`export const getCountries = async () => (${JSON.stringify(COUNTRIES)});`);
register(
  moduleUrl(`export const resolve = (name, context, next) =>
    name === '../api/auth' ? { url: ${JSON.stringify(fakeApi)}, shortCircuit: true } : next(name, context);`)
);
const { formatPhone, fullPhone, groupDigits, phoneProblem, splitPhone } = await import('../src/utils/phone.js');

describe('showing a phone number', () => {
  it('puts a dash after the first four digits', () => {
    assert.equal(groupDigits('1712345678'), '1712-345678');
    assert.equal(groupDigits('17123'), '1712-3');
    assert.equal(groupDigits('1712'), '1712');
    assert.equal(groupDigits(''), '');
  });

  it('writes a saved number as +880 1712-345678', () => {
    assert.equal(formatPhone('+8801712345678'), '+880 1712-345678');
    assert.equal(formatPhone('+880 1712-345678'), '+880 1712-345678');
    assert.equal(formatPhone('+919876543210', COUNTRIES), '+91 9876-543210');
  });

  it('shows a number it does not know as it was saved', () => {
    assert.equal(formatPhone('+9998887776', COUNTRIES), '+9998887776');
    assert.equal(formatPhone('01712345678'), '01712345678');
    assert.equal(formatPhone('+880 ask office'), '+880 ask office');
  });

  it('shows nothing when there is no number', () => {
    assert.equal(formatPhone(null), '');
    assert.equal(formatPhone(''), '');
  });
});

describe('typing a phone number', () => {
  it('splits a saved number into country and number', () => {
    assert.deepEqual(splitPhone('+8801712345678'), { country: 'BD', number: '1712345678' });
    assert.deepEqual(splitPhone('01712-345678'), { country: 'BD', number: '1712345678' });
    assert.deepEqual(splitPhone('+919876543210', COUNTRIES), { country: 'IN', number: '9876543210' });
  });

  it('accepts a number with or without the dash and the first 0', () => {
    assert.equal(phoneProblem('BD', '1712-345678'), '');
    assert.equal(phoneProblem('BD', '01712345678'), '');
  });

  it('explains what is wrong with a number', () => {
    assert.match(phoneProblem('BD', ''), /enter your phone number/);
    assert.match(phoneProblem('BD', '1212-345678'), /\+880 1XXX-XXXXXX/);
    assert.match(phoneProblem('IN', '98765', COUNTRIES), /India number has 10 digits after \+91/);
  });

  it('saves the number without the dash and the first 0 (Italy keeps its 0)', async () => {
    assert.equal(await fullPhone('BD', '01712-345678'), '+8801712345678');
    assert.equal(await fullPhone('IT', '0612-345678'), '+390612345678');
  });
});
