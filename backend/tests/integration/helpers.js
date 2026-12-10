// Shared helpers for the integration tests (they need a real, separate PostgreSQL test database).
//
// SAFETY: these tests write to the database (logins, bills, payments). They only run when
// DB_NAME ends with "_test" (for example power_utility_test), so they can never touch the
// team's Supabase or the live database by mistake. See docs/06_testing_report.md.
import bcrypt from 'bcryptjs';

process.env.SAVE_CUSTOMERS_TO_SQL_FILE = 'false'; // never write database/private/ from a test
process.env.BREVO_API_KEY = ''; // never send real emails: codes are printed instead (we read them below)

const { default: env } = await import('../../src/config/env.js');
const { today } = await import('../../src/utils/validate.js');

export const isTestDatabase = env.db.database.endsWith('_test');
export const skipReason = isTestDatabase
  ? false
  : `DB_NAME is "${env.db.database}": integration tests run only on a database whose name ends with _test`;

export const ADMIN = { login: 'PUMSadmin', password: 'Test#Staff2026' };
export const CUSTOMER = { login: 'sumaiya.khanam', password: 'customer123' };

let server;
let baseUrl;
let db;
const printed = []; // every console.log line, so we can read a 4-digit code from the "email"

/** Starts the API on a free port, sets a known staff password in the TEST database. */
const originalLog = console.log;

export async function startApi() {
  console.log = (...args) => printed.push(args.join(' ')); // keep the output quiet and catch the printed emails
  db = await import('../../src/config/db.js');
  const hash = await bcrypt.hash(ADMIN.password, 10);
  await db.query('UPDATE users SET password_hash = $1, status = $2 WHERE LOWER(username) = LOWER($3)', [hash, 'Active', ADMIN.login]);
  // A login lock left from an earlier run would ask for a code
  await db.query(
    "DELETE FROM account_codes WHERE purpose = 'login' AND user_id = (SELECT id FROM users WHERE LOWER(username) = LOWER($1))",
    [CUSTOMER.login]
  );
  const { default: app } = await import('../../src/app.js');
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
}

export async function stopApi() {
  await new Promise((resolve) => server?.close(resolve));
  await db?.default.end();
  console.log = originalLog;
}

/** Runs one SQL query on the test database. */
export const sql = (text, params) => db.query(text, params);

/** A day in Bangladesh, the same day the backend uses: 0 = today, -1 = yesterday ... ('YYYY-MM-DD'). */
export const dayFromNow = (offset) => today(new Date(Date.now() + offset * 86400000));

/** Calls the API and returns { status, body }. */
export async function api(method, path, { token, body } = {}) {
  const response = await fetch(baseUrl + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

export async function adminToken() {
  const { status, body } = await api('POST', '/auth/login', { body: { ...ADMIN, role: 'admin' } });
  if (status !== 200) throw new Error(`Admin login failed: ${JSON.stringify(body)}`);
  return body.data.token;
}

/** Customer login (no code needed while the login is not locked). */
export async function customerToken() {
  const { status, body } = await api('POST', '/auth/login', { body: { ...CUSTOMER, role: 'customer' } });
  if (status !== 200 || !body.data.token) throw new Error(`Customer login failed: ${JSON.stringify(body)}`);
  return body.data.token;
}

/**
 * Runs work(calls) while the email service (Brevo) is a fake that answers with this HTTP status.
 * calls = the addresses that were tried. Nothing ever leaves the computer.
 */
export async function withFakeBrevo(status, work) {
  const realFetch = globalThis.fetch;
  const realEmail = { ...env.email };
  const calls = [];
  Object.assign(env.email, { brevoApiKey: 'fake-key-for-tests', from: 'sender@example.org' });
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith('https://api.brevo.com/')) return realFetch(url, options);
    calls.push(JSON.parse(options.body).to[0].email);
    return new Response('{}', { status });
  };
  try {
    return await work(calls);
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(env.email, realEmail);
  }
}

/** The last 4-digit code that was "emailed" (printed, not sent). */
export const lastPrintedCode = () => printed.join('\n').match(/code: (\d{4})/g)?.at(-1)?.slice(-4);
