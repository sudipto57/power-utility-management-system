// Integration tests for the database rules: the bill formula, triggers and views.
// Every test runs inside a transaction that is rolled back, so the data stays the same.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipReason, startApi, stopApi, sql } from './helpers.js';

/** Runs work(client) in a transaction and always rolls it back. */
async function inRollback(work) {
  const { default: pool } = await import('../../src/config/db.js');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    return await work(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

describe('database rules', { skip: skipReason }, () => {
  before(startApi);
  after(stopApi);

  it('has all 25 tables', async () => {
    const { rows } = await sql(`SELECT COUNT(*)::int AS n FROM information_schema.tables
                                WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
    assert.equal(rows[0].n, 25);
  });

  it('charges every unit at the rate of its band: 250 kWh x 9.10 (201-300 band) = 2,476.95', async () => {
    const { rows } = await sql("SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 250)");
    assert.equal(Number(rows[0].variable_charge), 2275);
    assert.equal(Number(rows[0].total_amount), 2476.95);
  });

  it('charges 1,030 kWh at the top band (x 17.35) and 160 kWh at the 76-200 band (x 8.50)', async () => {
    const big = await sql("SELECT * FROM calculate_bill_amount('Residential', 'Three Phase', 1030)");
    assert.equal(Number(big.rows[0].variable_charge), 17870.5);
    const small = await sql("SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 160)");
    assert.equal(Number(small.rows[0].variable_charge), 1360);
  });

  it('adds the penalty as a % of the bill amount when a bill becomes Overdue', async () => {
    await inRollback(async (client) => {
      const { rows } = await client.query(
        `SELECT b.id, b.total_amount FROM bills b
         WHERE b.status = 'Unpaid' AND NOT EXISTS (SELECT 1 FROM bill_adjustments a WHERE a.bill_id = b.id) LIMIT 1`
      );
      if (!rows[0]) return; // every sample bill is paid or already late
      await client.query('UPDATE penalty_settings SET rate_percent = 8 WHERE id = 1');
      await client.query('UPDATE bills SET due_date = CURRENT_DATE - 1 WHERE id = $1', [rows[0].id]);
      await client.query('SELECT check_overdue_bills()');
      const fee = await client.query("SELECT amount FROM bill_adjustments WHERE bill_id = $1 AND adjustment_type = 'Penalty'", [rows[0].id]);
      assert.equal(Number(fee.rows[0].amount), Math.round(Number(rows[0].total_amount) * 8) / 100);
    });
  });

  it('marks a bill Paid when a payment covers it, and Unpaid again when the payment is removed', async () => {
    await inRollback(async (client) => {
      const { rows: bills } = await client.query(
        `SELECT b.id, bb.balance FROM bills b JOIN bill_balance bb ON bb.bill_id = b.id
         WHERE b.status <> 'Paid' AND bb.balance > 0 LIMIT 1`
      );
      const bill = bills[0];
      assert.ok(bill, 'the sample data has an unpaid bill');

      const { rows: paid } = await client.query(
        `INSERT INTO payments (payment_number, bill_id, amount, method, payment_date, status)
         VALUES ('PAY-TEST-0001', $1, $2, 'Cash', CURRENT_DATE, 'Completed') RETURNING id`,
        [bill.id, bill.balance]
      );
      let status = await client.query('SELECT status FROM bills WHERE id = $1', [bill.id]);
      assert.equal(status.rows[0].status, 'Paid');

      await client.query('DELETE FROM payments WHERE id = $1', [paid[0].id]);
      status = await client.query('SELECT status FROM bills WHERE id = $1', [bill.id]);
      assert.notEqual(status.rows[0].status, 'Paid');
    });
  });

  it('refuses a meter reading that is lower than the previous one', async () => {
    await inRollback(async (client) => {
      const { rows } = await client.query(
        `SELECT connection_id, current_reading, reading_date FROM meter_readings
         WHERE status = 'Verified' ORDER BY reading_date DESC LIMIT 1`
      );
      const last = rows[0];
      await assert.rejects(
        client.query(
          `INSERT INTO meter_readings (connection_id, previous_reading, current_reading, reading_date, status)
           VALUES ($1, $2, $3, $4::date + 30, 'Verified')`,
          [last.connection_id, last.current_reading, last.current_reading - 10, last.reading_date]
        )
      );
    });
  });

  it('counts penalties "in a row" by calendar month, so a month without a bill breaks the row', async () => {
    await inRollback(async (client) => {
      const customer = await client.query(
        `INSERT INTO customers (customer_number, full_name, phone, address, customer_type)
         VALUES ('CUST-T-GAP', 'Gap Test', '+8801712345678', 'Test road', 'Residential') RETURNING id`
      );
      const connection = await client.query(
        `INSERT INTO connections (customer_id, meter_number, connection_type, installation_date)
         VALUES ($1, 'MTR-T-GAP', 'Single Phase', '2024-12-01') RETURNING id`,
        [customer.rows[0].id]
      );
      const penalisedBill = async (number, start, end) => {
        const bill = await client.query(
          `INSERT INTO bills (bill_number, connection_id, billing_period_start, billing_period_end, due_date, total_amount)
           VALUES ($1, $2, $3::date, $4::date, $4::date + 10, 1000) RETURNING id`,
          [number, connection.rows[0].id, start, end]
        );
        await client.query(
          "INSERT INTO bill_adjustments (bill_id, adjustment_type, amount, reason) VALUES ($1, 'Penalty', 50, 'test')",
          [bill.rows[0].id]
        );
      };
      const inARow = async () =>
        (await client.query('SELECT months_in_a_row FROM customer_penalty_status WHERE customer_id = $1', [customer.rows[0].id]))
          .rows[0].months_in_a_row;

      // January and March 2025 have a penalty, February has no bill at all
      await penalisedBill('BILL-T-GAP-1', '2025-01-01', '2025-01-31');
      await penalisedBill('BILL-T-GAP-3', '2025-03-01', '2025-03-31');
      assert.equal(await inARow(), 1);

      // With February there too, it is 3 in a row
      await penalisedBill('BILL-T-GAP-2', '2025-02-01', '2025-02-28');
      assert.equal(await inARow(), 3);
    });
  });

  it('shows the price of one unit only when every unit was charged at that one rate', async () => {
    const { BILL_SELECT } = await import('../../src/controllers/bills.controller.js');
    await inRollback(async (client) => {
      const { rows } = await client.query(
        `SELECT b.id, (mr.current_reading - mr.previous_reading) AS units
         FROM bills b JOIN meter_readings mr
           ON mr.connection_id = b.connection_id AND mr.reading_date = b.billing_period_end + 1 AND mr.status = 'Verified'
         WHERE mr.current_reading - mr.previous_reading > 1 LIMIT 1`
      );
      const bill = rows[0];
      assert.ok(bill, 'the sample data has a bill with its reading');
      const unitRate = async () => (await client.query(`${BILL_SELECT} WHERE b.id = $1`, [bill.id])).rows[0].unit_rate;

      // Band price: every unit at 8.50
      await client.query('UPDATE bills SET variable_charge = $2 * 8.5 WHERE id = $1', [bill.id, bill.units]);
      assert.equal(Number(await unitRate()), 8.5);

      // Old slab price: an average, not a real rate, so no "units x rate" is shown
      await client.query('UPDATE bills SET variable_charge = $2 * 8.5 + 0.37 WHERE id = $1', [bill.id, bill.units]);
      assert.equal(await unitRate(), null);
    });
  });

  it('gives only bills that were never sent to the customer the new band price', async () => {
    await inRollback(async (client) => {
      // A January 2025 bill for 160 kWh with an old (wrong) amount, nothing paid or changed
      const customer = await client.query(
        `INSERT INTO customers (customer_number, full_name, phone, address, customer_type)
         VALUES ('CUST-T-PRICE', 'Price Test', '+8801712345678', 'Test road', 'Residential') RETURNING id`
      );
      const customerId = customer.rows[0].id;
      const connection = await client.query(
        `INSERT INTO connections (customer_id, meter_number, connection_type, installation_date)
         VALUES ($1, 'MTR-T-PRICE', 'Single Phase', '2024-12-01') RETURNING id`,
        [customerId]
      );
      await client.query(
        `INSERT INTO meter_readings (connection_id, previous_reading, current_reading, reading_date, status)
         VALUES ($1, 1000, 1160, '2025-02-01', 'Verified')`,
        [connection.rows[0].id]
      );
      const bill = await client.query(
        `INSERT INTO bills (bill_number, connection_id, billing_period_start, billing_period_end, due_date, total_amount)
         VALUES ('BILL-T-PRICE', $1, '2025-01-01', '2025-01-31', CURRENT_DATE + 5, 1) RETURNING id`,
        [connection.rows[0].id]
      );
      const billId = bill.rows[0].id;
      const bandPrice = await client.query(
        "SELECT total_amount FROM calculate_bill_amount('Residential', 'Single Phase', 160, '2025-01-31')"
      );
      const total = async () =>
        Number((await client.query('SELECT total_amount FROM bills WHERE id = $1', [billId])).rows[0].total_amount);

      // Never sent: it gets the band price
      await client.query('SELECT reprice_unsent_bills()');
      assert.equal(await total(), Number(bandPrice.rows[0].total_amount));

      // Sent to the customer's inbox (and email): the amount they were told stays
      await client.query('UPDATE bills SET total_amount = 1 WHERE id = $1', [billId]);
      await client.query(
        "INSERT INTO notifications (customer_id, kind, title, message, ref_id) VALUES ($1, 'bill', 'New bill', 'test', $2)",
        [customerId, billId]
      );
      await client.query('SELECT reprice_unsent_bills()');
      assert.equal(await total(), 1);
    });
  });

  it('writes every change to the activity log', async () => {
    await inRollback(async (client) => {
      const before = await client.query('SELECT COUNT(*)::int AS n FROM audit_log');
      await client.query("UPDATE customers SET address = address || ' ' WHERE customer_number = 'CUST-001'");
      const afterUpdate = await client.query('SELECT COUNT(*)::int AS n FROM audit_log');
      assert.equal(afterUpdate.rows[0].n, before.rows[0].n + 1);
    });
  });
});
