// The penalty check (database/15_band_rates_and_penalties.sql):
//   1. check_overdue_bills(): bills not paid by their due date become Overdue and get their penalty
//   2. every NEW penalty on a bill that still has money to pay: an inbox message + an email
//   3. every customer who reached the red zone this month: a red zone inbox message + email
// Table penalty_notices remembers what was sent, so each customer gets each email only once.
// Penalties from before file 15 was installed have a 'skipped' notice there: never emailed.
// Runs when the server starts, every 30 minutes (server.js) and from the admin Penalty page.
//
// A notice is CLAIMED first (a row with done_at empty), then the inbox message is saved, then the
// email goes out, then done_at is set. next_try_at says when an open notice may be claimed again:
//   - the server stopped half way: after CLAIM_MINUTES (the customer may then get that one email
//     twice, which is better than never)
//   - the email service did not take the email: after the next RETRY_MINUTES. After the last try
//     the notice is closed with emailed = FALSE, and the Penalty page shows "Failed".
import { query } from '../config/db.js';
import { formatDate, formatTaka, penaltyEmail, redZoneEmail, trySendEmail } from './email.js';
import { notifyCustomer } from './notify.js';
import { BILL_SELECT } from '../controllers/bills.controller.js';

const CLAIM_MINUTES = 15;
// How long to wait after the 1st, 2nd, ... failed try. 25 and not 30: ready for the next half-hourly check
const RETRY_MINUTES = [25, 120, 480, 1440, 1440];
// This many failed emails in a row = the email service is down: send no more emails in this check
const FAILURES_BEFORE_PAUSE = 3;
const PAUSE_MINUTES = 25;

// When an open notice may be claimed again (next_try_at is empty in rows from the first version)
const NEXT_TRY = `COALESCE(n.next_try_at, n.created_at + INTERVAL '${CLAIM_MINUTES} minutes')`;

// A notice that is finished, being sent by another check, or waiting for its next try
const closedNotice = (match) => `EXISTS (SELECT 1 FROM penalty_notices n
                     WHERE ${match} AND (n.done_at IS NOT NULL OR ${NEXT_TRY} > NOW()))`;

let running = null; // one check at a time (the timer and the admin button can meet)

/**
 * Claims a notice: a new row, or an open one whose next try is due.
 * Returns { id, failed_tries, in_inbox }, or null when it is done or not due yet.
 */
async function claimNotice(customerId, billId, kind, billMonth) {
  const isPenalty = kind === 'Penalty';
  const conflict = isPenalty ? "(bill_id) WHERE kind = 'Penalty'" : "(customer_id, bill_month) WHERE kind = 'Red zone'";
  const inserted = await query(
    `INSERT INTO penalty_notices (customer_id, bill_id, kind, bill_month, next_try_at)
     VALUES ($1, $2, $3, $4, NOW() + make_interval(mins => $5))
     ON CONFLICT ${conflict} DO NOTHING RETURNING id, failed_tries, in_inbox`,
    [customerId, billId, kind, billMonth, CLAIM_MINUTES]
  );
  if (inserted.rows[0]) return inserted.rows[0];

  const same = isPenalty
    ? "n.bill_id = $2 AND n.kind = 'Penalty'"
    : "n.customer_id = $2 AND n.bill_month = $3 AND n.kind = 'Red zone'";
  const reclaimed = await query(
    `UPDATE penalty_notices n SET next_try_at = NOW() + make_interval(mins => $1)
     WHERE ${same} AND n.done_at IS NULL AND ${NEXT_TRY} <= NOW()
     RETURNING n.id, n.failed_tries, n.in_inbox`,
    isPenalty ? [CLAIM_MINUTES, billId] : [CLAIM_MINUTES, customerId, billMonth]
  );
  return reclaimed.rows[0] || null;
}

const finishNotice = (noticeId, emailed) =>
  query('UPDATE penalty_notices SET emailed = $2, done_at = NOW() WHERE id = $1', [noticeId, emailed]);

const postponeNotice = (noticeId, minutes) =>
  query('UPDATE penalty_notices SET next_try_at = NOW() + make_interval(mins => $2) WHERE id = $1', [noticeId, minutes]);

/** Saves a failed try. Returns 'waiting' (tried again later) or 'failed' (that was the last try). */
async function recordFailure(notice) {
  const tries = notice.failed_tries + 1;
  const wait = RETRY_MINUTES[tries - 1]; // undefined after the last try
  await query(
    `UPDATE penalty_notices
     SET failed_tries = $2,
         next_try_at = NOW() + make_interval(mins => $3),
         done_at = CASE WHEN $4 THEN NOW() END
     WHERE id = $1`,
    [notice.id, tries, wait ?? 0, wait === undefined]
  );
  return wait === undefined ? 'failed' : 'waiting';
}

