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

let made = 0; // makes every test customer, meter and bill number different

/** A new customer with one connection (inside a test's transaction). */
async function newCustomer(client) {
  made += 1;
  const customer = await client.query(
    `INSERT INTO customers (customer_number, full_name, phone, address, customer_type)
     VALUES ($1, 'Database Test', '+8801712345678', 'Test road', 'Residential') RETURNING id`,
    [`CUST-T-${made}`]
  );
  const connection = await client.query(
    `INSERT INTO connections (customer_id, meter_number, connection_type, installation_date)
     VALUES ($1, $2, 'Single Phase', '2023-01-01') RETURNING id`,
    [customer.rows[0].id, `MTR-T-${made}`]
  );
  return { customerId: customer.rows[0].id, connectionId: connection.rows[0].id };
}

/** A bill of 1,000 for one month (start = its 1st day), due on the 10th of the next month or on dueDate. */
async function newBill(client, connectionId, start, dueDate = null) {
  made += 1;
  const { rows } = await client.query(
    `INSERT INTO bills (bill_number, connection_id, billing_period_start, billing_period_end, due_date, total_amount)
     SELECT $1, $2, $3::date, m.last_day, COALESCE($4::date, m.last_day + 10), 1000
     FROM (SELECT ($3::date + INTERVAL '1 month - 1 day')::date AS last_day) m RETURNING id`,
    [`BILL-T-${made}`, connectionId, start, dueDate]
  );
  return rows[0].id;
}

/** An online payment of the whole bill that waits for the office. */
async function pendingPayment(client, billId, paymentDate) {
  made += 1;
  const { rows } = await client.query(
    `INSERT INTO payments (payment_number, bill_id, amount, method, payment_date, status)
     VALUES ($1, $2, 1000, 'Mobile Banking', $3, 'Pending') RETURNING id`,
    [`PAY-T-${made}`, billId, paymentDate]
  );
  return rows[0].id;
}

const penaltiesOf = async (client, billId) =>
  (
    await client.query("SELECT amount FROM bill_adjustments WHERE bill_id = $1 AND adjustment_type = 'Penalty'", [billId])
  ).rows.map((row) => Number(row.amount));

const setRate = (client, percent) => client.query('UPDATE penalty_settings SET rate_percent = $1 WHERE id = 1', [percent]);
const checkOverdue = (client) => client.query('SELECT check_overdue_bills()');

