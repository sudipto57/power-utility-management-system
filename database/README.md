# Database folder

PostgreSQL scripts for Sparkility. They work on **Supabase** and on a **local PostgreSQL** (pgAdmin 4).

**The original tables are exactly the team's schema.** No table or column was added, removed or renamed in them. Only functions, views, rules (constraints), indexes and sample data were fixed.
For the account features the team asked for (email confirmation, forgot password, the code for a locked customer login, profile change requests), `09_account_security.sql` **adds two new tables**: `account_codes` and `profile_change_requests`. For the automatic copy of website sign-ups into the private file `database/private/website_customers.sql`, `10_auto_save.sql` adds `sql_file_saves`. For the extra features (activity log, outage notices, meter replacement history), `11_extra_features.sql` adds `audit_log`, `outage_notices` and `meter_replacements`. For the customer inbox, `12_customer_inbox.sql` adds `notifications`. For the Support form and permanent deletes, `13_support_and_deletions.sql` adds `support_tickets` and `deleted_customers`. For profile pictures, `14_profile_photos.sql` adds `customer_photos`. For the penalty system, `15_band_rates_and_penalties.sql` adds `penalty_settings` and `penalty_notices`.

## Run order (pgAdmin → right-click your database → Query Tool → open file → ▶ Execute)

| # | File | What it does | Where |
| --- | --- | --- | --- |
| 00 | `00_reset.sql` | Deletes this project's tables, views and functions so you can start clean. Keeps Supabase's `public` schema. | Both |
| 01 | `01_create_tables.sql` | 8 core tables, indexes, `updated_at` triggers (original schema) | Both |
| 02 | `02_billing_tables.sql` | Tariffs + tariff slabs (+ 3 "later" tables) (original schema) | Both |
| 03 | `03_functions_triggers_views.sql` | Reading-sequence trigger, bill-status trigger, overdue function, 2 views, **fixed bill calculator**, plus the November 2026 fixes (rules, indexes) | Both |
| 04 | `04_sample_data.sql` | **Deletes all data**, then loads Bangladesh tariffs, 3 staff (locked) + 7 customer logins, 200 made-up survey-based customers and meters, 6 months of readings, **calculated** bills, payments, requests | Both |
| 05 | `05_roles_and_grants.sql` | Optional extra login roles (`power_app` ...). Change passwords first | **Local only** (skip on Supabase) |
| 06 | `06_report_queries.sql` | SELECT-only practice queries behind the Dashboard and Reports | Both (optional) |
| 07 | `07_supabase_security.sql` | Turns on Row Level Security, blocks the public API from our tables **and functions**, removes unused login roles | **Supabase only** |
| 08 | `08_update_existing_database.sql` | Only for a database built **before 17 Nov 2026**: adds the fixes from 03 and 07 without rebuilding. Then run `04`. | Both (old databases only) |
| 09 | `09_account_security.sql` | **New (18 Nov 2026).** Adds `account_codes` (email codes, stored as hashes) and `profile_change_requests`, protects them on Supabase, and on an existing database changes the admin login to `PUMSadmin` and the sample customers' emails to `@example.com` | Both (**every** database) |
| 10 | `10_auto_save.sql` | **New (20 Nov 2026).** Adds `sql_file_saves` (when the laptop last copied sign-ups into `database/private/website_customers.sql`), the view `customers_in_order`, and writes all phone numbers as `+880…` | Both (**every** database) |
| 11 | `11_extra_features.sql` | **New (20 Nov 2026).** Extra features: activity log (`audit_log` + trigger), account statement (view with running balance), usage alerts (view), late fees (`bill_adjustments`, `bill_balance`; the rules are in `15`), outage notices, meter replacement history, and bills use the tariff of the billing date | Both (**every** database) |
| 12 | `12_customer_inbox.sql` | **New (21 Nov 2026).** Adds `notifications` (the customer inbox: new bill, payment confirmed / not received, reading accepted / rejected, office reply, outage notice, due reminder), protects it on Supabase | Both (**every** database) |
| 13 | `13_support_and_deletions.sql` | **New (25 Nov 2026).** Adds `support_tickets` (the Support form on the first page: problem, attachment, admin reply; the old 4-digit email check is no longer used since 29 Nov 2026) and `deleted_customers` (customer numbers deleted for ever, so they also leave `04`), protects them on Supabase | Both (**every** database) |
| 14 | `14_profile_photos.sql` | **New (27 Nov 2026).** Adds `customer_photos` (one profile picture per customer: a small square JPEG, 300 KB at most; deleted together with the customer), protects it on Supabase | Both (**every** database) |
| 15 | `15_band_rates_and_penalties.sql` | **New (9 Dec 2026).** Every unit of a bill at the rate of its band (`band_rate()`; `reprice_unsent_bills()` gives the new price, on the first run only, to unpaid bills that were certainly never sent to the customer), one bill per full month (`bill_period()`; the backend makes it due 10 days after the day it is made) or an admin's part-month bill (`calculate_part_month_bill()`), the penalty (% of the bill amount) with `penalty_settings` + `penalty_notices`, the view `customer_penalty_status` (red zone, calendar months in a row). Penalties that already exist when it is installed are marked as done without an email (`mark_existing_penalty_notices()`). Protects them on Supabase | Both (**every** database) |

