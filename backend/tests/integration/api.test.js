// Integration tests for the API: login, roles, and the main billing flow end to end.
// They need a separate test database (DB_NAME ending in _test), see helpers.js.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN,
  CUSTOMER,
  skipReason,
  startApi,
  stopApi,
  api,
  sql,
  adminToken,
  customerToken,
  lastPrintedCode,
  withFakeBrevo,
  dayFromNow,
} from './helpers.js';

describe('API', { skip: skipReason }, () => {
  let admin;
  let customer;

  before(async () => {
    await startApi();
    admin = await adminToken();
    customer = await customerToken();
  });
  after(stopApi);

  /** The due date of a bill that is made today. */
  const tenDaysFromToday = async () => (await sql('SELECT CURRENT_DATE + 10 AS due')).rows[0].due;

  describe('health and errors', () => {
    it('reports that the API and database work', async () => {
      const { status, body } = await api('GET', '/health');
      assert.equal(status, 200);
      assert.equal(body.data.status, 'ok');
    });

    it('answers 404 with a message for an unknown address', async () => {
      const { status, body } = await api('GET', '/no-such-page');
      assert.equal(status, 404);
      assert.ok(body.message);
    });
  });

  describe('login', () => {
    it('refuses a wrong password with the same message for every account', async () => {
      const { status, body } = await api('POST', '/auth/login', { body: { login: ADMIN.login, password: 'Wrong#Pass99' } });
      assert.equal(status, 401);
      assert.equal(body.message, 'Wrong email/username or password');
    });

    it('sends a customer who uses the Admin tab back to the Customer tab', async () => {
      const { status, body } = await api('POST', '/auth/login', { body: { ...CUSTOMER, role: 'admin' } });
      assert.equal(status, 403);
      assert.match(body.message, /Customer tab/);
    });

    it('logs customers in straight away with the right password', async () => {
      const { status, body } = await api('POST', '/auth/login', { body: { ...CUSTOMER, role: 'customer' } });
      assert.equal(status, 200);
      assert.ok(body.data.token);
      assert.equal(body.data.needs_code, undefined);
    });

    it('locks a customer login after 3 wrong passwords until the code from the email is typed', async () => {
      const wrong = { login: CUSTOMER.login, password: 'Wrong#Pass99', role: 'customer' };
      await api('POST', '/auth/login', { body: wrong });
      await api('POST', '/auth/login', { body: wrong });
      const third = await api('POST', '/auth/login', { body: wrong });
      assert.equal(third.status, 401);
      assert.match(third.body.message, /4-digit code/);

      // The right password alone is not enough any more
      const locked = await api('POST', '/auth/login', { body: { ...CUSTOMER, role: 'customer' } });
      assert.equal(locked.status, 200);
      assert.equal(locked.body.data.needs_code, true);
      assert.equal(locked.body.data.token, undefined);
      const again = await api('POST', '/auth/login', { body: { ...CUSTOMER, role: 'customer' } });
      assert.equal(again.body.data.needs_code, true);

      const wrongCode = lastPrintedCode() === '0000' ? '1111' : '0000';
      const badCode = await api('POST', '/auth/verify-login', { body: { login: CUSTOMER.login, code: wrongCode } });
      assert.equal(badCode.status, 400);

      const verified = await api('POST', '/auth/verify-login', { body: { login: CUSTOMER.login, code: lastPrintedCode() } });
      assert.equal(verified.status, 200);
      assert.ok(verified.body.data.token);

      // Unlocked: the next login needs no code
      const after = await api('POST', '/auth/login', { body: { ...CUSTOMER, role: 'customer' } });
      assert.ok(after.body.data.token);
    });

    it('returns who is logged in', async () => {
      const { status, body } = await api('GET', '/auth/me', { token: admin });
      assert.equal(status, 200);
      assert.equal(body.data.role, 'admin');
    });
  });

  describe('support form', () => {
    it('saves a problem as Open with a number, without an email code', async () => {
      const { status, body } = await api('POST', '/support', {
        body: {
          name: 'Test Sender',
          email: 'test.sender@example.com',
          category: 'Billing',
          subject: 'Test problem',
          message: 'This is a test problem from the integration tests.',
        },
      });
      assert.equal(status, 201);
      assert.match(body.data.ticket_number, /^SUP-/);
      const { rows } = await sql('SELECT status FROM support_tickets WHERE ticket_number = $1', [body.data.ticket_number]);
      assert.equal(rows[0].status, 'Open');
      await sql('DELETE FROM support_tickets WHERE ticket_number = $1', [body.data.ticket_number]);
    });
  });

  describe('roles', () => {
    it('needs a login token for admin pages', async () => {
      const { status } = await api('GET', '/customers');
      assert.equal(status, 401);
    });

    it('stops customers from opening admin pages', async () => {
      const { status } = await api('GET', '/customers', { token: customer });
      assert.equal(status, 403);
    });

    it('lets only admins open and change the penalty pages', async () => {
      const calls = [
        ['GET', '/penalties'],
        ['PUT', '/penalties/settings', { rate_percent: 1, red_zone_months: 2 }],
        ['POST', '/penalties/check', {}],
        ['GET', '/bills/billable'],
      ];
      for (const [method, path, body] of calls) {
        assert.equal((await api(method, path, { body })).status, 401, `${method} ${path} without a login`);
        assert.equal((await api(method, path, { token: customer, body })).status, 403, `${method} ${path} as a customer`);
      }
    });

    it('stops admins from using the customer area', async () => {
      const { status } = await api('GET', '/my/bills', { token: admin });
      assert.equal(status, 403);
    });

    it('shows a customer only their own bills', async () => {
      const { status, body } = await api('GET', '/my/bills', { token: customer });
      assert.equal(status, 200);
      const { rows } = await sql(
        `SELECT DISTINCT c.customer_number FROM bills b JOIN connections cn ON cn.id = b.connection_id
         JOIN customers c ON c.id = cn.customer_id WHERE b.id = ANY($1::uuid[])`,
        [body.data.map((bill) => bill.id)]
      );
      assert.deepEqual(rows.map((r) => r.customer_number), ['CUST-011']);
    });

    it('does not show a customer someone else\'s bill', async () => {
      const { rows } = await sql(
        `SELECT b.id FROM bills b JOIN connections cn ON cn.id = b.connection_id
         JOIN customers c ON c.id = cn.customer_id WHERE c.customer_number <> 'CUST-011' LIMIT 1`
      );
      const { status } = await api('GET', `/my/bills/${rows[0].id}`, { token: customer });
      assert.equal(status, 404);
    });
  });

  describe('input checks', () => {
    it('explains a missing field with 400', async () => {
      const { status, body } = await api('POST', '/customers', { token: admin, body: { full_name: 'Test Person' } });
      assert.equal(status, 400);
      assert.ok(body.message);
    });

    it('answers 400, not 500, for a bad id', async () => {
      const { status } = await api('GET', '/customers/not-a-uuid', { token: admin });
      assert.equal(status, 400);
    });
  });

  describe('customer search by phone', () => {
    const name = `Phone Search ${Date.now()}`;
    const search = async (text) => {
      const { status, body } = await api('GET', `/customers?search=${encodeURIComponent(text)}`, { token: admin });
      assert.equal(status, 200, body.message);
      return body.data;
    };

    before(async () => {
      const { status, body } = await api('POST', '/customers', {
        token: admin,
        body: { full_name: name, phone: '+8801712345678', address: 'House 3, Road 1, Banani, Dhaka', customer_type: 'Residential' },
      });
      assert.equal(status, 201, body.message);
    });

    it('finds a phone typed the way it is shown, as it is saved, or with the first 0', async () => {
      for (const text of ['+880 1712-345678', '1712-345678', '+8801712345678', '01712-345678', '01712345678']) {
        const found = await search(text);
        assert.ok(found.some((c) => c.full_name === name), `"${text}" finds the customer`);
        assert.ok(found.every((c) => c.phone.includes('1712345678')), `"${text}" finds nobody else`);
      }
    });

    it('does not compare digits for a short text like "8-8" (it would find almost everybody)', async () => {
      assert.ok(!(await search('8-8')).some((c) => c.full_name === name));
    });

    it('still finds a customer by name', async () => {
      assert.deepEqual((await search(name)).map((c) => c.full_name), [name]);
    });
  });

  describe('billing flow: customer -> connection -> reading -> bill -> paid', () => {
    let customerId;
    let connectionId;
    let readingId;
    let billId;
    // A bill covers one full month, so the reading is taken on the 1st of this month
    const firstOfMonth = `${dayFromNow(0).slice(0, 8)}01`;

    it('adds a customer', async () => {
      const { status, body } = await api('POST', '/customers', {
        token: admin,
        body: { full_name: 'Test Customer', phone: '+8801712345678', address: 'House 1, Road 2, Mirpur, Dhaka', customer_type: 'Residential' },
      });
      assert.equal(status, 201, body.message);
      assert.match(body.data.customer_number, /^CUST-\d+$/);
      customerId = body.data.id;
    });

    it('adds a connection with a new meter number', async () => {
      const { status, body } = await api('POST', '/connections', {
        token: admin,
        body: { customer_id: customerId, connection_type: 'Single Phase', installation_date: dayFromNow(-40) },
      });
      assert.equal(status, 201, body.message);
      connectionId = body.data.id;
    });

    it('saves a 250 kWh reading', async () => {
      const { status, body } = await api('POST', '/readings', {
        token: admin,
        body: { connection_id: connectionId, previous_reading: 1000, current_reading: 1250, reading_date: firstOfMonth },
      });
      assert.equal(status, 201, body.message);
      readingId = body.data.id;
    });

    it('refuses a reading lower than the last one', async () => {
      const { status } = await api('POST', '/readings', {
        token: admin,
        body: { connection_id: connectionId, current_reading: 1200, reading_date: dayFromNow(1) },
      });
      assert.equal(status, 400);
    });

    it('lists the reading as billable for last month (a full month)', async () => {
      const { status, body } = await api('GET', '/bills/billable', { token: admin });
      assert.equal(status, 200, body.message);
      const row = body.data.find((r) => r.id === readingId);
      assert.ok(row, 'the new reading is waiting for a bill');
      assert.equal(row.full_month, true);
      assert.equal(row.due_date, await tenDaysFromToday());
      assert.equal(body.meta.due_date, await tenDaysFromToday());
    });

    it('previews the same amount the database calculates', async () => {
      const { status, body } = await api('POST', '/bills/preview', { token: admin, body: { reading_id: readingId } });
      assert.equal(status, 200, body.message);
      const { rows } = await sql("SELECT total_amount FROM calculate_bill_amount('Residential', 'Single Phase', 250)");
      assert.equal(Number(body.data.total_amount), Number(rows[0].total_amount));
      assert.equal(Number(body.data.unit_rate), 9.1); // 250 kWh is in the 201-300 band
      assert.equal(body.data.billing_period_start.slice(8, 10), '01');
      assert.equal(body.data.due_date, await tenDaysFromToday());
    });

    it('generates the bill as Unpaid, due 10 days from today', async () => {
      const { status, body } = await api('POST', '/bills/generate', { token: admin, body: { reading_id: readingId } });
      assert.equal(status, 201, body.message);
      assert.equal(body.data.status, 'Unpaid');
      assert.equal(body.data.due_date, await tenDaysFromToday());
      billId = body.data.id;
    });

    it('refuses a second bill for the same reading', async () => {
      const { status } = await api('POST', '/bills/generate', { token: admin, body: { reading_id: readingId } });
      assert.ok([400, 409].includes(status), `got ${status}`);
    });

    it('marks the bill paid (the database trigger sets the status)', async () => {
      const { status, body } = await api('POST', `/bills/${billId}/mark-paid`, { token: admin, body: { method: 'Cash' } });
      assert.equal(status, 200, body?.message);
      const bill = await api('GET', `/bills/${billId}`, { token: admin });
      assert.equal(bill.body.data.status, 'Paid');
    });

    it('marks it unpaid again by removing the payment', async () => {
      const { status } = await api('POST', `/bills/${billId}/mark-unpaid`, { token: admin });
      assert.equal(status, 200);
      const bill = await api('GET', `/bills/${billId}`, { token: admin });
      assert.notEqual(bill.body.data.status, 'Paid');
    });

    it('will not delete a customer who has bills (409, offers Inactive)', async () => {
      const { status } = await api('DELETE', `/customers/${customerId}`, { token: admin });
      assert.equal(status, 409);
    });
  });

  // ---------------------------------------------------------------------
  // Shared by the part-month and penalty tests below
  // ---------------------------------------------------------------------
  const firstOfMonth = `${dayFromNow(0).slice(0, 8)}01`;
  const [year, month] = firstOfMonth.split('-').map(Number);
  const fifteenthOfLastMonth = new Date(Date.UTC(year, month - 2, 15)).toISOString().slice(0, 10);
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

  async function addCustomer(fullName) {
    const { status, body } = await api('POST', '/customers', {
      token: admin,
      body: {
        full_name: fullName,
        phone: '+8801712345678',
        email: 'penalty.check@example.org',
        address: 'House 9, Road 4, Uttara, Dhaka',
        customer_type: 'Residential',
      },
    });
    assert.equal(status, 201, body.message);
    return body.data.id;
  }

  async function addConnection(customerId) {
    const { status, body } = await api('POST', '/connections', {
      token: admin,
      body: { customer_id: customerId, connection_type: 'Single Phase', installation_date: dayFromNow(-90) },
    });
    assert.equal(status, 201, body.message);
    return body.data.id;
  }

  async function addReading(connectionId, readingDate, current, previous) {
    const { status, body } = await api('POST', '/readings', {
      token: admin,
      body: {
        connection_id: connectionId,
        current_reading: current,
        reading_date: readingDate,
        ...(previous === undefined ? {} : { previous_reading: previous }),
      },
    });
    assert.equal(status, 201, body.message);
    return body.data.id;
  }

  describe('readings that are not a full month (part-month bills)', () => {
    let firstReading; // the 15th of last month: the connection's first reading
    let secondReading; // the 1st of this month: the 15th .. the end of last month

    before(async () => {
      const connectionId = await addConnection(await addCustomer('Part Month Customer'));
      firstReading = await addReading(connectionId, fifteenthOfLastMonth, 560, 500);
      secondReading = await addReading(connectionId, firstOfMonth, 620);
    });

    it('lists the reading as waiting, marked as not a full month, with its days', async () => {
      const { status, body } = await api('GET', '/bills/billable', { token: admin });
      assert.equal(status, 200, body.message);
      const second = body.data.find((r) => r.id === secondReading);
      assert.ok(second, 'the reading is waiting for a bill');
      assert.equal(second.full_month, false);
      assert.equal(second.period_start, fifteenthOfLastMonth);
      assert.equal(second.days, daysBetween(fifteenthOfLastMonth, firstOfMonth));
    });

    it('still refuses a part month unless the admin asks for it', async () => {
      const { status, body } = await api('POST', '/bills/preview', { token: admin, body: { reading_id: secondReading } });
      assert.equal(status, 400);
      assert.equal(body.code, 'NOT_FULL_MONTH');
      assert.match(body.message, /part month/i);
    });

    it('prices a part month: fixed charge for the days, band chosen for a 30-day month', async () => {
      const { status, body } = await api('POST', '/bills/preview', {
        token: admin,
        body: { reading_id: secondReading, part_month: true },
      });
      assert.equal(status, 200, body.message);
      const days = daysBetween(fifteenthOfLastMonth, firstOfMonth);
      assert.equal(body.data.billing_period_start, fifteenthOfLastMonth);
      assert.equal(body.data.days, days);
      assert.equal(body.data.part_month, true);
      assert.match(body.data.notes, /part month/i);

      const full = await sql("SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 60)");
      assert.equal(Number(body.data.fixed_charge), Math.round((Number(full.rows[0].fixed_charge) * days * 100) / 30) / 100);
      // 60 kWh in about 16 days is about 113 kWh a month: the 76-200 band (8.50), not the band of 60 kWh
      assert.equal(Number(body.data.unit_rate), 8.5);
      assert.equal(Number(body.data.variable_charge), 60 * 8.5);
      const part = await sql("SELECT * FROM calculate_part_month_bill('Residential', 'Single Phase', 60, $1::date, $2::date)", [
        body.data.billing_period_start,
        body.data.billing_period_end,
      ]);
      assert.equal(Number(body.data.total_amount), Number(part.rows[0].total_amount));
    });

    /** POST /bills/generate answers NOT_LAST_MONTH and saves nothing, also when a part month is asked for. */
    async function refusesToSave(readingId, connectionId) {
      for (const partMonth of [false, true]) {
        const { status, body } = await api('POST', '/bills/generate', {
          token: admin,
          body: { reading_id: readingId, part_month: partMonth },
        });
        assert.equal(status, 400);
        assert.equal(body.code, 'NOT_LAST_MONTH');
      }
      const { rows } = await sql('SELECT COUNT(*)::int AS n FROM bills WHERE connection_id = $1', [connectionId]);
      assert.equal(rows[0].n, 0);
    }

    it('refuses a bill for a month before last month (only last month can be billed)', async () => {
      const connectionId = await addConnection(await addCustomer('Old Month Customer'));
      // a reading on the 1st of last month: its bill would be for the month before last month
      const firstOfLastMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
      const oldReading = await addReading(connectionId, firstOfLastMonth, 1100, 1000);
      const { status, body } = await api('POST', '/bills/preview', { token: admin, body: { reading_id: oldReading } });
      assert.equal(status, 400);
      assert.equal(body.code, 'NOT_LAST_MONTH');
      assert.match(body.message, /last month only/);
      await refusesToSave(oldReading, connectionId);
    });

    it('refuses a bill for this month (it is billed next month)', async () => {
      const connectionId = await addConnection(await addCustomer('Too Early Customer'));
      // a reading on the 2nd of this month: its last day, the 1st, is in this month
      const earlyReading = await addReading(connectionId, firstOfMonth, 1080, 1000);
      await sql('UPDATE meter_readings SET reading_date = $2::date + 1 WHERE id = $1', [earlyReading, firstOfMonth]);
      await refusesToSave(earlyReading, connectionId);
    });

    it('tells the page which month can be billed (last month)', async () => {
      const { status, body } = await api('GET', '/bills/billable', { token: admin });
      assert.equal(status, 200, body.message);
      assert.equal(body.meta.bill_month, new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10));
    });

    it('puts last month first, so newer readings of this month never push it off the page', async () => {
      // a newer reading: taken on the 2nd of this month, so its bill month is this month (cannot be billed yet)
      const connectionId = await addConnection(await addCustomer('This Month Customer'));
      const newerReading = await addReading(connectionId, firstOfMonth, 1080, 1000);
      await sql("UPDATE meter_readings SET reading_date = $2::date + 1 WHERE id = $1", [newerReading, firstOfMonth]);

      const all = await api('GET', '/bills/billable', { token: admin });
      const newer = all.body.data.find((r) => r.id === newerReading);
      assert.equal(newer?.bill_month, firstOfMonth, 'the newer reading waits for a bill for this month');

      const { status, body } = await api('GET', '/bills/billable?limit=1', { token: admin });
      assert.equal(status, 200, body.message);
      assert.equal(body.data[0].bill_month, body.meta.bill_month);
    });

    it('bills both readings back to back, so no units are lost', async () => {
      const second = await api('POST', '/bills/generate', { token: admin, body: { reading_id: secondReading, part_month: true } });
      assert.equal(second.status, 201, second.body.message);
      assert.equal(second.body.data.due_date, await tenDaysFromToday()); // a part month is due in 10 days too
      const first = await api('POST', '/bills/generate', { token: admin, body: { reading_id: firstReading, part_month: true } });
      assert.equal(first.status, 201, first.body.message);
      assert.equal(daysBetween(first.body.data.billing_period_end, second.body.data.billing_period_start), 1);
      assert.equal(Number(first.body.data.consumption) + Number(second.body.data.consumption), 120);
    });
  });

  describe('penalties', () => {
    const run = Date.now(); // makes the numbers below new each time the tests run on the same database
    let customerId;

    before(async () => {
      customerId = await addCustomer('Penalty Customer');
    });

    /** A new bill for last month whose due date has passed (no penalty yet). */
    async function lateBill() {
      const connectionId = await addConnection(customerId);
      const readingId = await addReading(connectionId, firstOfMonth, 1150, 1000);
      const { status, body } = await api('POST', '/bills/generate', { token: admin, body: { reading_id: readingId } });
      assert.equal(status, 201, body.message);
      await sql('UPDATE bills SET due_date = CURRENT_DATE - 1 WHERE id = $1', [body.data.id]);
      return body.data.id;
    }

    const penaltyMessages = async (billId) =>
      (await sql("SELECT COUNT(*)::int AS n FROM notifications WHERE ref_id = $1 AND title LIKE 'Penalty on %'", [billId]))
        .rows[0].n;
    const notice = async (billId) =>
      (await sql("SELECT * FROM penalty_notices WHERE bill_id = $1 AND kind = 'Penalty'", [billId])).rows[0];
    const check = async () => {
      const { status, body } = await api('POST', '/penalties/check', { token: admin });
      assert.equal(status, 200, body?.message);
      return body.data;
    };

    it('tells the customer about a new penalty once, however often the check runs', async () => {
      const billId = await lateBill();
      await check();
      assert.equal(await penaltyMessages(billId), 1);
      const saved = await notice(billId);
      assert.ok(saved?.done_at, 'the notice is finished');
      assert.equal(saved.skipped, false);
      await check();
      assert.equal(await penaltyMessages(billId), 1);
    });

    it('does not tell the customer about a waived penalty', async () => {
      const billId = await lateBill();
      await sql('SELECT check_overdue_bills()');
      const waived = await api('POST', `/bills/${billId}/waive-late-fee`, { token: admin, body: { reason: 'First time late' } });
      assert.equal(waived.status, 200, waived.body?.message);
      await check();
      assert.equal(await penaltyMessages(billId), 0);
      assert.equal(await notice(billId), undefined);
    });

    it('does not ask the customer to pay a bill that is already paid', async () => {
      const billId = await lateBill();
      await sql('SELECT check_overdue_bills()');
      const paid = await api('POST', `/bills/${billId}/mark-paid`, { token: admin, body: { method: 'Cash' } });
      assert.equal(paid.status, 200, paid.body?.message);
      await check();
      assert.equal(await penaltyMessages(billId), 0);
    });

    it('never emails penalties that existed before the notices were installed (file 15 can run again safely)', async () => {
      const oldBill = await lateBill();
      const newBill = await lateBill();
      await sql('SELECT check_overdue_bills()');
      // oldBill's penalty was added before file 15 installed the notices
      await sql(
        `UPDATE bill_adjustments SET created_at = (SELECT notices_since FROM penalty_settings WHERE id = 1) - INTERVAL '1 day'
         WHERE bill_id = $1 AND adjustment_type = 'Penalty'`,
        [oldBill]
      );
      await sql('SELECT mark_existing_penalty_notices()'); // what file 15 does every time it runs
      const saved = await notice(oldBill);
      assert.equal(saved?.skipped, true);
      assert.ok(saved.done_at);
      assert.equal(await notice(newBill), undefined, 'a penalty added after the install is left for the email');

      await check();
      assert.equal(await penaltyMessages(oldBill), 0);
      assert.equal(await penaltyMessages(newBill), 1);
    });

    it('sends a notice again when the last try stopped half way', async () => {
      const billId = await lateBill();
      await sql('SELECT check_overdue_bills()');
      // A claim from an hour ago that never finished (the server stopped before the email)
      await sql(
        `INSERT INTO penalty_notices (customer_id, bill_id, kind, bill_month, created_at)
         VALUES ($1, $2, 'Penalty', date_trunc('month', CURRENT_DATE)::date, NOW() - INTERVAL '1 hour')`,
        [customerId, billId]
      );
      await check();
      assert.equal(await penaltyMessages(billId), 1);
      assert.ok((await notice(billId)).done_at);
    });

    it('does not send a notice that another check is sending right now', async () => {
      const billId = await lateBill();
      await sql('SELECT check_overdue_bills()');
      await sql(
        `INSERT INTO penalty_notices (customer_id, bill_id, kind, bill_month)
         VALUES ($1, $2, 'Penalty', date_trunc('month', CURRENT_DATE)::date)`,
        [customerId, billId]
      );
      await check();
      assert.equal(await penaltyMessages(billId), 0);
      assert.equal((await notice(billId)).done_at, null);
      await sql('DELETE FROM penalty_notices WHERE bill_id = $1', [billId]);
      await check(); // leaves nothing open for the next tests
    });

    /** The "Email" column of the Penalty page for one bill. */
    const shownNotice = async (billId) => {
      const { body } = await api('GET', '/penalties?limit=200', { token: admin });
      return body.data.bills.find((bill) => bill.id === billId).notice;
    };
    const tryAgainNow = (billId) =>
      sql("UPDATE penalty_notices SET next_try_at = NOW() - INTERVAL '1 minute' WHERE bill_id = $1", [billId]);

    it('tries a failed email again later, without a second inbox message', async () => {
      const billId = await lateBill();
      await withFakeBrevo(503, async (calls) => {
        const result = await check();
        assert.deepEqual(result, { penalties: 1, red_zone: 0, emails_sent: 0, emails_waiting: 1, emails_failed: 0 });
        assert.equal(calls.length, 1);
        await check(); // too early to try again
        assert.equal(calls.length, 1);
      });
      assert.equal((await notice(billId)).done_at, null);
      assert.equal(await penaltyMessages(billId), 1);
      assert.equal(await shownNotice(billId), 'Trying again');

      await tryAgainNow(billId);
      await withFakeBrevo(201, async (calls) => {
        const result = await check();
        assert.equal(result.emails_sent, 1);
        assert.deepEqual(calls, ['penalty.check@example.org']);
        await check();
        assert.equal(calls.length, 1, 'sent only once');
      });
      const saved = await notice(billId);
      assert.ok(saved.done_at);
      assert.equal(saved.emailed, true);
      assert.equal(await penaltyMessages(billId), 1);
      assert.equal(await shownNotice(billId), 'Sent');
    });

    it('gives up after the last try and says so', async () => {
      const billId = await lateBill();
      await withFakeBrevo(400, async (calls) => {
        for (let round = 1; round <= 8; round += 1) {
          await check();
          await tryAgainNow(billId);
        }
        assert.equal(calls.length, 6);
      });
      const saved = await notice(billId);
      assert.ok(saved.done_at);
      assert.equal(saved.emailed, false);
      assert.equal(await shownNotice(billId), 'Failed');

      // Once the bill is paid there is no reason left to contact the customer
      const paid = await api('POST', `/bills/${billId}/mark-paid`, { token: admin, body: { method: 'Cash' } });
      assert.equal(paid.status, 200, paid.body?.message);
      assert.equal(await shownNotice(billId), 'Not needed');
    });

    it('does not call an email failed when the bill was paid or the penalty waived before the next try', async () => {
      const paidBill = await lateBill();
      const waivedBill = await lateBill();
      await withFakeBrevo(503, check);
      assert.equal(await shownNotice(paidBill), 'Trying again');
      const paid = await api('POST', `/bills/${paidBill}/mark-paid`, { token: admin, body: { method: 'Cash' } });
      assert.equal(paid.status, 200, paid.body?.message);
      const waived = await api('POST', `/bills/${waivedBill}/waive-late-fee`, { token: admin, body: { reason: 'First time late' } });
      assert.equal(waived.status, 200, waived.body?.message);

      await tryAgainNow(paidBill);
      await tryAgainNow(waivedBill);
      await withFakeBrevo(201, async (calls) => {
        await check();
        assert.equal(calls.length, 0, 'nobody is emailed about a bill that is settled');
      });
      assert.equal(await shownNotice(paidBill), 'Not needed');
      assert.equal(await shownNotice(waivedBill), 'Not needed');
    });

    it('finishes at once when the customer has no real email address', async () => {
      const billId = await lateBill();
      await sql("UPDATE customers SET email = 'made.up@example.com' WHERE id = $1", [customerId]);
      try {
        await withFakeBrevo(201, async (calls) => {
          const result = await check();
          assert.deepEqual(result, { penalties: 1, red_zone: 0, emails_sent: 0, emails_waiting: 0, emails_failed: 0 });
          assert.equal(calls.length, 0);
        });
      } finally {
        await sql("UPDATE customers SET email = 'penalty.check@example.org' WHERE id = $1", [customerId]);
      }
      assert.ok((await notice(billId)).done_at);
      assert.equal(await shownNotice(billId), 'No email');
    });

    it('stops calling an email service that is down, but still fills every inbox', async () => {
      const bills = [];
      for (let n = 0; n < 5; n += 1) bills.push(await lateBill());
      await withFakeBrevo(503, async (calls) => {
        const result = await check();
        assert.equal(calls.length, 3);
        assert.deepEqual(result, { penalties: 5, red_zone: 0, emails_sent: 0, emails_waiting: 5, emails_failed: 0 });
      });
      for (const billId of bills) assert.equal(await penaltyMessages(billId), 1);
      const { rows } = await sql('SELECT SUM(failed_tries)::int AS tries FROM penalty_notices WHERE bill_id = ANY($1::uuid[])', [bills]);
      assert.equal(rows[0].tries, 3, 'only a real try counts');

      for (const billId of bills) await tryAgainNow(billId);
      await withFakeBrevo(201, async () => assert.equal((await check()).emails_sent, 5));
      for (const billId of bills) assert.equal(await penaltyMessages(billId), 1);
    });

    it('gives no penalty for an online payment made in time, unless the office rejects it', async () => {
      const billId = await lateBill();
      const payment = await sql(
        `INSERT INTO payments (payment_number, bill_id, amount, method, payment_date, reference, status)
         SELECT $2, id, total_amount, 'Mobile Banking', due_date, 'TRX-TEST', 'Pending' FROM bills WHERE id = $1
         RETURNING id`,
        [billId, `PAY-T-IN-TIME-${run}`]
      );
      await check();
      assert.equal(await penaltyMessages(billId), 0);
      const before = await api('GET', `/bills/${billId}`, { token: admin });
      assert.equal(Number(before.body.data.late_fee), 0);

      const rejected = await api('POST', `/bills/${billId}/payments/${payment.rows[0].id}/reject`, { token: admin, body: {} });
      assert.equal(rejected.status, 200, rejected.body?.message);
      assert.ok(Number(rejected.body.data.late_fee) > 0);
      await check();
      assert.equal(await penaltyMessages(billId), 1);
    });

    it('does not ask for money while a late online payment waits for the office', async () => {
      const billId = await lateBill();
      await sql('SELECT check_overdue_bills()');
      await sql(
        `INSERT INTO payments (payment_number, bill_id, amount, method, payment_date, reference, status)
         SELECT $2, bill_id, balance, 'Card', CURRENT_DATE, 'TRX-TEST', 'Pending' FROM bill_balance WHERE bill_id = $1`,
        [billId, `PAY-T-LATE-${run}`]
      );
      await check();
      assert.equal(await penaltyMessages(billId), 0);
      await sql("UPDATE payments SET status = 'Failed' WHERE bill_id = $1", [billId]);
      await check();
      assert.equal(await penaltyMessages(billId), 1);
    });

    it('sends one red zone notice per month, and tries a failed one again', async () => {
      const redCustomer = await addCustomer('Red Zone Customer');
      const connectionId = await addConnection(redCustomer);
      // 3 late months in a row, long ago
      for (const [n, start, end] of [
        [1, '2025-01-01', '2025-01-31'],
        [2, '2025-02-01', '2025-02-28'],
        [3, '2025-03-01', '2025-03-31'],
      ]) {
        await sql(
          `INSERT INTO bills (bill_number, connection_id, billing_period_start, billing_period_end, due_date, total_amount)
           VALUES ($1, $2, $3::date, $4::date, $4::date + 10, 1000)`,
          [`BILL-T-RED-${run}-${n}`, connectionId, start, end]
        );
      }
      const redMessages = async () =>
        (await sql("SELECT COUNT(*)::int AS n FROM notifications WHERE customer_id = $1 AND title = 'Red zone notice'", [redCustomer]))
          .rows[0].n;

      await withFakeBrevo(503, async () => {
        const result = await check();
        assert.equal(result.penalties, 3);
        assert.equal(result.red_zone, 1);
        assert.equal(result.emails_waiting, 4);
      });
      assert.equal(await redMessages(), 1);

      await sql("UPDATE penalty_notices SET next_try_at = NOW() - INTERVAL '1 minute' WHERE customer_id = $1", [redCustomer]);
      await withFakeBrevo(201, async (calls) => {
        assert.equal((await check()).emails_sent, 4);
        assert.equal((await check()).emails_sent, 0);
        assert.equal(calls.length, 4);
      });
      assert.equal(await redMessages(), 1);

      const page = await api('GET', '/penalties', { token: admin });
      assert.ok(page.body.data.red_zone.some((c) => c.customer_id === redCustomer && c.months_in_a_row === 3));
    });

    it('lists penalised bills one page at a time', async () => {
      const { status, body } = await api('GET', '/penalties?limit=1&page=1', { token: admin });
      assert.equal(status, 200, body.message);
      assert.ok(body.data.bills.length <= 1);
      assert.equal(body.data.bills_page.limit, 1);
      assert.equal(body.data.bills_page.page, 1);
      assert.ok(body.data.bills_page.total >= 1);
      const bad = await api('GET', '/penalties?limit=abc', { token: admin });
      assert.equal(bad.status, 400);
    });

    it('lists billable readings one page at a time', async () => {
      const { status, body } = await api('GET', '/bills/billable?limit=1', { token: admin });
      assert.equal(status, 200, body.message);
      assert.ok(body.data.length <= 1);
      assert.equal(body.meta.limit, 1);
      assert.equal(typeof body.meta.total, 'number');
    });

    it('refuses an empty penalty rate instead of switching penalties off', async () => {
      const before = await api('GET', '/penalties', { token: admin });
      const { status, body } = await api('PUT', '/penalties/settings', {
        token: admin,
        body: { rate_percent: null, red_zone_months: 3 },
      });
      assert.equal(status, 400);
      assert.match(body.message, /Penalty rate/);
      const { rows } = await sql('SELECT rate_percent FROM penalty_settings WHERE id = 1');
      assert.equal(Number(rows[0].rate_percent), Number(before.body.data.settings.rate_percent));
    });

    it('saves new penalty rules, and charges bills that are already late at the old rate', async () => {
      const before = await api('GET', '/penalties', { token: admin });
      const { rate_percent: oldRate, red_zone_months: oldMonths } = before.body.data.settings;
      const billId = await lateBill();
      const saved = await api('PUT', '/penalties/settings', { token: admin, body: { rate_percent: 7.5, red_zone_months: 4 } });
      try {
        assert.equal(saved.status, 200, saved.body?.message);
        const page = await api('GET', '/penalties', { token: admin });
        assert.equal(Number(page.body.data.settings.rate_percent), 7.5);
        assert.equal(page.body.data.settings.red_zone_months, 4);
        assert.ok(page.body.data.settings.updated_by_name);
        const bill = await api('GET', `/bills/${billId}`, { token: admin });
        assert.equal(Number(bill.body.data.penalty_percent), Number(oldRate));
      } finally {
        await api('PUT', '/penalties/settings', { token: admin, body: { rate_percent: oldRate, red_zone_months: oldMonths } });
      }
    });
  });
});
