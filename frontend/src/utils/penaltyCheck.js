import { formatNumber } from './format.js';

/**
 * The message after a penalty check (POST /api/penalties/check).
 * ok = false when an email did not go out, so the page shows it as a problem.
 * @param {{ penalties: number, red_zone: number, emails_sent: number, emails_waiting: number, emails_failed: number }} result
 * @returns {{ ok: boolean, text: string }}
 */
export function describePenaltyCheck(result) {
  const { penalties, red_zone: redZone, emails_sent: sent, emails_waiting: waiting, emails_failed: failed } = result;
  const notices = penalties + redZone;
  if (!notices) return { ok: true, text: 'Everything is up to date: no new notices' };

  const noAddress = notices - sent - waiting - failed;
  const parts = [
    `${formatNumber(sent)} emailed`,
    waiting > 0 && `${formatNumber(waiting)} not sent yet (tried again later)`,
    failed > 0 && `${formatNumber(failed)} failed`,
    noAddress > 0 && `${formatNumber(noAddress)} without an email address (inbox only)`,
  ].filter(Boolean);
  return {
    ok: waiting === 0 && failed === 0,
    text: `${formatNumber(penalties)} penalty and ${formatNumber(redZone)} red zone notice(s): ${parts.join(', ')}`,
  };
}
