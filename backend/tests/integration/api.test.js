// Integration tests for the API: login, roles, and the main billing flow end to end.
// They need a separate test database (DB_NAME ending in _test), see helpers.js.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN, CUSTOMER, skipReason, startApi, stopApi, api, sql, adminToken, customerToken, lastPrintedCode } from './helpers.js';

describe('API', { skip: skipReason }, () => {
  let admin;
  let customer;

  before(async () => {
    await startApi();
    admin = await adminToken();
    customer = await customerToken();
  });
  after(stopApi);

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

  describe('billing flow: customer -> connection -> reading -> bill -> paid', () => {
    let customerId;
    let connectionId;
    let readingId;
    let billId;
    const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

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
        body: { customer_id: customerId, connection_type: 'Single Phase', installation_date: day(-40) },
      });
      assert.equal(status, 201, body.message);
      connectionId = body.data.id;
    });

    it('saves a 250 kWh reading', async () => {
      const { status, body } = await api('POST', '/readings', {
        token: admin,
        body: { connection_id: connectionId, previous_reading: 1000, current_reading: 1250, reading_date: day(-1) },
      });
      assert.equal(status, 201, body.message);
      readingId = body.data.id;
    });

    it('refuses a reading lower than the last one', async () => {
      const { status } = await api('POST', '/readings', {
        token: admin,
        body: { connection_id: connectionId, current_reading: 1200, reading_date: day(0) },
      });
      assert.equal(status, 400);
    });

    it('previews the same amount the database calculates', async () => {
      const { status, body } = await api('POST', '/bills/preview', { token: admin, body: { reading_id: readingId } });
      assert.equal(status, 200, body.message);
      const { rows } = await sql("SELECT total_amount FROM calculate_bill_amount('Residential', 'Single Phase', 250)");
      assert.equal(Number(body.data.total_amount), Number(rows[0].total_amount));
    });

    it('generates the bill as Unpaid', async () => {
      const { status, body } = await api('POST', '/bills/generate', { token: admin, body: { reading_id: readingId } });
      assert.equal(status, 201, body.message);
      assert.equal(body.data.status, 'Unpaid');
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
});
