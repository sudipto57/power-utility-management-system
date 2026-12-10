# 2. Database design

PostgreSQL. 25 tables: the team's 13 original tables (files `01` and `02`) and 12 added for the requested features (files `09` to `15`, described further down), plus views, functions and triggers. Primary keys are UUIDs (`uuid_generate_v4()`); people-friendly numbers (CUST-001, MET-0045, BILL-2026-001, PAY-2026-001, REQ-2026-001) are separate UNIQUE columns.

## ER diagram

GitHub and VS Code (with a Markdown preview) draw this diagram automatically. For a picture, pgAdmin can also draw one: right-click the database → **ERD For Database**.

```mermaid
erDiagram
    users ||--o| customers : "has login (customers.user_id)"
    customers ||--o{ connections : "owns"
    customers ||--o{ service_requests : "sends"
    connections ||--o{ meter_readings : "is read"
    connections ||--o{ bills : "is billed"
    bills ||--o{ payments : "is paid by"
    service_requests ||--o{ service_request_comments : "has"
    users ||--o{ service_request_comments : "writes"
    users ||--o{ meter_readings : "records"
    users ||--o{ payments : "records"
    users ||--o{ service_requests : "is assigned"
    tariffs ||--o{ tariff_slabs : "has"
    bills ||--o{ bill_adjustments : "later"
    bills ||--o{ bill_installments : "later"
    connections ||--o{ meter_reading_schedules : "later"

    users {
        uuid id PK
        varchar username UK
        varchar email UK
        varchar role "admin | customer"
        varchar status "Active | Inactive"
        varchar password_hash
        uuid customer_id
    }
    customers {
        uuid id PK
        varchar customer_number UK
        varchar full_name
        varchar phone
        text address
        varchar customer_type "Residential | Commercial"
        varchar status
        uuid user_id FK
    }
    connections {
        uuid id PK
        uuid customer_id FK
        varchar meter_number UK
        varchar connection_type "Single | Three Phase"
        date installation_date
        varchar status "Active | Inactive | Disconnected"
    }
    meter_readings {
        uuid id PK
        uuid connection_id FK
        int previous_reading
        int current_reading
        date reading_date
        varchar status "Pending | Verified | Rejected"
    }
    bills {
        uuid id PK
        varchar bill_number UK
        uuid connection_id FK
        date billing_period_start
        date billing_period_end
        date due_date
        decimal fixed_charge
        decimal variable_charge
        decimal tax_amount
        decimal total_amount
        varchar status "Unpaid | Partially Paid | Paid | Overdue"
    }
    payments {
        uuid id PK
        varchar payment_number UK
        uuid bill_id FK
        decimal amount
        varchar method
        date payment_date
        varchar status
    }
    service_requests {
        uuid id PK
        varchar request_number UK
        uuid customer_id FK
        varchar category
        varchar priority
        varchar status
        uuid assigned_to FK
    }
    service_request_comments {
        uuid id PK
        uuid request_id FK
        uuid user_id FK
        text comment
    }
    tariffs {
        uuid id PK
        varchar customer_type
        varchar connection_type
        decimal fixed_charge
        decimal tax_rate
    }
    tariff_slabs {
        uuid id PK
        uuid tariff_id FK
        int slab_order
        int start_unit
        int end_unit
        decimal rate_per_unit
    }
```

## Tables

