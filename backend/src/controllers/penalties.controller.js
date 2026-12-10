// The admin "Penalty" page (Bills & Payments -> Penalty).
// A bill not paid by its due date gets a penalty: rate_percent % of the bill amount.
// Tables penalty_settings + penalty_notices and view customer_penalty_status:
// database/15_band_rates_and_penalties.sql
import { query, queryAs } from '../config/db.js';
import { parsePaging, requirePenaltySettings } from '../utils/validate.js';
import { runPenaltyCheck } from '../utils/penalties.js';

const BILLS_PER_PAGE = { defaultLimit: 50, maxLimit: 200 };
const RED_ZONE_SHOWN = 100; // the worst customers first; the card shows how many there are in all

// GET /api/penalties?page=&limit=
//   -> settings, totals, ONE PAGE of bills with a penalty (bills_page: page, limit, total),
//      the customers in the red zone (worst first)
export async function getPenalties(req, res) {
  const { page, limit, offset } = parsePaging(req.query, BILLS_PER_PAGE);
  await query('SELECT check_overdue_bills()'); // adds the penalties that are due (emails: POST /check)

  const [settings, totals, bills, redZone] = await Promise.all([
    query(
      `SELECT s.rate_percent, s.red_zone_months, s.updated_at, u.full_name AS updated_by_name
       FROM penalty_settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.id = 1`
    ),
    // Totals for the cards: penalties that were not waived
    query(
      `SELECT COUNT(*)::int AS penalty_bills,
              COALESCE(SUM(bb.late_fee - bb.waived), 0) AS penalty_amount,
              (COUNT(*) FILTER (WHERE bb.balance > 0))::int AS unpaid_bills,
              (SELECT COUNT(*)::int FROM customer_penalty_status WHERE red_zone) AS red_zone_customers,
              (SELECT COUNT(*)::int FROM bill_balance x WHERE x.late_fee > 0) AS listed_bills
       FROM bill_balance bb WHERE bb.late_fee > bb.waived`
    ),
    // notice: 'Sent', 'No email' (no real address), 'Earlier' (a penalty from before the emails started),
    //         'Not needed' (not sent, and the bill is paid or the penalty waived now),
    //         'Trying again' (the email service did not take it), 'Failed' (it will not be tried again),
    //         null = not sent yet
    query(
      `SELECT b.id, b.bill_number, b.billing_period_start, b.due_date, b.total_amount, b.status,
              c.id AS customer_id, c.customer_number, c.full_name AS customer_name,
              bb.late_fee, bb.waived, bb.balance,
              ROUND(bb.late_fee * 100 / NULLIF(b.total_amount, 0), 1) AS penalty_percent,
              CASE WHEN n.skipped THEN 'Earlier'
                   WHEN n.emailed THEN 'Sent'
                   WHEN n.done_at IS NOT NULL AND n.failed_tries = 0 THEN 'No email'
                   -- only a bill that still has a penalty and money to pay is emailed (utils/penalties.js)
                   WHEN bb.late_fee <= bb.waived OR bb.balance <= 0 THEN 'Not needed'
                   WHEN n.done_at IS NOT NULL THEN 'Failed'
                   WHEN n.failed_tries > 0 THEN 'Trying again' END AS notice
       FROM bills b
       JOIN bill_balance bb ON bb.bill_id = b.id
       JOIN connections co ON co.id = b.connection_id
       JOIN customers c ON c.id = co.customer_id
       LEFT JOIN penalty_notices n ON n.bill_id = b.id AND n.kind = 'Penalty'
       WHERE bb.late_fee > 0
       ORDER BY b.due_date DESC, b.bill_number DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    ),
    query(
      `SELECT s.customer_id, s.months_in_a_row, s.penalty_months, s.latest_month,
              s.unpaid_penalty_bills, s.unpaid_penalty_amount,
              c.customer_number, c.full_name AS customer_name
       FROM customer_penalty_status s JOIN customers c ON c.id = s.customer_id
       WHERE s.red_zone
       ORDER BY s.months_in_a_row DESC, c.customer_number
       LIMIT $1`,
      [RED_ZONE_SHOWN]
    ),
  ]);

  const { listed_bills: listedBills, ...cardTotals } = totals.rows[0];
  res.json({
    data: {
      settings: settings.rows[0],
      totals: cardTotals,
      bills: bills.rows,
      bills_page: { page, limit, total: listedBills },
      red_zone: redZone.rows,
    },
  });
}

// PUT /api/penalties/settings   body: { rate_percent, red_zone_months }
// A new rate is used for the NEXT penalties; penalties already added keep their amount.
// Bills that became late while the rate was 0 never get one (trigger set_penalties_from() in database/15).
export async function updatePenaltySettings(req, res) {
  const { rate, months } = requirePenaltySettings(req.body);
  await query('SELECT check_overdue_bills()'); // bills that are already late still get the old rate
  const { rows } = await queryAs(
    req.user.id,
    `UPDATE penalty_settings SET rate_percent = $1, red_zone_months = $2, updated_by = $3, updated_at = NOW()
     WHERE id = 1 RETURNING rate_percent, red_zone_months, updated_at`,
    [rate, months, req.user.id]
  );
  res.json({ data: rows[0] });
}

// POST /api/penalties/check  -> adds due penalties now and emails the customers
// Answer: { penalties, red_zone, emails_sent, emails_waiting, emails_failed } (see runPenaltyCheck)
export async function checkPenalties(req, res) {
  res.json({ data: await runPenaltyCheck() });
}
