// The message after "Check now and email" on the admin Penalty page.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { describePenaltyCheck } from '../src/utils/penaltyCheck.js';

const result = (changes) => ({ penalties: 0, red_zone: 0, emails_sent: 0, emails_waiting: 0, emails_failed: 0, ...changes });

describe('describePenaltyCheck', () => {
  it('says when there was nothing to do', () => {
    assert.deepEqual(describePenaltyCheck(result()), { ok: true, text: 'Everything is up to date: no new notices' });
  });

  it('counts the emails that went out', () => {
    assert.deepEqual(describePenaltyCheck(result({ penalties: 2, red_zone: 1, emails_sent: 3 })), {
      ok: true,
      text: '2 penalty and 1 red zone notice(s): 3 emailed',
    });
  });

  it('never calls a failed email sent', () => {
    assert.deepEqual(describePenaltyCheck(result({ penalties: 3, emails_sent: 1, emails_waiting: 1, emails_failed: 1 })), {
      ok: false,
      text: '3 penalty and 0 red zone notice(s): 1 emailed, 1 not sent yet (tried again later), 1 failed',
    });
  });

  it('names the customers who have no email address', () => {
    assert.deepEqual(describePenaltyCheck(result({ penalties: 2, emails_sent: 1 })), {
      ok: true,
      text: '2 penalty and 0 red zone notice(s): 1 emailed, 1 without an email address (inbox only)',
    });
  });
});
