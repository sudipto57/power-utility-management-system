// The penalty check (database/15_band_rates_and_penalties.sql):
//   1. check_overdue_bills(): bills not paid by the 10th become Overdue and get their penalty
//   2. every NEW penalty on a bill that still has money to pay: an email + an inbox message
//   3. every customer who reached the red zone this month: a red zone email + inbox message
// Table penalty_notices remembers what was sent, so each customer gets each email only once.
// Penalties from before file 15 was installed have a 'skipped' notice there: never emailed.
// Runs when the server starts, every 30 minutes (server.js) and from the admin Penalty page.
//
// A notice is CLAIMED first (a row with done_at empty), then the email and the inbox message
// go out, then done_at is set. If the server stops half way, the claim stays without done_at;
// after RETRY_AFTER the next check claims it again and sends it (the customer may then get
// that one email twice, which is better than never).
import { query } from '../config/db.js';
import { formatDate, formatTaka, penaltyEmail, redZoneEmail, sendEmail } from './email.js';
import { notifyCustomer } from './notify.js';
import { BILL_SELECT } from '../controllers/bills.controller.js';

const RETRY_AFTER = "INTERVAL '15 minutes'"; // a claim older than this without done_at is sent again

// A notice that is finished, or that another check claimed only a moment ago
const notice = (match) => `EXISTS (SELECT 1 FROM penalty_notices n
                     WHERE ${match} AND (n.done_at IS NOT NULL OR n.created_at >= NOW() - ${RETRY_AFTER}))`;

let running = null; // one check at a time (the timer and the admin button can meet)

/**
 * Claims a notice: a new row, or an old claim that never finished (claimed again).
 * Returns its id, or null when it is done or another check is sending it right now.
 */
async function claimNotice(customerId, billId, kind, billMonth) {
  const isPenalty = kind === 'Penalty';
  const conflict = isPenalty ? "(bill_id) WHERE kind = 'Penalty'" : "(customer_id, bill_month) WHERE kind = 'Red zone'";
  const inserted = await query(
    `INSERT INTO penalty_notices (customer_id, bill_id, kind, bill_month)
     VALUES ($1, $2, $3, $4) ON CONFLICT ${conflict} DO NOTHING RETURNING id`,
    [customerId, billId, kind, billMonth]
  );
  if (inserted.rows[0]) return inserted.rows[0].id;

  const same = isPenalty ? "bill_id = $1 AND kind = 'Penalty'" : "customer_id = $1 AND bill_month = $2 AND kind = 'Red zone'";
  const reclaimed = await query(
    `UPDATE penalty_notices SET created_at = NOW()
     WHERE ${same} AND done_at IS NULL AND created_at < NOW() - ${RETRY_AFTER}
     RETURNING id`,
    isPenalty ? [billId] : [customerId, billMonth]
  );
  return reclaimed.rows[0]?.id || null;
}

const finishNotice = (noticeId, emailed) =>
  query('UPDATE penalty_notices SET emailed = $2, done_at = NOW() WHERE id = $1', [noticeId, emailed]);

async function sendPenaltyNotices() {
  // Penalties (not waived) on bills that still have money to pay, without a finished notice.
  // A bill that is already paid is never in this list: nobody is asked to pay it again.
  const { rows: bills } = await query(
    `${BILL_SELECT}
     WHERE bb.late_fee > bb.waived
       AND bb.balance > 0
       AND NOT ${notice("n.bill_id = b.id AND n.kind = 'Penalty'")}
     ORDER BY b.due_date`
  );
  let sent = 0;
  for (const bill of bills) {
    const month = `${bill.billing_period_start.slice(0, 8)}01`; // the 1st of the bill's month
    const noticeId = await claimNotice(bill.customer_id, bill.id, 'Penalty', month);
    if (!noticeId) continue; // done, or another check is sending it
    const { subject, html } = penaltyEmail(bill);
    const emailed = bill.customer_email
      ? await sendEmail({ to: bill.customer_email, name: bill.customer_name, subject, html })
      : false;
    await notifyCustomer(bill.customer_id, {
      kind: 'bill',
      title: `Penalty on ${bill.bill_number}`,
      message: `Not paid by ${formatDate(bill.due_date)}: a penalty of ${Number(bill.penalty_percent)}% (${formatTaka(bill.late_fee)}) was added. Now to pay: ${formatTaka(bill.balance)}.`,
      link: `/my/bills/${bill.id}`,
      refId: bill.id,
    });
    await finishNotice(noticeId, emailed);
    sent += 1;
  }
  return sent;
}

async function sendRedZoneNotices() {
  // Customers in the red zone without a finished notice for their latest month
  const { rows: customers } = await query(
    `SELECT s.customer_id, s.months_in_a_row, s.latest_month, c.full_name, c.customer_number, c.email
     FROM customer_penalty_status s
     JOIN customers c ON c.id = s.customer_id
     WHERE s.red_zone
       AND NOT ${notice("n.customer_id = s.customer_id AND n.kind = 'Red zone' AND n.bill_month = s.latest_month")}`
  );
  let sent = 0;
  for (const customer of customers) {
    const noticeId = await claimNotice(customer.customer_id, null, 'Red zone', customer.latest_month);
    if (!noticeId) continue;
    const { subject, html } = redZoneEmail(customer, customer.months_in_a_row);
    const emailed = customer.email
      ? await sendEmail({ to: customer.email, name: customer.full_name, subject, html })
      : false;
    await notifyCustomer(customer.customer_id, {
      kind: 'bill',
      title: 'Red zone notice',
      message: `You got a penalty ${customer.months_in_a_row} months in a row. Please pay every bill from the 1st to the 10th of the month.`,
      link: '/my/bills',
      refId: null,
    });
    await finishNotice(noticeId, emailed);
    sent += 1;
  }
  return sent;
}

/** Runs the whole check. Returns { penalties, red_zone }: how many new notices were sent. */
export function runPenaltyCheck() {
  if (!running) {
    running = (async () => {
      await query('SELECT check_overdue_bills()');
      const penalties = await sendPenaltyNotices();
      const redZone = await sendRedZoneNotices();
      return { penalties, red_zone: redZone };
    })().finally(() => {
      running = null;
    });
  }
  return running;
}
