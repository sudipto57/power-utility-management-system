# 3. API reference

Base URL: `http://localhost:5000/api`

- Send JSON bodies with the header `Content-Type: application/json`.
- Protected endpoints need `Authorization: Bearer <token>` (the token comes from **POST /auth/login**).
- Success → `{ "data": ... }`. Error → `{ "message": "..." }` (+ sometimes `"code"`).

| Status | Meaning |
| --- | --- |
| 200 / 201 | OK / created |
| 400 | Something in the request is wrong (the message says what) |
| 401 | Not logged in, or the token expired |
| 403 | Logged in, but your role is not allowed |
| 404 | Not found (also used when a customer asks for someone else's bill) |
| 409 | Conflict: duplicate value, already paid, already billed, customer has bills |
| 500 | Server problem: look at the backend terminal |

## Health

| Method | URL | Who | What |
| --- | --- | --- | --- |
| GET | `/health` | everyone | API + database check |
| GET | `/admin/ping` | admin | `{ "message": "Hello <name>" }`: a quick "am I logged in as an admin?" test |

## Auth (features 1, 2)

| Method | URL | Who | Body / query | Answer |
| --- | --- | --- | --- | --- |
| POST | `/auth/login` | everyone | `{ "login": "PUMSadmin", "password": "<staff password>", "role": "admin" }` (email or username; `role` = `admin` or `customer`, optional) | `{ token, user }` (no code needed). **Login lock (29 Nov 2026):** after **3 wrong passwords within 2 minutes** the 401 message says the next login needs a code, and a customer who then types the right password gets `{ needs_code: true, locked: true, email: "s*****8@gmail.com", expires_at, email_sent }` and a 4-digit code is emailed (like GitHub) - until that code is typed there is no other way in. **403 `EMAIL_NOT_CONFIRMED`** for a customer who has not confirmed the sign up email yet |
| POST | `/auth/verify-login` | customers | `{ "login": "email or username", "code": "1234" }` | `{ token, user }` (step 2 of a locked customer login; the lock is over). A password reset also ends the lock |
| GET | `/auth/countries` | everyone | | every country: `{ code: "BD", name, dial: "880", min, max, example }` (Bangladesh first) for the phone number box |
| POST | `/auth/signup` | everyone (creates **customers only**) | `{ "full_name", "email", "phone_country": "BD", "phone": "1712345678", "house"?, "area", "city", "customer_type": "Residential", "username", "password" }` (rules below) | `{ needs_confirmation: true, email, email_sent }` - a 4-digit code is emailed, no login yet. The address is saved as "house, area, city" |
| POST | `/auth/confirm-email` | everyone | `{ "login": "email or username", "code": "1234" }` | `{ token, user }` (email confirmed, logged in) |
| POST | `/auth/resend-code` | everyone | `{ "login" }` | always the same message (429 if asked again within a minute) |
| POST | `/auth/forgot-password` | everyone (customers) | `{ "login": "email, username or phone" }` | always the same message; the code goes to the account's email |
| POST | `/auth/reset-password` | everyone (customers) | `{ "login", "code", "password" }` | new password saved; every old login token stops working |
| GET | `/auth/me` | logged in | | the current user |

**Codes:** 4 digits, work for 15 minutes, used once, 5 wrong tries, stored only as a SHA-256 hash (table `account_codes`, purpose `login` / `confirm_email` / `reset_password`). Logging in again within a minute does not send a second email; the same code still works.
**Limits per visitor (IP):** login 20 / 15 min, sign up 10 / hour, typing a code 15 / 15 min, asking for an email 5 / 15 min → `429 "Too many tries"`.

**Sign-up rules** (also for `POST /customers` with a login and for new passwords; `utils/validate.js`):
- **Username:** 3 to 20 characters, only `a-z 0-9 . _`, starts and ends with a letter or number, no `..` / `__`, not a system word (`admin`, `support`, `root`, `api`, `login` ...). Saved in small letters.
- **Email:** before the `@` letters, numbers and `. _ - +` (no dot at the start / end, no `..`, up to 64); after the `@` words of letters, numbers and `-` (no `-` at the start / end of a word) and an ending of 2+ letters (`.com`, `.co.uk`); 254 characters at most.
- **Password:** 8 to 64 characters with a capital and a small letter, a number and a symbol (or a passphrase of 3+ words, 16+ characters); not containing the name, username, email or phone; no `password`, `qwerty`, `1234`, `abcd`, `aaaa`.
- **Phone:** saved with the country code (`+8801712345678`); the number must have the right length for its country (`utils/countries.js`). Bangladesh: a mobile number `+880 1XXX-XXXXXX` (013 to 019).

**Role Based Login:** when `role` is sent, the account must have that role, otherwise the answer is `403` ("This is an admin account. Switch to the Admin tab to log in." or "This is a customer account. Switch to the Customer tab to log in.", with `code: "WRONG_TAB"`). Sign up always creates a `customer` login + customer profile; admin accounts are never created here.

## Bill estimator - public (no login)

| Method | URL | Query | Answer |
| --- | --- | --- | --- |
| GET | `/tariffs/estimate` | `customer_type` (Residential / Commercial), `connection_type` (Single Phase / Three Phase), `units` (0 - 100000) | `{ units, unit_rate, slabs: [{ slab_order, start_unit, end_unit, rate_per_unit, applies, units, amount }], fixed_charge, variable_charge, tax_amount, total_amount }` — every unit at the rate of the band it falls in (`applies`); totals from `calculate_bill_amount()` |
| POST | `/feedback` | `{ "rating": 1-5, "topic": "Website design" / "Bills and payments" / "Login and account" / "Service requests" / "New idea" / "Other", "message": "10-2000 chars", "name"?, "email"? }` (public, 5 per hour per visitor) | `201 { message }`; the message is emailed to `FEEDBACK_EMAIL` (or `EMAIL_FROM`), nothing is saved in the database. `503` if email is not set up |

## Dashboard (feature 3) - admin

| Method | URL | Answer |
| --- | --- | --- |
| GET | `/dashboard/stats` | totals (customers, active services, unpaid bills, open complaints, outstanding, collected this month, `pending_readings` sent by customers, `pending_payments` paid online), `monthly` (6 months billed vs collected), `bill_status` |
| GET | `/dashboard/recent-activity` | latest 10 bills, payments, requests, readings, customers |

## Customers (features 4, 5, 14) - admin

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/customers` | `?search=&status=Active&type=Residential` | search: number, name, phone, email, address |
| GET | `/customers/:id` | | profile + connections + bills + requests |
| POST | `/customers` | `full_name, phone, email, address, customer_type, status` + optional `create_login: true, username, password` | number CUST-### is generated |
| PUT | `/customers/:id` | any of the fields above | send only what changes; the linked login is kept in sync |
| DELETE | `/customers/:id` | | **409 `HAS_BILLS`** if the customer has bills → set status Inactive instead |
| PUT | `/customers/:id/photo` | `{ "photo": "data:image/jpeg;base64,..." }` | profile picture (27 Nov 2026): JPG, PNG or WebP, 300 KB at most, the first bytes are checked; answer `{ photo }`. The website lets the user pick a file of up to 2 MB, then the crop window sends a 320 × 320 JPEG (about 30-80 KB) (29 Nov 2026). `GET /customers/:id` has `photo` (a data URL, or `null`) |
| DELETE | `/customers/:id/photo` | | removes the picture (`{ photo: null }`) |
| GET | `/customers/:id/photo` | | `{ photo }` (data URL or `null`). The list (`GET /customers`) has `photo_updated_at` (`null` = no picture), so the customer list loads only the pictures that exist (29 Nov 2026) |
| DELETE | `/customers/:id/permanent` | `{ "confirm": "CUST-207" }` (the customer number) | **Delete permanently** (25 Nov 2026): removes the customer with the login, meters, readings, bills, payments, late fees, requests, inbox messages and their activity-log history; keeps only the number in `deleted_customers`, and the customer also leaves `database/04_sample_data.sql`. **400** if the number does not match |
| GET | `/customers/sql-file` | | website sign-ups vs. the private copy `database/private/website_customers.sql` (git-ignored, never in GitHub): `file`, `customers_in_database`, `customers_in_file`, `waiting`, `last_saved`, `computer`, `found` (project folder on this server), `auto_save`. On Render the numbers come from the last laptop copy (`sql_file_saves`) |
| POST | `/customers/sql-file` | | **Save now** (laptop only): copies every customer after CUST-200 (with login and meters) into `database/private/website_customers.sql` (`04_sample_data.sql` keeps only the made-up people) and answers with the same status as the GET; **409** on a server without the project folder (Render) or when `SAVE_CUSTOMERS_TO_SQL_FILE=false` |

## Connections & meters (features 6, 7, 14) - admin

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/connections` | `?search=&status=&type=&customer_id=` | includes last reading |
| GET | `/connections/:id` | | + readings + bills + `replacements` (meter replacement history) |
| POST | `/connections` | `customer_id, meter_number (empty = auto MET-####), connection_type, installation_date, status, notes` | |
| PUT | `/connections/:id` | any of `meter_number, connection_type, installation_date, status, notes` | |
| GET | `/connections/:id/last-reading` | | `{ previous_reading, last_reading_date, is_first_reading }` (after a meter replacement: the new meter's start reading) |
| POST | `/connections/:id/replace-meter` | `new_meter_number` (empty = auto MET-####), `old_meter_final_reading`, `new_meter_start_reading` (default 0), `replaced_on`, `reason` | **New (file 11).** Saves the old meter's final reading, keeps the history, puts the new number on the connection (`replace_meter()`). **400** if the date is not after the last reading or the final reading is too low |

## Meter readings (feature 8) - admin

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/readings` | `?connection_id=&search=&billed=yes|no&status=Pending` | `billed=no` = waiting for a bill; `status=Pending` = readings customers sent (`recorded_by_role: customer`) |
| POST | `/readings` | `connection_id, current_reading, reading_date, notes` (+ `previous_reading` only for a meter's first reading) | previous = last verified reading; date must be after it and not in the future; connection must be Active; **409** if a customer reading for that day is waiting |
| GET | `/readings/unusual` | `?alert=Very high\|Very low` | **New (file 11).** Usage alerts: use per day more than 2× or less than ⅓ of the meter's last 3 readings (view `unusual_readings`), with the bill if there is one |
| POST | `/readings/:id/verify` | | a customer's Pending reading → Verified (previous = last verified reading), can be billed now; inbox message to the customer; **409** if not Pending, **400** if a newer reading is verified or the number is lower |
| POST | `/readings/:id/reject` | `{ "note" }` (optional, shown to the customer) | Pending → Rejected (never billed); inbox message to the customer |

## Bills & payments (features 9, 10, 11, 14) - admin

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/bills` | `?search=&status=Overdue&customer_id=&waiting=yes` | runs `check_overdue_bills()` first; `waiting=yes` = a customer paid online and staff must confirm; every bill has `waiting_payments` |
| GET | `/bills/:id` | | + reading, payments, adjustments, `late_fee` (the penalty), `penalty_percent`, `waived`, `amount_due`, paid amount, balance (from the view `bill_balance`), `unit_rate` (the band rate of every unit), `waiting_payments` |
| GET | `/bills/billable?page=&limit=` | | **New (9 Dec 2026).** Verified readings without a bill, last month first (the only month that can be billed), then newest first: `period_start`, `period_end`, `days`, `bill_month`, `due_date` and `full_month` (1st to the last day of one month). One page at a time: `limit` 500 by default, at most 1,000; the answer has `meta: { page, limit, total, bill_month, due_date }`: `bill_month` is the only month that can be billed now (last month), `due_date` is 10 days from today |
| POST | `/bills/preview` | `{ "reading_id": "...", "part_month": false }` | calculates, saves nothing: amounts, `unit_rate`, billing period, `days`, `part_month`, `due_date`. **400** `NOT_LAST_MONTH` when the reading is not for last month (10 Dec 2026), **400** `NOT_FULL_MONTH` when the period is not one full month and `part_month` is not `true` |
| POST | `/bills/generate` | `{ "reading_id": "...", "part_month": false }` | one full month, or a **part-month** bill when `part_month` is `true` (fixed charge × days / 30, band chosen for the units of a 30-day month: `calculate_part_month_bill()`), so no units are lost. **Last month only** (400 `NOT_LAST_MONTH`). Due **10 days from the day the bill is made**; **409** if already billed |
| POST | `/bills/:id/mark-paid` | `{ "method": "Cash", "reference": "", "payment_date": "" }` (all optional) | records a payment for the balance (late fee included) → status Paid; **409** if already paid, or while an online payment waits |
| POST | `/bills/:id/mark-unpaid` | | deletes the Completed payments → Unpaid / Overdue (Failed ones stay as history) |
| POST | `/bills/:id/waive-late-fee` | `{ "reason": "..." }` | **New (file 11).** Cancels the penalty (late fee; a `Waiver` row in `bill_adjustments`). **409** if the bill has no penalty or it is already waived |
| POST | `/bills/:id/payments/:paymentId/confirm` | | an online payment (Pending) → Completed; the trigger marks the bill Paid; inbox message with the receipt link |
| POST | `/bills/:id/payments/:paymentId/reject` | `{ "note" }` (optional) | Pending → Failed (money not received); the bill stays unpaid; inbox message to the customer |
| POST | `/bills/send-reminders` | | inbox message (+ email when the customer has one) for every bill overdue or due in the next 3 days; one reminder per bill every 3 days. Answer `{ reminded, emailed }` |
| POST | `/bills/generate` (also) | | adds a "New bill" inbox message for the customer |

## Penalty (9 Dec 2026) - admin

A bill not paid by its due date gets a penalty: `rate_percent` % of the bill amount (`penalty_settings`, file 15).

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/penalties?page=&limit=` | | runs `check_overdue_bills()` first. `{ settings: { rate_percent, red_zone_months }, totals, bills (ONE PAGE of bills with a penalty, newest first, + notice: Sent / Trying again / Failed / Not needed / No email / Earlier / null = not yet), bills_page: { page, limit, total }, red_zone (the 100 worst customers) }`. `limit` 50 by default, at most 200 |
| PUT | `/penalties/settings` | `{ "rate_percent": 5, "red_zone_months": 3 }` | rate 0 to 50 (0 = no penalties: bills that become late while it is 0 never get one), red zone 2 to 12 months. An empty or missing rate is refused (**400**), it never becomes 0. A new rate is used for the next penalties only: bills that are already late get the old rate first |
| POST | `/penalties/check` | | adds the penalties that are due and sends the emails + inbox messages (each one only once, `penalty_notices`) for bills that still have money to pay. Penalties from before `15` was installed are never emailed. A send that stopped half way is tried again after 15 minutes; an email that the email service did not take is tried again later, 6 tries in about 3 days. After 3 failed emails in a row a check sends no more emails (the inbox messages are still saved). Answer `{ penalties, red_zone, emails_sent, emails_waiting, emails_failed }`: the notices it worked on, and what happened to their emails (waiting = tried again later, failed = given up). The backend also does this when it starts and every 30 minutes |

## Complaint management (feature 13) - admin

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/requests` | `?search=&status=&priority=&category=` | open + urgent first |
| GET | `/requests/staff` | | admin users for the "Assigned to" list |
| GET | `/requests/:id` | | + comments |
| PATCH | `/requests/:id/status` | `status` + optional `priority, assigned_to, resolution_notes` | Resolved needs a resolution note; adds a "Status changed" comment |
| POST | `/requests/:id/comments` | `{ "comment": "..." }` | inbox message to the customer (a status change sends one too) |

## Reports (feature 15) - admin

| Method | URL | Answer |
| --- | --- | --- |
| GET | `/reports/customers` | by type, by status, connections by type, top 5 customers (view) |
| GET | `/reports/bills` | totals, billed per month, by status |
| GET | `/reports/payments` | totals, collected per month, by method, latest 10 |
| GET | `/customers/:id/statement` | **New (file 11).** Account statement: `{ customer, lines, total_charged, total_paid, balance }`; each line has date, type (Bill / Late fee / Late fee waived / Payment), reference, debit, credit and the running balance (view `customer_statement`) |

## Activity log and outage notices (file 11)

| Method | URL | Who | Body / query | Notes |
| --- | --- | --- | --- | --- |
| GET | `/activity` | admin | `?table=bills&action=UPDATE&search=BILL-2026-013&limit=200` (limit 1-500) | Who changed what and when (table `audit_log`, filled by the trigger `log_change()`). `search` = a bill / customer / meter / payment / request number, or the name of who made the change |
| GET | `/outages/current` | logged in | | Outage notices that have not ended yet (state `Planned` or `Happening now`), for the news strip |
| GET | `/outages` | admin | | Every notice, with state `Planned` / `Happening now` / `Ended` |
| POST | `/outages` | admin | `{ "title", "area", "starts_at", "ends_at", "details" }` (times as ISO, e.g. `2026-11-25T04:00:00.000Z`) | **400** if the end is not after the start |
| PUT | `/outages/:id` | admin | same as POST | |
| DELETE | `/outages/:id` | admin | | |

## Customer portal (features 3, 5, 10, 11, 12) - customer

Every query uses the customer id inside the login token, so a customer only ever sees their own data.

| Method | URL | Body | Answer |
| --- | --- | --- | --- |
| GET | `/my/profile` | | profile + connections + `photo` (data URL or `null`) |
| GET | `/my/dashboard` | | amount due, overdue, open requests, latest bill, kWh per month, `alerts` (overdue / due in 3 days / new since the last login / office replies / payment being checked: `{ tone, text, link, amount }`) `penalty` (`unpaid_penalty_bills`, `unpaid_penalty_amount`, `months_in_a_row`, `red_zone`: the red chips on My Dashboard) and `notices`: outage notices for the customer's area (the first place of the notice area is in their address, or the area is *All areas*) |
| GET | `/my/bills` | `?status=` | own bills |
| GET | `/my/bills/:id` | | one own bill (404 for other people's bills) |
| GET | `/my/statement` | | own account statement (same shape as `/customers/:id/statement`) |
| GET | `/my/requests` | | own requests |
| GET | `/my/requests/:id` | | one own request + updates |
| POST | `/my/requests` | `{ "category": "Power Outage", "priority": "High", "description": "..." }` | new request (Pending) |
| POST | `/my/requests/:id/comments` | `{ "comment": "..." }` | reply to the office; **400** when the request is Resolved or Cancelled |
| GET | `/my/usage` | | per meter: `official_reading`, `own_reading` (Pending), `units_so_far`, `days_so_far`, `projected_units` (30 days), `projected_bill` (from `calculate_bill_amount()`), `last_month_units`, `slabs`, `warning` (price band warning), last 12 `readings` |
| POST | `/my/readings` | `{ "connection_id", "current_reading", "reading_date" (optional, default today) }` | own meter reading, saved as **Pending** until staff verify it; the same day again replaces the own Pending one (200); **400** lower than the official reading, **404** another customer's meter |
| POST | `/my/bills/:id/pay` | `{ "method": "Mobile Banking" \| "Card", "reference": "TRX8K2M4P9" }` | **Pay now (demo):** the full balance as a Pending payment (no card number is ever sent); **409** if one already waits or the bill is paid |
| GET | `/my/payments` | | every payment for own bills (Pending / Completed / Failed) |
| GET | `/my/payments/:id` | | one own payment (the receipt page) |
| GET | `/my/notifications` | | inbox: newest 30 `items` + `unread` count |
| POST | `/my/notifications/:id/read` | | marks one message read (`:id` = `all` marks every message); answers like GET |
| PUT | `/my/profile` | `{ "full_name", "address" }` | saved straight away (email / phone / type here → 400) |
| GET | `/my/photo` | | `{ "photo" }` (or `null`): my profile picture for the top bar |
| PUT | `/my/photo` | `{ "photo": "data:image/jpeg;base64,..." }` | my own profile picture (same rules as the admin one) |
| DELETE | `/my/photo` | | removes my picture |
| GET | `/my/change-requests` | | own profile change requests + the office's answer |
| POST | `/my/change-requests` | `{ "field": "email" \| "phone" \| "customer_type" \| "connection_type", "new_value", "connection_id" (only for connection_type), "reason" }` | new request (Pending); 409 if one is already waiting for the same thing |

## Support (25 Nov 2026) - the Support form on the first page

| Method | URL | Who | Body / query | Answer |
| --- | --- | --- | --- | --- |
| POST | `/support` | everyone (5 an hour per visitor) | `{ "name", "email", "category": "Billing" / "Meter or reading" / "Power outage" / "Account or login" / "Website problem" / "Other", "subject", "message" (20+ chars), "attachment"?: { "name", "type": "image/png" / "image/jpeg" / "application/pdf", "data": "<base64>" } }` (file up to 2 MB, checked by its first bytes) | `201 { ticket_number: "SUP-2026-001", email }`: saved as **Open** at once (no email code since 29 Nov 2026), emailed (with the file) to `SUPPORT_EMAIL` (pums.admins@gmail.com) and a copy goes to the sender |
| GET | `/support` | admin | `?status=Open` / `In Progress` / `Solved` `&search=` | tickets (never the old Unverified ones from the time a code was needed), the unsolved first |
| GET | `/support/:id` | admin | | one ticket (`attachment_name`, `attachment_size`) |
| GET | `/support/:id/attachment` | admin | | the attached file itself |
| PUT | `/support/:id` | admin | `{ "category"?, "subject"?, "message"?, "status"?, "admin_reply"? }` | edit / approve (`In Progress`) / solve. Changing to **Solved** needs `admin_reply`, which is emailed to the sender at once (`email_sent` in the answer) |

## Profile change requests - admin

| Method | URL | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/change-requests` | `?status=Pending` (or Approved / Rejected) | waiting ones first |
| POST | `/change-requests/:id/approve` | `{ "note" }` (optional) | makes the change + marks Approved (one transaction), emails the customer |
| POST | `/change-requests/:id/reject` | `{ "note" }` (optional, shown to the customer) | marks Rejected, emails the customer |

**Emails:** a new bill (`POST /bills/generate`, answer has `email_sent`), due reminders, codes and change answers are emailed through Brevo. Without `BREVO_API_KEY` they are printed in the backend terminal.

## Allowed values

| Field | Values |
| --- | --- |
| customer_type | Residential, Commercial |
| customer / login status | Active, Inactive |
| connection_type | Single Phase, Three Phase |
| connection status | Active, Inactive, Disconnected |
| bill status | Unpaid, Partially Paid, Paid, Overdue |
| payment method | Cash, Bank Transfer, Mobile Banking, Cheque, Card, Other (Pay now: Mobile Banking, Card) |
| payment status | Pending (paid online, waiting), Completed, Failed (not received), Refunded |
| reading status | Pending (sent by the customer), Verified, Rejected |
| outage notice state (worked out, not stored) | Planned, Happening now, Ended |
| support ticket status | Open, In Progress, Solved |
| request category | Power Outage, Meter Issue, Connection Issue, Billing Inquiry, General Complaint, New Connection Request, Disconnection Request |
| request priority | Low, Medium, High, Critical |
| request status | Pending, In Progress, Resolved, Cancelled |
