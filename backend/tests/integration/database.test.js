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

  it('has all 23 tables', async () => {
    const { rows } = await sql(`SELECT COUNT(*)::int AS n FROM information_schema.tables
                                WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
    assert.equal(rows[0].n, 23);
  });

  it('calculates a 250 kWh residential bill with the slab tariff (2,095.80)', async () => {
    const { rows } = await sql("SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 250)");
    assert.equal(Number(rows[0].total_amount), 2095.8);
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

  it('writes every change to the activity log', async () => {
    await inRollback(async (client) => {
      const before = await client.query('SELECT COUNT(*)::int AS n FROM audit_log');
      await client.query("UPDATE customers SET address = address || ' ' WHERE customer_number = 'CUST-001'");
      const afterUpdate = await client.query('SELECT COUNT(*)::int AS n FROM audit_log');
      assert.equal(afterUpdate.rows[0].n, before.rows[0].n + 1);
    });
  });
});
