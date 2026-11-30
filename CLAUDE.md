# Sparkility — guide for Claude

Read this first in every session. It is the short version of how this project works and what the team expects.

## What this is

An academic DBMS project: a web app where an electricity company manages customers, connections, meters, readings, bills, payments and complaints, and customers log in to see their own bills and send service requests.

- Team repo: https://github.com/sudipto57/power-utility-management-system (branch `main`)
- The team are **beginners building their first full-stack project**. Checkpoints are live demos: CP-1 (10%), CP-2 (about 30%), CP-3 (about 50% by midterm). Earlier work must keep working at every checkpoint.

## Rules that always apply

1. **Name rule.** The project is called **Sparkility** (renamed on 27 Nov 2026; before that it was "Power Utility Management System"). Write "Sparkility" on the website, in emails, docs and replies. The logo is `components/common/Logo.jsx`, which uses `frontend/public/brand/sparkility-logo-light.svg` (navy head, for light backgrounds and paper) and `sparkility-logo-dark.svg` (white head, for dark mode and the dark sidebar); `frontend/public/favicon.ico` and `frontend/public/icons/` (the logo on its dark square, also the icon in Google's results) are the browser-tab icons; `frontend/public/brand/sparkility-admin-logo.jpg` (yellow bolt) is the admins' picture in the top bar. Some technical names keep the old name **on purpose**, because changing them would break things: the project folder and the GitHub repository, the database `power_utility_db`, the npm package names, the browser storage keys (`power_utility_token`, `power_utility_theme`), the Postman file names and the support inbox `pums.admins@gmail.com`. The old four-letter abbreviation is never used anywhere else: code, folders, files, database names, e-mails, docs or replies. **One exception the team chose (18 Nov 2026):** the admin login username `PUMSadmin`.
2. **Keep it beginner-friendly.** Simple code a first-year student can read and explain in a viva. Short functions, clear names, a comment where the "why" is not obvious. No clever tricks.
3. **The stack is fixed.** Do not add frameworks or libraries without the team asking.
   - Frontend: React 19 + Vite + Tailwind CSS v4 + Chart.js + React Router. Plain JavaScript (no TypeScript). `fetch` for API calls. No Redux, no UI kit, no icon library.
   - Backend: Node.js + Express 5, plain SQL through `pg`. No ORM.
   - Database: PostgreSQL on Supabase (also runs on local PostgreSQL), managed with pgAdmin 4.
4. **Do not change the tables.** `database/01_create_tables.sql` and `database/02_billing_tables.sql` are the team's schema. Never add, remove or rename a table or column unless the team asks for exactly that. New logic goes in functions, triggers, views or the API. The team asked for email codes (sign-up confirmation, forgot password, and since 29 Nov 2026 a 4-digit code only when a customer login is locked after 3 wrong passwords in 2 minutes, like GitHub) and profile change requests, so `database/09_account_security.sql` **adds** two new tables (`account_codes`, `profile_change_requests`); for the automatic copy of sign-ups the team asked for, `database/10_auto_save.sql` adds `sql_file_saves`; for the extra features the team chose (20 Nov 2026), `database/11_extra_features.sql` adds `audit_log`, `outage_notices` and `meter_replacements`; for the customer inbox the team asked for (21 Nov 2026), `database/12_customer_inbox.sql` adds `notifications`; for the Support form and "Delete permanently" (25 Nov 2026), `database/13_support_and_deletions.sql` adds `support_tickets` and `deleted_customers`; for profile pictures (27 Nov 2026), `database/14_profile_photos.sql` adds `customer_photos`. The original tables are unchanged.
5. **Build only what was asked.** The scope is the 15 features (plus customer sign-up and role-based login) the six extra features of file 11 (activity log, account statement, usage alerts, late fees, outage notices, meter replacement) and the customer features of 21 Nov 2026 (own meter readings + this month so far, price-band warning, bill calculator with appliance helper, dashboard alerts, replies on requests, Pay now, payment history + receipts, outage notices per area, inbox + due reminders) and the changes of 25 Nov 2026 (Delete permanently, sign-up rules for username / email / password, phone numbers with a country code, address with area + city, 4-digit codes, the Support form + admin Support page, live clock on the first page, the bell shows only new things) and of 27 Nov 2026 (customer profile pictures, the wrong-tab warning on the login card, long lists show 50 rows at a time, the new name **Sparkility** with its logo) and of 29 Nov 2026 (customer login without a code + the login lock, the Support form without a code, a 2 MB limit and a crop window for profile pictures, pictures in the admin Customers list, a smooth dashboard Refresh, bills printed on one A4 page, ← Back tip, the admin logo in the top bar, the Google search set-up: public first page at `/`, robots.txt, sitemap.xml) and of 30 Nov 2026 (the Google result: site name Sparkility.com, the logo icon, title and description; a faster first page). Prepaid meters are a future idea. `bill_adjustments` is used only for late fees and their waivers; `bill_installments` and `meter_reading_schedules` exist in the database but have no API or UI on purpose.
6. **Secrets and real people's data stay out of git.** Never print, copy or commit `backend/.env`. Only `.env.example` files (with fake values) are committed. `.gitignore` blocks every `.env*` file except `.env.example`, and `database/private/` (real sign-ups). No real names, phone numbers, emails, password hashes or the staff password anywhere in the repository, screenshots included (blur them). `tools/privacy-check.mjs` checks this (new or changed pictures and documents need `--mark-checked` after a person looked at them) before every commit and push (git hooks in `.githooks/`, switched on by `npm install` in `backend/`) and on GitHub (`.github/workflows/checks.yml`). Never bypass it with `--no-verify`.

## Run it

```bash
# terminal 1 - API on http://localhost:5000/api
cd backend && npm install && npm run db:test && npm run dev

# terminal 2 - website on http://localhost:5173
cd frontend && npm install && npm run dev
```

Demo logins (from `database/04_sample_data.sql`): `PUMSadmin` / staff password (ask the team: it is shared privately and never written in GitHub, not even as a hash; 04 creates the staff logins locked, set the password with `cd backend && npm run staff:password`), `sumaiya.khanam` / `customer123` (Bangladesh sample data: 200 customers CUST-001 … CUST-200, emails end in `@example.com` so test emails never reach real people).
Website sign-ups (and customers added by an admin) are real people. They are saved in the database and then copied by the backend into `database/private/website_customers.sql` (`backend/src/utils/saveCustomersToSql.js`; by hand: `npm run db:save-customers`). `database/private/` is in `.gitignore`: real people's data never goes to GitHub (team decision, 26 Nov 2026). `04_sample_data.sql` holds only made-up people. When the laptop is off, sign-ups wait in Supabase; the laptop's background job (`npm run auto-save:on`, starts with Windows, runs every 10 minutes) copies them in. On Render `SAVE_CUSTOMERS_TO_SQL_FILE=false`.
`SELECT * FROM customers` has no fixed order: use the view `customers_in_order` or `ORDER BY`.
Database setup order: `00_reset` → `01` → `02` → `03` → `04` → `07` (Supabase only) → `09` → `10` → `11` → `12` → `13` → `14`. `05` is local-only, `06` is practice queries. Then `cd backend && npm run staff:password`, and on the laptop optionally `database/private/website_customers.sql` (the real sign-ups, private). Full steps: `docs/04_setup_guide.md`.

## Check your work (before saying something is done)

```bash
cd frontend && npm run lint && npm test && npm run build   # must show no errors, tests pass
cd backend  && npm test && npm run db:test                 # API unit tests, database reachable (23 tables)
# API / database changes: DB_NAME=power_utility_test npm run test:integration  (only on a *_test database)
node tools/privacy-check.mjs                     # no real people's data or secrets
```

API changes: run the Postman collection in `postman/` (or the matching request) against the running backend. UI changes: open the page in the browser as admin **and** as customer.

## Where things live

```
frontend/src/
  api/          one file per backend area; all go through api/client.js (adds the token, turns errors into messages)
  context/      AuthProvider (who is logged in), ToastProvider (pop-up messages), ThemeProvider (light / dark mode)
  hooks/        useAuth, useToast, useTheme, useFetch, useDebounce, useCountUp, useNow (live clock), useNotifications (top-bar bell: admin to-dos, customer inbox), useReveal (first page scroll reveal)
  routes/       ProtectedRoute (login + role check)
  layouts/      AppLayout, AdminLayout, CustomerLayout (the menus)
  components/   common/ (Button, Card, StatCard, StatusBadge, DataTable, Modal, FormField ...)
                charts/ (Chart.js wrappers)  bills/  layout/ (Sidebar, Topbar)  landing/ (first page, AuthCard)
  pages/        auth/Login.jsx   admin/...   customer/...   NotFound.jsx
  utils/        format.js (money, dates)  options.js (dropdown values)  ui.js (shared class strings)  routes.js
                accountRules.js (username / email / password rules)  phone.js (country codes)
  App.jsx       every route in one place
  index.css     Tailwind @theme: fonts, Warm Sunrise colours (sand, ember, flame, dusk, focus), animations, dark mode

backend/src/
  config/       env.js (reads .env), db.js (pool, query(), withTransaction(), connection tips)
  middleware/   auth.js (requireAuth: token + account still active + password unchanged), requireRole.js, errorHandler.js,
                security.js (safety headers, rateLimit per visitor)
  routes/       URL -> controller function      controllers/   validate -> SQL -> JSON
  utils/        ApiError, validate.js, constants.js, generateNumber.js (CUST-009, BILL-2026-013 ...),
                email.js (Brevo email API; prints to the terminal when BREVO_API_KEY is empty)
  app.js        builds the Express app          server.js      checks the database, then listens

database/       numbered SQL files (run in order) + README
docs/           01 overview · 02 database design · 03 API reference · 04 setup · 05 user guide · 06 testing · checkpoints/ · data-collection/
postman/        collection + Local environment
```

## How to add or change a feature

Work one feature end to end, in this order. Do not start the next step until the current one works.

1. **SQL** — write and try the query in pgAdmin first.
2. **API** — route in `backend/src/routes/`, logic in the matching controller.
3. **Postman** — add the request to the collection and send it.
4. **Page** — function in `frontend/src/api/`, then the page, then the route in `App.jsx` and the menu in the layout.
5. **Docs** — one line in `docs/03_api_reference.md` (and the user guide if a screen changed).

### Backend conventions

- Success: `res.json({ data: ... })`. Errors: `throw new ApiError(400, 'Clear message')`; the error handler sends `{ "message": "..." }`. Use 400 / 401 / 403 / 404 / 409 correctly.
- **Always** pass values as SQL parameters: `query('SELECT ... WHERE id = $1', [id])`. Never build SQL from user input.
- Validate input with the helpers in `utils/validate.js`; allowed values live in `utils/constants.js` and must match the database CHECK constraints.
- Several writes that belong together go in `withTransaction()`.
- Writes pass the logged-in user: `withTransaction(work, req.user.id)` or `queryAs(req.user.id, sql, params)`, so the activity log knows who made the change.
- Admin routes: `router.use(requireAuth, requireRole('admin'))`. Customer routes live under `/api/my` and use the customer id from the token, never from the request.
- Bill amounts are **never** typed or calculated in JavaScript: call `calculate_bill_amount()`. Balances come from the view `bill_balance` (total + late fee − waiver − payments). "Mark paid" inserts a payment row (the trigger sets the status); "Mark unpaid" deletes it.
- Customer readings and "Pay now" payments are saved as **Pending** (the original status columns) and only count after staff verify / confirm them. Pay now never asks for a card number, only the transaction reference.
- Tell the customer about a change with `notifyCustomer()` (`utils/notify.js`, the inbox), after the change is saved.
- A customer with bills is never deleted by the normal Delete: answer 409 and offer "Inactive". Only **Delete permanently** (`DELETE /customers/:id/permanent`, the admin types the customer number) removes a customer for ever, everywhere, also from `04_sample_data.sql` (table `deleted_customers`).
- New usernames, emails, passwords and phone numbers follow the rules in `utils/validate.js` and `utils/countries.js` (the frontend shows the same rules in `utils/accountRules.js` and `utils/phone.js`). Phones are saved as `+<country code><number>`.

### Frontend conventions

- Follow the design system: https://claude.ai/artifact/U6q3eGG593W9Z4hpZmJLnm (colours, type, spacing, components, wording).
- Reuse `components/common/` and the class strings in `utils/ui.js` before writing new styles.
- Colours ("Warm Sunrise", 23 Nov 2026, tokens in `index.css`): warm **sand** greys (`bg-sand-50` page, `text-sand-900` headings, `text-sand-600` secondary, `text-sand-500` muted, placeholders and input borders); never the old slate greys. `text-sand-400` only on dark panels.
- White text or icons on the brand colour use the deep sunrise gradient `from-ember via-flame to-dusk` (customer) or `from-indigo-600 via-violet-600 to-fuchsia-600` (admin). The bright `from-amber-400 via-orange-500 to-rose-500` is for decoration only (thin bars, lines). Gradient headline text: `.text-brand`. Keyboard focus: `ring-focus`. Cards are solid white (`cardClass`).
- Charts use `CHART_COLORS` from `components/charts/colors.js` (colour-blind-safe Okabe-Ito colours: kWh = blue, billed = rose/vermilion, paid = emerald, unpaid = amber).
- Pages are loaded with `React.lazy` in `App.jsx` (a new page: add a `lazy(() => import(...))` line). On the first page, add `reveal` to a block to let it rise into view on scroll (`hooks/useReveal.js`).
- Every page handles three states: loading (`PageSkeleton` / `Skeleton`), empty (`EmptyState`), error (`ErrorState` with "Try again").
- Load data with `useFetch`; show results of actions with `useToast`; format with `utils/format.js` (`formatMoney`, `formatDate`, `formatNumber`).
- Status words always go through `StatusBadge` (word + icon, never colour alone). Titles and buttons are sentence case; buttons are verbs; no exclamation marks and no emoji in the interface (use `Icon`).
- Animations come from the classes in `index.css` (`animate-fade-up`, `animate-scale-in` ...). Do not add an animation library, and no endless pulsing or pinging dots.
- Role checks in React only hide things. The real check is always in the backend.

## Git

- Small commits with clear messages ("Add customer sign-up API"). Work on a feature branch and open a pull request when the team asks for one; do not push to `main` without being asked.
- Before committing: `git status`, make sure no `.env`, `node_modules/` or `dist/` is staged.

## More detail

`docs/02_database_design.md` (tables, triggers, views, the bill formula) · `docs/03_api_reference.md` (every endpoint) · `docs/04_setup_guide.md` (setup + troubleshooting table) · `docs/checkpoints/` (demo scripts).