Run each file once, top to bottom. If anything fails halfway, run `00_reset.sql` and start again from `01`.

**Already have the old database?** Run `08_update_existing_database.sql`, then `04_sample_data.sql`. (Our Supabase project was updated this way on 17 Nov 2026.)
**Then run `09_account_security.sql`** (Supabase → SQL Editor → paste → Run). The backend will not start without it.
**Then run `10_auto_save.sql`** (safe to run more than once).
**Then run `11_extra_features.sql`** (safe to run more than once). The backend will not start without it.
**Then run `12_customer_inbox.sql`** (safe to run more than once). The backend will not start without it.
**Then run `13_support_and_deletions.sql`** (safe to run more than once). The backend will not start without it.
**Then run `14_profile_photos.sql`** (safe to run more than once). The backend will not start without it.
**Then run `15_band_rates_and_penalties.sql`** (safe to run more than once). The backend will not start without it. **Ran the copy of 9 Dec 2026? Run the newest one once more** (10 Dec 2026): it adds the columns for emails that are tried again. If you ever run `03` again, run `11` and `15` again after it: they replace functions of `03`.

**See the customers in order:** `SELECT * FROM customers` has **no fixed order** in PostgreSQL. A row that was changed (for example when a login was linked to it) is stored again at the end of the table, so CUST-005 can appear after CUST-201. Nothing is missing. Use `SELECT * FROM customers_in_order;` or add `ORDER BY customer_number`.
**Ran it before 18 Nov 2026, 5 PM? Run it once more:** the newer copy lets `account_codes` store the customer **login codes**. Running it again is safe: it never undoes a password you changed yourself.

## The 8 fixes

| # | Problem in the old files | Fix |
| --- | --- | --- |
| 1 | Sample bill amounts did not match the readings or the bill function | Bills in `04` are calculated with `calculate_bill_amount()` from the readings |
| 2 | First slab "0-50" counted 51 units | Each slab now counts exactly its own units (0-75 = 75 units, 76-200 = 125 units ...) |
| 3 | Rates picked by connection type only, hard-coded, no VAT | Function reads `tariffs` + `tariff_slabs` by customer type **and** connection type and adds VAT |
| 4 | All demo users had the same password hash | Customers = `customer123` (public demo password); staff logins are created locked and get their private password from `npm run staff:password` (was `admin123`, which was public) |
| 5 | Users and customers point at each other twice | Kept both columns (schema unchanged); the backend keeps them in sync |
| 6 | Deleting a customer erased their bills | The API refuses and offers "Deactivate" instead |
| 7 | `check_overdue_bills()` was never called | The API calls it before showing bills and the dashboard |
| 8 | Old short project name in e-mails and role names | `@powerutility.com`, roles `power_app` / `power_readonly` / `power_admin` (local PostgreSQL only) |