/**
 * Sends the notices of one check and counts what happened to their emails.
 * email = what trySendEmail() needs, message = what notifyCustomer() needs.
 */
function createSender() {
  const counts = { sent: 0, waiting: 0, failed: 0 };
  let failuresInARow = 0;

  const saveInInbox = async (notice, customerId, message) => {
    if (notice.in_inbox) return true;
    const saved = await notifyCustomer(customerId, message);
    if (saved) await query('UPDATE penalty_notices SET in_inbox = TRUE WHERE id = $1', [notice.id]);
    return saved;
  };

  const send = async (notice, customerId, message, email) => {
    const inInbox = await saveInInbox(notice, customerId, message);
    if (failuresInARow >= FAILURES_BEFORE_PAUSE) {
      await postponeNotice(notice.id, PAUSE_MINUTES); // not tried, so it is not a failed try
      counts.waiting += 1;
      return;
    }
    const result = await trySendEmail(email);
    if (result === 'sent') {
      failuresInARow = 0;
      await finishNotice(notice.id, true);
      counts.sent += 1;
      return;
    }
    if (result === 'no address' && inInbox) {
      await finishNotice(notice.id, false); // the inbox message is all this customer can get
      return;
    }
    if (result === 'failed') failuresInARow += 1;
    counts[await recordFailure(notice)] += 1;
  };

  return { counts, send };
}

async function sendPenaltyNotices(sender) {
  // Penalties (not waived) on bills that still have money to pay, without a finished notice.
  // A bill that is already paid, or has an online payment the office still has to check, is never
  // in this list: nobody is asked to pay it again.
  const { rows: bills } = await query(
    `${BILL_SELECT}
     WHERE bb.late_fee > bb.waived
       AND bb.balance > 0
       AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.bill_id = b.id AND p.status = 'Pending')
       AND NOT ${closedNotice("n.bill_id = b.id AND n.kind = 'Penalty'")}
     ORDER BY b.due_date`
  );
  let handled = 0;
  for (const bill of bills) {
    const month = `${bill.billing_period_start.slice(0, 8)}01`; // the 1st of the bill's month
    const notice = await claimNotice(bill.customer_id, bill.id, 'Penalty', month);
    if (!notice) continue; // done, or another check is sending it
    const message = {
      kind: 'bill',
      title: `Penalty on ${bill.bill_number}`,
      message: `Not paid by ${formatDate(bill.due_date)}: a penalty of ${Number(bill.penalty_percent)}% (${formatTaka(bill.late_fee)}) was added. Now to pay: ${formatTaka(bill.balance)}.`,
      link: `/my/bills/${bill.id}`,
      refId: bill.id,
    };
    await sender.send(notice, bill.customer_id, message, {
      to: bill.customer_email,
      name: bill.customer_name,
      ...penaltyEmail(bill),
    });
    handled += 1;
  }
  return handled;
}

async function sendRedZoneNotices(sender) {
  // Customers in the red zone without a finished notice for their latest month
  const { rows: customers } = await query(
    `SELECT s.customer_id, s.months_in_a_row, s.latest_month, c.full_name, c.customer_number, c.email
     FROM customer_penalty_status s
     JOIN customers c ON c.id = s.customer_id
     WHERE s.red_zone
       AND NOT ${closedNotice("n.customer_id = s.customer_id AND n.kind = 'Red zone' AND n.bill_month = s.latest_month")}`
  );
  let handled = 0;
  for (const customer of customers) {
    const notice = await claimNotice(customer.customer_id, null, 'Red zone', customer.latest_month);
    if (!notice) continue;
    const message = {
      kind: 'bill',
      title: 'Red zone notice',
      message: `You got a penalty ${customer.months_in_a_row} months in a row. Please pay every bill by its due date.`,
      link: '/my/bills',
      refId: null,
    };
    await sender.send(notice, customer.customer_id, message, {
      to: customer.email,
      name: customer.full_name,
      ...redZoneEmail(customer, customer.months_in_a_row),
    });
    handled += 1;
  }
  return handled;
}

/**
 * Runs the whole check. Returns
 *   penalties, red_zone : how many notices this check worked on (new ones and ones tried again)
 *   emails_sent         : emails that went out
 *   emails_waiting      : emails that did not go out and are tried again later
 *   emails_failed       : emails that did not go out after the last try
 * A customer without an email address counts in none of the three email numbers.
 */
export function runPenaltyCheck() {
  if (!running) {
    running = (async () => {
      await query('SELECT check_overdue_bills()');
      const sender = createSender();
      const penalties = await sendPenaltyNotices(sender);
      const redZone = await sendRedZoneNotices(sender);
      return {
        penalties,
        red_zone: redZone,
        emails_sent: sender.counts.sent,
        emails_waiting: sender.counts.waiting,
        emails_failed: sender.counts.failed,
      };
    })().finally(() => {
      running = null;
    });
  }
  return running;
}