| Table | Purpose | Important rules |
| --- | --- | --- |
| `users` | Logins for staff and customers | username + email UNIQUE; role CHECK; one login per customer (`unique_customer_user`) |
| `customers` | Customer profiles | customer_number UNIQUE; type and status CHECK |
| `connections` | Electricity services + meter information | meter_number UNIQUE; deleting a customer deletes their connections (CASCADE) |
| `meter_readings` | Previous / current readings | `current_reading >= previous_reading` (CHECK `valid_reading`) + sequence trigger |
| `bills` | Bills per connection and period | status CHECK; amounts DECIMAL(12,2) |
| `payments` | Money received for a bill | `amount > 0`; method CHECK |
| `service_requests` | Complaints / requests from customers | category, priority, status CHECK |
| `service_request_comments` | Conversation on a request | |
| `tariffs`, `tariff_slabs` | Prices used by the bill calculator | |
| `bill_adjustments` | Late fees (`Penalty`) and their waivers (`Waiver`), used since file 11 | sign rule (CHECK `bill_adjustments_sign`): Penalty > 0, Discount / Waiver / Rebate < 0; one late fee and one waiver per bill (partial UNIQUE indexes) |
| `bill_installments`, `meter_reading_schedules` | On the "Later" list (no UI yet) | |
| `account_codes` *(new, file 09)* | 4-digit email codes for a **locked customer login** (after 3 wrong passwords in 2 minutes, like GitHub; an unused `login` row = locked, the right code or a password reset ends it), **confirming the email** after sign up and **forgot password** | only a SHA-256 hash of the code is stored; `purpose` CHECK; works 15 minutes; 5 wrong tries. A customer with an unused `confirm_email` code cannot log in yet |
| `profile_change_requests` *(new, file 09)* | A customer asks to change their email, phone, customer type or a meter's connection type; an admin approves or rejects | `field` and `status` CHECK; `connection_id` only for `connection_type` (CHECK); **one waiting request per thing** (partial UNIQUE index `change_requests_one_pending`) |
| `sql_file_saves` *(new, file 10)* | One row each time a computer copies the website sign-ups into the private file `database/private/website_customers.sql` (git-ignored): time, computer name, how many customers / logins / meters | the live website reads the newest row to show how many sign-ups are still waiting for the laptop. View `customers_in_order` lists customers by number (a plain `SELECT` has no fixed order) |
| `audit_log` *(new, file 11)* | Activity log: one row for every insert, update or delete on customers, connections, readings, bills, payments, requests, bill adjustments, outage notices and meter replacements | filled only by the trigger `log_change()`; an UPDATE keeps only the columns that changed (`old_values` / `new_values` as JSONB); `changed_by` = the logged-in user the backend passes in `app.user_id` |
| `outage_notices` *(new, file 11)* | Planned power cuts posted by the office (title, area, start, end, details) | CHECK `outage_notices_valid_times` (end after start). View `current_outage_notices` = the ones not ended yet, shown in the news strip |
| `meter_replacements` *(new, file 11)* | History of meters swapped on a connection: old and new number, the old meter's final reading, the new meter's start reading, date, reason, who | new number ≠ old number; one replacement per connection per day |
| `support_tickets` *(new, file 13)* | Problems sent from the **Support** form on the first page (anybody, with or without an account): name, email, category, subject, problem, one optional picture / PDF (`attachment_data` BYTEA, 2 MB), the admin's reply | `status` CHECK `Unverified` → `Open` → `In Progress` → `Solved`; since 29 Nov 2026 a new problem is saved **Open** at once with its `ticket_number` SUP-2026-### (no email code; the `code_...` columns and `Unverified` are left from the old code step); Solved sends the reply by email |
| `deleted_customers` *(new, file 13)* | Customer numbers an admin deleted **for ever** (Delete permanently) | only the number, who and when (no personal data); the backend uses it to remove those customers from `04_sample_data.sql` too |
| `customer_photos` *(new, file 14)* | The profile picture of a customer (one per customer), set by an admin on the customer profile or by the customer on My Profile | `customer_id` is the primary key (CASCADE: deleted with the customer); `photo_type` CHECK jpeg / png / webp; `photo_data` BYTEA, 300 KB at most (CHECK). The website shrinks each picture to a 320 × 320 JPEG first |
| `penalty_settings` *(new, file 15)* | ONE row (`id` = 1): the penalty rate (% of the bill amount, default 5) and after how many months in a row a customer is in the **red zone** (default 3). Admins change it on the Penalty page. `penalties_from` = only bills due on or after this day can get a penalty (set by a trigger when the rate goes from 0 to more than 0) | CHECK rate 0 to 50 (0 = no penalties), red zone 2 to 12 months, `id = 1` |
| `penalty_notices` *(new, file 15)* | The penalty and red zone emails that were sent, so each customer gets each one only once | `kind` CHECK `Penalty` / `Red zone`; one `Penalty` per bill and one `Red zone` per customer and month (partial UNIQUE indexes); `emailed` = the email really went out; `done_at` empty = still open; `failed_tries` / `next_try_at` = a failed email is tried again (6 tries in about 3 days); `in_inbox` = the inbox message is saved, so a new try adds no second one |
| `notifications` *(new, file 12)* | The customer's inbox (the bell): new bill, payment confirmed / not received, reading accepted / rejected, office reply, outage notice for their area, due reminder | belongs to the **customer** (`customer_id`, CASCADE), so a customer who makes a login later still sees it; `kind` CHECK; `is_read`; `ref_id` = the bill / payment / ... it is about (one due reminder per bill every 3 days) |