Also fixed: the `customer_billing_summary` view counted a bill twice when it had two payments.

## November 2026 fixes (from a full check of the Supabase project)

| # | Problem found | Fix | File |
| --- | --- | --- | --- |
| 9 | Tariffs were Kenyan (16 % VAT) | Bangladesh BERC tariff of June 2026, 5 % VAT | 04 (+ default in 03/08) |
| 10 | `users.customer_id` could point at a customer that does not exist | Foreign key to `customers` | 03 / 08 |
| 11 | Two readings on the same day, or two bills for the same period, were possible | `UNIQUE` rules `meter_readings_one_per_day`, `bills_one_per_period`, `tariff_slabs_order_unique` | 03 / 08 |
| 12 | Negative amounts, VAT over 100 %, or a due date before the period end were allowed | `CHECK` rules on bills, tariffs and slabs | 03 / 08 |
| 13 | A late bill went back to "Unpaid" (not "Overdue") when a payment was deleted; moving a payment to another bill left the old bill's status wrong | `update_bill_status()` rewritten | 03 / 08 |
| 14 | 8 foreign keys had no index (slow joins) and 3 indexes were exact copies | 8 indexes added, 3 copies removed | 03 / 08 |
| 15 | Our 5 functions had a changeable `search_path` (Supabase Security Advisor warning) | Fixed `search_path = public, pg_temp` | 03 / 08 |
| 16 | Anyone with the public Supabase key could call our functions, including `check_overdue_bills()` and Supabase's `rls_auto_enable()` | `EXECUTE` removed from `anon` / `authenticated` | 07 / 08 |
| 17 | Six unused login roles (`power_*` and three with the old short project name) could read and delete every table on Supabase | Removed (the backend logs in as `postgres`) | 07 / 08 |

The backend's error messages for the new rules are in `backend/src/middleware/errorHandler.js`.

## Try the bill calculator

```sql
SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 250);
-- fixed 84.00 | variable 2275.00 | tax 117.95 | total 2476.95
```

250 kWh residential = 250 × 9.10 (every unit at the rate of the 201-300 band) = 2,275.00 → + 84 fixed = 2,359.00 → + 5 % VAT (117.95) = **2,476.95**

| Tariff (Tk) | Fixed charge | Energy rate | VAT |
| --- | --- | --- | --- |
| Residential single / three phase | 84 / 252 (Tk 42 per kW × 2 kW / 6 kW) | 0-75 = 5.26, 76-200 = 8.50, 201-300 = 9.10, 301-400 = 9.62, 401-600 = 15.01, 600+ = 17.35 | 5 % |
| Commercial single / three phase (shops, factories, farms) | 270 / 900 (Tk 90 per kW × 3 kW / 10 kW) | 15.36 per unit (flat) | 5 % |

Source: BERC retail tariff order, June 2026. Real irrigation (Tk 6.04) and industrial time-of-day rates need extra tariff types, so farms and factories use the commercial tariff here.

## Demo logins created by 04

| Username | Password | Role |
| --- | --- | --- |
| PUMSadmin, tech.john, billing.officer | created **locked**: set the staff password with `cd backend && npm run staff:password` (it is never written in GitHub, not even as a hash) | admin |
| sumaiya.khanam (CUST-011, has an Overdue bill), nayeem.sheikh, khadija.yasmin (prepaid), rafiqul.islam (shop), sohag.howlader (farm), sadia.sultana (factory), tapas.saha | customer123 | customer |

The 200 sample customers are made-up people built from the electricity survey (see `docs/data-collection/Survey_Sample_Data_200.xlsx`). No real respondent's name, phone, email or meter number is used.

## Website sign-ups are copied into a PRIVATE file (26 Nov 2026)

Everybody who signs up on the website (and every customer an admin adds) is a **real person**. They are saved **in the live database first**. The backend then copies them, with their logins and meters, into:

