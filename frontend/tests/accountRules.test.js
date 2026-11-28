// Unit tests for the sign-up rules shown while typing (src/utils/accountRules.js).
// The backend checks the same rules again (backend/tests/unit/validate.test.js).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { usernameRules, emailProblem, passwordRules, allRulesOk } from '../src/utils/accountRules.js';

describe('username rules', () => {
  it('passes a good username', () => {
    assert.equal(allRulesOk(usernameRules('rahim.uddin')), true);
  });

  it('fails reserved words and double symbols', () => {
    assert.equal(allRulesOk(usernameRules('admin')), false);
    assert.equal(allRulesOk(usernameRules('rahim__uddin')), false);
    assert.equal(allRulesOk(usernameRules('ab')), false);
  });
});

describe('email rules', () => {
  it('accepts a normal address', () => {
    assert.equal(emailProblem('jane.doe@company.com'), null);
  });

  it('explains common mistakes', () => {
    assert.match(emailProblem('jane.doe.company.com'), /exactly one @/);
    assert.match(emailProblem('jane@company'), /ending like \.com/);
  });
});

describe('password rules', () => {
  it('passes a strong password', () => {
    assert.equal(allRulesOk(passwordRules('Blue#River7Lamp')), true);
  });

  it('fails short, common or personal passwords', () => {
    assert.equal(allRulesOk(passwordRules('Ab1#')), false);
    assert.equal(allRulesOk(passwordRules('Password#123x')), false);
    assert.equal(allRulesOk(passwordRules('Rahim#2026xyz', { fullName: 'Rahim Uddin' })), false);
  });
});