## Database logic (the DBMS part)

| Object | Type | What it does |
| --- | --- | --- |
| `update_updated_at_column()` | trigger function | Sets `updated_at = NOW()` on every UPDATE (7 tables) |
| `check_reading_sequence()` | BEFORE trigger on `meter_readings` | A verified reading's `previous_reading` must equal the last verified `current_reading` |
| `update_bill_status()` | AFTER trigger on `payments` | Adds up completed payments and sets the bill to Paid / Partially Paid / Unpaid |
| `check_overdue_bills()` | function | Marks unpaid bills past their due date as Overdue (the API calls it) |
| `calculate_bill_amount(customer_type, connection_type, units)` | function | Reads the tariff, charges every unit at its band rate (`band_rate()`) and returns fixed, variable, tax, total |
| `band_rate(tariff, units)` *(files 03 and 15)* | function | The price of one unit for a bill of that many units: the rate of the band (slab) the total falls in |
| `customer_billing_summary` | view | Per customer: bills, billed, paid, outstanding (used by Reports and Customer list) |
| `connection_consumption` | view | Verified readings with consumption per meter |
| `log_change()` *(file 11)* | AFTER trigger on 9 tables | Writes the activity log (`audit_log`) |
| `refresh_bill_status(bill_id)` *(file 11)* | function | Status from total + late fee − waiver − payments: Paid / Overdue / Partially Paid / Unpaid. Called by the triggers on `payments` and `bill_adjustments` |
| `apply_late_fees(percent)` *(file 15)* | function | Adds the penalty (`Penalty`, percent % of the **bill amount**) once to every Overdue bill, except a bill with an online payment made in time that the office still has to check, and a bill that became late while the rate was 0; `check_overdue_bills()` calls it with the rate from `penalty_settings` |
| `bill_period(connection, reading date)` *(file 15)* | function | The billing period of a reading, whether it is **one full month** (1st to the last day) and a `due_date` that is no longer used: new bills are due 10 days after the day they are made |
| `customer_penalty_status` *(file 15)* | view | Per customer: months with a penalty, penalties **in a row** (counted back from the latest month), unpaid penalties and `red_zone` |
| `bill_balance` *(file 11)* | view | Per bill: total, late fee, waived, amount due, paid, balance (used by the bill pages, dashboard and reports) |
| `customer_statement` *(file 11)* | view | Account statement: bills, late fees, waivers and payments in date order with a **running balance** (`SUM() OVER`) |
| `unusual_readings` *(file 11)* | view | Readings whose use per day is more than 2× or less than ⅓ of the average of the meter's previous 3 readings (window functions `LAG`, `AVG ... ROWS BETWEEN`) |
| `meter_number_on(connection, date)` *(file 11)* | function | The meter a connection had on a date, so old readings and bills keep the old meter number after a replacement |
| `expected_previous_reading(connection)` *(file 11)* | function | The previous reading a new reading must start from: the last verified reading, or a new meter's start reading after a replacement (used by `check_reading_sequence()`) |
| `replace_meter(...)` *(file 11)* | function | Swaps a meter in one go: checks, saves the old meter's final reading, writes `meter_replacements`, changes `connections.meter_number` |
| `calculate_bill_amount(customer_type, connection_type, units, on_date)` *(file 11)* | function | Same calculator, with the tariff that was in force **on that date** (the bill's period end). The 3-value version uses today |

## How a bill is calculated

1. Find the active tariff for the customer type + connection type (e.g. *Residential Single Phase*: fixed 84, VAT 5 %). Rates are the Bangladesh BERC tariff of June 2026.
2. Find the band the month's units fall in, and charge **every unit** at that band's rate (`band_rate()`, team decision of 9 Dec 2026). Residential bands: 0-75 → 5.26, 76-200 → 8.50, 201-300 → 9.10, 301-400 → 9.62, 401-600 → 15.01, above 600 → 17.35. Commercial = every unit × 15.36.
3. `tax = (fixed + variable) × 5 %`, `total = fixed + variable + tax`.

Example, 250 kWh residential single phase: 250 × 9.10 = **2,275.00** → +84 → 2,359.00 → +117.95 VAT → **2,476.95**. 1,030 kWh three phase: 1,030 × 17.35 = 17,870.50 → +252 → +906.13 VAT → **19,028.63**.

**One bill = one full month.** The readings are taken on the 1st of each month, so a bill covers the 1st to the last day of one month (`bill_period()`); any other period is refused unless the admin bills it as a **part month** (`calculate_part_month_bill()`: fixed charge for the days only, band chosen for a 30-day month). Since 10 Dec 2026 bills are made for **last month only** (in December: November) and are due **10 days from the day the bill is made** (`backend/src/controllers/bills.controller.js`; the `due_date` that `bill_period()` still returns is no longer used for new bills). "Today" is the date in Bangladesh: the backend sets the time zone `Asia/Dhaka` on every database connection (`backend/src/config/db.js`).

## How "Paid / Unpaid" works

- **Mark paid** inserts one `payments` row for the remaining balance → trigger sets the bill to **Paid**.
- **Mark unpaid** deletes the bill's completed payments → trigger sets it to **Unpaid** (then `check_overdue_bills()` may make it **Overdue**).
- **Pay now** (customer, demo) inserts a payment with status **Pending**: the trigger only adds up **Completed** payments, so the bill stays unpaid. When staff **confirm** it, the row becomes Completed and the trigger sets **Paid**; **not received** makes it **Failed**.

## Customer meter readings

A customer can type their own meter reading. It is saved in `meter_readings` with status **Pending** (the column already allowed it), so the reading-sequence trigger and the bills ignore it. When staff **verify** it, its `previous_reading` is set to the last verified reading and the status becomes **Verified**; the trigger checks the sequence and it can be billed. **Rejected** readings are never used.
The Meter & Usage page uses the newest Pending reading to show *units used so far*, a 30-day projection and the projected bill from `calculate_bill_amount()`.

The status is never typed by hand, so it always matches the payments.

**Penalties (file 15).** A bill not paid by its due date becomes Overdue, and `check_overdue_bills()` adds the penalty once (`bill_adjustments`, type `Penalty`): the rate in `penalty_settings` (5 % by default) of the **bill amount**. A bill the customer paid online in time gets no penalty while the office still has to check the payment; if the office rejects it, the penalty is added then. Bills that became late while the rate was 0 never get one. The customer gets an email and an inbox message (`backend/src/utils/penalties.js`, `penalty_notices`); a customer with a penalty 3 months in a row (`customer_penalty_status.red_zone`) gets a **red zone** email too. The amount due is then total + penalty. An admin can **waive** it (type `Waiver`, the same amount as a minus). `refresh_bill_status()` counts payments **and** adjustments, so a bill is Paid only when the amount due is paid.