```
database/private/website_customers.sql      <- in .gitignore: never committed, never on GitHub
```

- It happens about one second after a sign-up, an email confirmation, or any change to customers, meters or profiles, and once when the backend starts.
- `04_sample_data.sql` holds **only made-up people** (CUST-001 … CUST-200). Until 26 Nov 2026 the real sign-ups were written at the end of `04`; the backend now takes that old part out of `04` by itself.
- To bring the real customers back into a fresh database: run `00` → `14` as usual, then run `database/private/website_customers.sql` (on the laptop that has it).
- A login is added after the customer confirms the email code (before that, only the customer row is there).
- Readings, bills and payments of new customers stay only in the database (they are not copied).
- Admin → **Customers** shows a strip with "N new customers are added in the system. Data saved in the live database / <laptop name>" and, on the laptop, a **Save now** button.
- The code is in `backend/src/utils/saveCustomersToSql.js`. `tools/privacy-check.mjs` stops any commit or push that would put real customers (CUST-201 and up, real emails, phone numbers or password hashes) into the repository.

### When the laptop is switched off (20 Nov 2026)

The live website (Render) has no copy of your laptop's folder, so it cannot write the file (`SAVE_CUSTOMERS_TO_SQL_FILE=false` there).

1. Someone signs up on the live website → the backend on Render saves them in **Supabase** (the cloud database). Nothing is lost while the laptop is off.
2. The laptop runs a small background job (turned on once with `cd backend && npm run auto-save:on`). Windows starts it every time you log in. It copies the new sign-ups from Supabase into the private file straight away, then again every 10 minutes.
3. Each copy is noted in the `sql_file_saves` table, so Admin → **Customers** on the live website shows "N waiting safely in the live database. They are copied to <laptop name> automatically when it is on" or "Data saved in the live database / <laptop name> (last copied …)" (since 29 Nov 2026 the strip never shows the private file's path).

| Command (in `backend`) | What it does |
| --- | --- |
| `npm run auto-save:on` | start now + start with Windows every time |
| `npm run auto-save:status` | is it on, and its last messages (also in `backend/auto-save.log`) |
| `npm run auto-save:off` | stop it |
| `npm run db:save-customers` | copy once, by hand |

## Extra features (file 11, 20 Nov 2026)

| Feature | Database objects | Try it |
| --- | --- | --- |
| Activity log | table `audit_log`, trigger function `log_change()` on 9 tables | `SELECT * FROM audit_log ORDER BY id DESC LIMIT 20;` |
| Account statement | view `customer_statement` (running balance with `SUM() OVER`) | `SELECT * FROM customer_statement WHERE customer_number = 'CUST-011';` |
| Usage alerts | view `unusual_readings` (`LAG`, `AVG ... ROWS BETWEEN 3 PRECEDING AND 1 PRECEDING`) | Enter a very big reading for a meter, then `SELECT * FROM unusual_readings;` |
| Late fees (rules in `15`) | `bill_balance` view, `apply_late_fees()`, `refresh_bill_status()`, trigger on `bill_adjustments` | `SELECT check_overdue_bills();` then `SELECT * FROM bill_adjustments;` |
| Outage notices | table `outage_notices`, view `current_outage_notices` | add one on the website (Outage Notices) |
| Meter replacement | table `meter_replacements`, `replace_meter()`, `expected_previous_reading()` | Replace meter on a connection page |
| Tariff of the billing date | `calculate_bill_amount(type, connection, units, date)` | `SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 250, '2026-07-01');` |

The activity log knows **who** made a change because the backend runs `SELECT set_config('app.user_id', <user id>, true)` in the same transaction. `04_sample_data.sql` turns the log off while it loads (`app.skip_audit`), so the sample data does not fill it.

## Old files

Your original files (`01_create_tables.sql` … `05_grants.sql`) were replaced by this set. The table definitions in `01` and `02` are copied unchanged from them.