/** 'YYYY-MM-DD' of today (the database's date) plus some days. */
const dayFromToday = async (client, days) =>
  (await client.query('SELECT CURRENT_DATE + $1::int AS day', [days])).rows[0].day;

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

  it('charges each band from its first to its last unit', async () => {
    const bands = [
      { from: 0, to: 75, rate: 5.26 },
      { from: 76, to: 200, rate: 8.5 },
      { from: 201, to: 300, rate: 9.1 },
      { from: 301, to: 400, rate: 9.62 },
      { from: 401, to: 600, rate: 15.01 },
      { from: 601, to: 5000, rate: 17.35 },
    ];
    for (const { from, to, rate } of bands) {
      for (const units of [from, to]) {
        const { rows } = await sql("SELECT variable_charge FROM calculate_bill_amount('Residential', 'Single Phase', $1::int)", [units]);
        assert.equal(Number(rows[0].variable_charge), Math.round(units * rate * 100) / 100, `${units} kWh`);
      }
    }
  });

  it('uses the date in Bangladesh, also when the database server runs on UTC', async () => {
    const { rows } = await sql("SELECT current_setting('TimeZone') AS zone, CURRENT_DATE = (NOW() AT TIME ZONE 'Asia/Dhaka')::date AS same_day");
    assert.deepEqual(rows[0], { zone: 'Asia/Dhaka', same_day: true });
  });

  // Supabase's transaction pooler (port 6543) gives every transaction any connection it has free, so a time zone
  // that was set once, when the connection was opened, may be missing. Here the connection has another one.
  it('uses the date in Bangladesh on a connection that was set to another time zone', async () => {
    const { default: pool, withTransaction } = await import('../../src/config/db.js');
    const zone = async (run) => (await run("SELECT current_setting('TimeZone') AS zone")).rows[0].zone;
    const client = await pool.connect();
    await client.query("SET TIME ZONE 'America/New_York'");
    const { processID } = client;
    client.release(); // the pool gives this connection to the next query
    try {
      assert.equal((await sql('SELECT pg_backend_pid() AS pid')).rows[0].pid, processID, 'the same connection is used');
      assert.equal(await zone(sql), 'Asia/Dhaka');
      assert.equal(await withTransaction((c) => zone((text) => c.query(text))), 'Asia/Dhaka');
    } finally {
      await sql('RESET TIME ZONE');
    }
  });

  it('keeps working after the database closes a connection in the middle of a query', async () => {
    await assert.rejects(sql('SELECT pg_terminate_backend(pg_backend_pid())'));
    assert.equal((await sql('SELECT 1 AS ok')).rows[0].ok, 1);
  });

  it('gives a full month the 10th as due date, and a part month 10 days after its last day', async () => {
    await inRollback(async (client) => {
      const { connectionId } = await newCustomer(client);
      // A year that is always in the future, so "10 days from today" never replaces the date
      const year = new Date().getUTCFullYear() + 1;
      const period = async (readingDate) =>
        (await client.query('SELECT * FROM bill_period($1, $2::date)', [connectionId, readingDate])).rows[0];

      const full = await period(`${year}-04-01`);
      assert.equal(full.full_month, true);
      assert.equal(full.due_date, `${year}-04-10`);

      const part = await period(`${year}-04-15`);
      assert.equal(part.full_month, false);
      assert.equal(part.period_end, `${year}-04-14`);
      assert.equal(part.due_date, `${year}-04-24`);
    });
  });

  it('adds the penalty once, as a % of the bill amount, when a bill becomes Overdue', async () => {
    await inRollback(async (client) => {
      const { connectionId } = await newCustomer(client);
      const late = await newBill(client, connectionId, '2025-01-01', await dayFromToday(client, -1));
      const dueToday = await newBill(client, connectionId, '2025-02-01', await dayFromToday(client, 0));
      await setRate(client, 8);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, late), [80]);
      assert.deepEqual(await penaltiesOf(client, dueToday), [], 'the due date itself is still on time');

      // A second check, and a new rate, change nothing for a bill that has its penalty
      await setRate(client, 10);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, late), [80]);
    });
  });

  it('gives no penalty while an online payment made in time waits for the office', async () => {
    await inRollback(async (client) => {
      const { connectionId } = await newCustomer(client);
      await setRate(client, 5);
      const dueDate = await dayFromToday(client, -1);
      const status = async (id) => (await client.query('SELECT status FROM bills WHERE id = $1', [id])).rows[0].status;

      // Paid on the due date, the office confirms it later: Paid, no penalty
      const confirmed = await newBill(client, connectionId, '2025-01-01', dueDate);
      const payment = await pendingPayment(client, confirmed, dueDate);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, confirmed), []);
      await client.query("UPDATE payments SET status = 'Completed' WHERE id = $1", [payment]);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, confirmed), []);
      assert.equal(await status(confirmed), 'Paid');

      // The money never arrived: the next check adds the penalty
      const rejected = await newBill(client, connectionId, '2025-02-01', dueDate);
      const failed = await pendingPayment(client, rejected, dueDate);
      await client.query("UPDATE payments SET status = 'Failed' WHERE id = $1", [failed]);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, rejected), [50]);

      // Paid after the due date: waiting does not stop the penalty
      const tooLate = await newBill(client, connectionId, '2025-03-01', dueDate);
      await pendingPayment(client, tooLate, await dayFromToday(client, 0));
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, tooLate), [50]);
    });
  });

  it('never charges bills that became late while the penalty rate was 0', async () => {
    await inRollback(async (client) => {
      const { connectionId } = await newCustomer(client);
      await setRate(client, 0);
      const free = await newBill(client, connectionId, '2025-01-01', await dayFromToday(client, -1));
      const dueToday = await newBill(client, connectionId, '2025-02-01', await dayFromToday(client, 0));
      await checkOverdue(client);
      await setRate(client, 10);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, free), [], 'late during the 0 % time');
      assert.deepEqual(await penaltiesOf(client, dueToday), [], 'not late yet');

      // A change from one rate to another does not move the date, so later bills are still charged
      await client.query('UPDATE penalty_settings SET penalties_from = CURRENT_DATE - 30 WHERE id = 1');
      await setRate(client, 12);
      await checkOverdue(client);
      assert.deepEqual(await penaltiesOf(client, free), [120]);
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

  it('puts a customer in the red zone after enough penalties in a row, also over New Year', async () => {
    await inRollback(async (client) => {
      const { customerId, connectionId } = await newCustomer(client);
      const penalise = (billId) =>
        client.query("INSERT INTO bill_adjustments (bill_id, adjustment_type, amount, reason) VALUES ($1, 'Penalty', 50, 'test')", [billId]);
      const status = async () =>
        (await client.query('SELECT months_in_a_row, red_zone FROM customer_penalty_status WHERE customer_id = $1', [customerId])).rows[0];
      await client.query('UPDATE penalty_settings SET red_zone_months = 3 WHERE id = 1');

      await penalise(await newBill(client, connectionId, '2024-11-01'));
      await penalise(await newBill(client, connectionId, '2024-12-01'));
      assert.deepEqual(await status(), { months_in_a_row: 2, red_zone: false });

      const january = await newBill(client, connectionId, '2025-01-01');
      await penalise(january);
      assert.deepEqual(await status(), { months_in_a_row: 3, red_zone: true });

      // A bill that is not due yet does not count
      await newBill(client, connectionId, '2025-02-01', await dayFromToday(client, 5));
      assert.deepEqual(await status(), { months_in_a_row: 3, red_zone: true });

      // A stricter rule is not met any more
      await client.query('UPDATE penalty_settings SET red_zone_months = 4 WHERE id = 1');
      assert.deepEqual(await status(), { months_in_a_row: 3, red_zone: false });

      // A waived penalty ends the row
      await client.query("INSERT INTO bill_adjustments (bill_id, adjustment_type, amount, reason) VALUES ($1, 'Waiver', -50, 'test')", [january]);
      assert.deepEqual(await status(), { months_in_a_row: 0, red_zone: false });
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

  it('keeps the amount of every bill the customer may have been told', async () => {
    await inRollback(async (client) => {
      /** A bill for 160 kWh with an old amount (1,000). start = the first day of its period. */
      const oldBill = async ({ start = '2025-01-01', byStaff = false } = {}) => {
        const { connectionId } = await newCustomer(client);
        await client.query(
          `INSERT INTO meter_readings (connection_id, previous_reading, current_reading, reading_date, status)
           VALUES ($1, 1000, 1160, '2025-02-01', 'Verified')`,
          [connectionId]
        );
        const admin = await client.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
        await client.query("SELECT set_config('app.user_id', $1, true)", [byStaff ? String(admin.rows[0].id) : '']);
        made += 1;
        const { rows } = await client.query(
          `INSERT INTO bills (bill_number, connection_id, billing_period_start, billing_period_end, due_date, total_amount)
           VALUES ($1, $2, $3::date, '2025-01-31', CURRENT_DATE + 5, 1000) RETURNING id`,
          [`BILL-T-${made}`, connectionId, start]
        );
        await client.query("SELECT set_config('app.user_id', '', true)");
        return rows[0].id;
      };
      const total = async (id) =>
        Number((await client.query('SELECT total_amount FROM bills WHERE id = $1', [id])).rows[0].total_amount);

      const neverSent = await oldBill();
      // Made on the website: it was emailed, even when saving the inbox message failed
      const fromWebsite = await oldBill({ byStaff: true });
      // From before the activity log: nobody can tell whether it was sent
      const unknown = await oldBill();
      await client.query('DELETE FROM audit_log WHERE record_id = $1', [unknown]);
      const partMonth = await oldBill({ start: '2025-01-15' });
      const beingPaid = await oldBill();
      await pendingPayment(client, beingPaid, '2025-02-05');

      await client.query('SELECT reprice_unsent_bills()');
      assert.equal(await total(neverSent), 1516.2); // 160 x 8.50 + 84 + 5 % VAT
      assert.equal(await total(fromWebsite), 1000);
      assert.equal(await total(unknown), 1000);
      assert.equal(await total(partMonth), 1000);
      assert.equal(await total(beingPaid), 1000);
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
