# Changelog

What changed in Sparkility, newest first. Dates are 2026. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 10 Dec (evening)

### Fixed
- **The day changes at midnight in Bangladesh, not at 6 AM.** The live servers run on UTC, so from midnight to 6 AM
  the website still used the day before: on the 1st of a month *Generate bill* refused last month's readings, and due
  dates, late bills and payment dates were one day early. Every database transaction now uses `Asia/Dhaka`
  (`backend/src/config/db.js`), also behind Supabase's transaction pooler (port 6543), and new bill, payment,
  request and support numbers get the year in Bangladesh. No SQL file to run.
- **The Penalty page no longer calls an email *Failed* when it is not needed any more.** A bill that was paid, or whose
  penalty was waived, before the email went out now shows *Not needed*. It said to contact the customer.
- A database connection that breaks in the middle of a query no longer stops the API.
- Comments, docs and the Postman collection that still described the old due date (the 10th of the next month).

### Added
- Tests for phone numbers (showing, typing, searching), for the exact due date of full and part-month bills, for
  refusing to save a bill for a month other than last month, for the date in Bangladesh on a UTC server and on a
  connection with another time zone, for *Not needed*, and for a connection that breaks.

### Changed
- The old and new value of a profile change request are shown by one component, `RequestValue.jsx` (it was written twice).

## 10 Dec (afternoon)

### Changed
- **Generate bill: last month only.** The *Billing month* is a calendar that opens on last month and allows only
  last month (in December 2026: November 2026, from its 1st to its last day). Older months cannot be billed any more
  (`400 NOT_LAST_MONTH`), and this month's readings are billed next month.
- **Due 10 days after the bill is made** (it was the 10th of the next month).
- **Phone numbers** are written the same way everywhere: `+880 1712-345678` (a space after the country code, a
  dash after the first four digits). The phone box puts the dash in while you type; customer search also finds a
  phone typed that way. New `components/common/PhoneNumber.jsx` shows a saved number.

### Added
- *Add customer* (admin): an eye button to show or hide the password, like on the login card.

### Fixed
- **Generate bill** always shows last month's readings. The list holds 500 readings, newest first, so 500 or more
  readings of this month could hide last month's. Last month now comes first (`GET /bills/billable`).

## 10 Dec

Run the newest `database/15_band_rates_and_penalties.sql` on every database **before** the new backend starts
(also when `15` was run on 9 Dec). The backend checks this and does not start without it.

### Fixed
- **No penalty for a customer who paid online in time.** While the office still has to check the payment the bill gets
  no penalty and no penalty email. If the office rejects the payment, the penalty is added then.
- **Penalty emails that fail are tried again**, 6 tries in about 3 days. Before, a failed email was marked as done and
  *Check now and email* called it sent. The Penalty page now shows *Sent*, *Trying again*, *Failed* or *No email*, and
  the message after a check counts the emails that really went out. The inbox message is saved only once.
- **Raising the penalty rate from 0 no longer charges old late bills.** Bills that became late while the rate was 0
  stay without a penalty (`penalty_settings.penalties_from`), and bills that are already late when a rate is changed
  get the old rate.
- **Running `11_extra_features.sql` again no longer brings back the old late fee** (5 % of the unpaid amount). The
  penalty rules are only in `15` now.
- **Due date texts.** The website and the emails show the bill's own due date. They said "from the 1st to the 10th"
  also for part-month bills and bills made late, which are due on another day.
- **`reprice_unsent_bills()` runs only when `15` is installed for the first time**, and changes only bills that the
  activity log shows were never made on the website, so never sent to the customer.

### Added
- 22 tests for the points above, the band edges, the red zone and who may open the penalty pages. The old penalty test
  found no bill to check and always passed.

## 9 Dec

### Changed
- **Band rate bills.** Every unit of a bill is charged at the rate of the band (tariff slab) the month's total falls in:
  160 kWh → *Energy charge (৳8.50 each)*, 1,030 kWh → *Energy charge (1,030 kWh × ৳17.35)*. The bill, the Generate bill
  page, the bill email and the bill estimator on the first page all use it (`band_rate()` in `03` and the new `15`).
  Unpaid bills that were never sent to the customer (nothing paid or changed either) get the new price when `15`
  runs; a bill the customer already got keeps the amount they were told. The *units × rate* line is shown only when
  every unit was charged at that one rate, so older bills no longer show an average as if it were the rate.
- **One bill = one full month.** Generate bill has a *Billing month* list for readings that give the 1st to the last
  day of one month (`bill_period()`). Any other reading (a new connection, a late reading) can be billed as a
  **part month**, so its units are never lost: fixed charge for the days only, band chosen as if the units were used
  over 30 days (`calculate_part_month_bill()`).
- **Due on the 10th.** Bills are paid from the 1st to the 10th of the next month (sample data too).
- Faster first page: the fonts no longer hold the page back, and a saved login is checked in the background
  instead of showing a loading screen while the free API server wakes up.

### Added
- **Penalty system** (`database/15_band_rates_and_penalties.sql`, tables `penalty_settings` and `penalty_notices`).
  A bill not paid by the 10th gets a penalty: a percentage of the bill amount (5 % by default). The customer gets an
  email and an inbox message (only while the bill still has money to pay); after penalties 3 calendar months in a row
  (*red zone*) also a red zone email. Penalties that already existed when `15` was installed are never emailed, and
  an email that stopped half way is sent again after 15 minutes.
- Admin **Bills & Payments → Penalty**: penalty rate and red zone rule, totals, the bills with a penalty 50 at a time
  (email sent or not), red zone customers, *Check now and email*. API `GET /penalties`, `PUT /penalties/settings`,
  `POST /penalties/check`, `GET /bills/billable` (both lists one page at a time). An empty penalty rate is refused
  instead of turning into 0 %.
- The GitHub checks build the test database with `15` too.
- **My Dashboard**: red *Penalty* and *Red zone* chips in the welcome banner.
- Emails to the made-up `@example.com` sample customers are skipped (they can never arrive).

### Fixed
- My Dashboard on laptops and computers: the chips under *Welcome back* sit in two tidy columns (amount to pay and
  services on top, the red Penalty and Red zone chips below) instead of a ragged wrap.
- Top bar on small laptops (1024 px): the clock shows only the time, so it no longer covers the greeting.
- Admin Dashboard on phones: a long line in *Recent activity* no longer makes the page scroll sideways.

## 3 Dec

### Fixed
- Admin login works with the admin email `pums.admins@gmail.com` as well as the username `PUMSadmin`
  (the sample admin had an old placeholder email). Existing databases: run the one-line `UPDATE` in
  `docs/04_setup_guide.md` (troubleshooting table).
- Support problems reach the admins' inbox `pums.admins@gmail.com` (`SUPPORT_EMAIL`) and still show on the admin
  Support page. They were sent from that same address, and Gmail hides emails "sent to yourself", so website
  emails are now sent from the team's other address `pums.admin@gmail.com` (`EMAIL_FROM`). The backend start
  message shows the Support inbox and warns if both are the same; every Support email is logged (`[support] ...`).
  The office email no longer mentions the old 4-digit code.
- Printed bills and receipts: the date and time sit at the left corner and the page title at the right corner,
  lined up with the bill's edges (the browser's own header line is switched off). Still one A4 page, no empty
  second page, no coloured page background.

### Changed
- The top-bar name chip shows the customer's profile picture (it changes at once after a new upload or removal).
  New endpoint `GET /api/my/photo`.

## 30 Nov

### Changed
- Stronger site name for Google: `application-name` and `apple-mobile-web-app-title` say Sparkility.com, and the
  first page ends with "© 2026 Sparkility.com".
- Google search result: site name **Sparkility.com**, the Sparkility logo as the icon (favicon in several sizes,
  `favicon.ico`, Apple touch icon and `site.webmanifest`), title *Sparkility - Electricity Billing System* and the
  new description. The live clock no longer gives Google a date for the page ("2 days ago").
- Faster first page: the admin and customer menus load only after login, the background picture is half the size
  and starts loading at once on computers.
- First page polish (same colours, fonts and sections): the big "Sparkility" title is one solid colour,
  no colour blobs or floating chips in the hero, two hero buttons (sign up + demo), one icon colour on
  the Vision and Overview cards, sentence-case section labels and card titles, no coloured glows or
  coloured button shadows.

### Removed
- `frontend/public/favicon.svg` (replaced by the icons made from the Sparkility logo).

## 29 Nov

### Added
- The Sparkility admin logo (yellow bolt) as the admins' picture in the top bar
  (`frontend/public/brand/sparkility-admin-logo.jpg`); customers keep their initials.
- The new one-minute demo video (*Watch demo* on the first page), recorded with the 29 Nov changes.
- Google search: a clear title and description, a plain-text copy of the first page for search engines,
  `robots.txt`, `sitemap.xml` and a slot for the Google Search Console code (`frontend/index.html`).
- Login lock for customers: after 3 wrong passwords within 2 minutes the next login needs a 4-digit
  code from the email (no way around it; the code or a password reset ends the lock).
- Crop window for profile pictures (drag + zoom), and a 2 MB limit for the chosen file.
- Profile pictures in the admin Customers list (`GET /api/customers/:id/photo`, `photo_updated_at` in the list).
- **← Back tip** in the energy-saving tips.

### Changed
- `/` shows the public first page itself instead of jumping to `/login` (logged-in people still go to their home page).
- Customers log in with the password only (no code at every login).
- The Support form sends a problem straight away as Open with a ticket number (no email code).
  `POST /api/support/:id/verify` and `/resend` are gone.
- Dashboard **Refresh** keeps the old numbers until the new ones arrive, spins, refreshes the change
  requests too and says *Dashboard updated*.
- Bills and receipts print on A4 paper and fit on one page.
- On phones, form buttons sit on the left and every page has room at the bottom, so the round
  back-to-top button never covers a button or the last card.
- Dark mode: the wrong-tab warning on the login card is off-white (it was dark brown).
- My Profile: the electricity connection cards are centred on a laptop.
- Customers list strip: "3 new customers are added in the system. Data saved in the live database /
  <computer> (last copied ...)"; the private file path is no longer shown.
- Texts: Support intro, footer line, bill estimator note.

## 28 Nov

### Added
- Automated tests with Node's built-in test runner: API rules (25), API + database (29, only on a
  `*_test` database) and website helpers (15). GitHub runs them on every push, the integration tests
  against a fresh PostgreSQL 16 built from the SQL files.

### Changed
- All 41 screenshots in `docs/screenshots/` retaken with the new name Sparkility (made-up sample data only);
  the user guide now uses them, and the old `docs/images/` folder is gone.
- Repository tidy-up for review: new README, LICENSE (ISC), CONTRIBUTING, SECURITY, this changelog,
  issue and pull request templates, `.editorconfig` and a documentation index (`docs/README.md`).

### Removed
- `Project Documents/Project's UI Interface/` (UI change notes and screenshots). It is now in `.gitignore`.

## 27 Nov

### Added
- Customer profile pictures (`database/14_profile_photos.sql`).
- New name **Sparkility** with its logo and favicon (was *Power Utility Management System*).
- Wrong-tab warning on the login card; long lists show 50 rows at a time.

## 26 Nov

### Security
- Privacy check (`tools/privacy-check.mjs`) before every commit and push and on GitHub.
- Real sign-ups and the staff password hash removed from the SQL files and from the git history;
  staff logins are created locked (`npm run staff:password`).
- Website sign-ups are copied to the private, git-ignored `database/private/`.
- Real customers blurred in screenshots.

## 25 Nov

### Added
- Support form on the first page and the admin Support page (`13_support_and_deletions.sql`).
- *Delete permanently* for customers; sign-up rules for username, email and password;
  phone numbers with a country code; address with area and city; 4-digit email codes;
  live clock on the first page.

## 21 – 22 Nov

### Added
- Customer inbox and due reminders (`12_customer_inbox.sql`).
- Customer meter readings, price-band warning, bill calculator, Pay now, payment history and receipts,
  outage notices per area, replies on requests.

### Fixed
- Crashes on impossible dates and very large numbers.
- Old meter number kept on old bills after a meter replacement.

## 20 Nov

### Added
- Activity log, account statement, usage alerts, automatic late fees, outage notices and meter
  replacement (`11_extra_features.sql`), with their API, pages, Postman requests and docs.
- Automatic copy of website sign-ups (`10_auto_save.sql`).

## 18 – 19 Nov

### Added
- Account security: email confirmation at sign-up, forgot password, a login code for customers,
  profile change requests (`09_account_security.sql`); emails through Brevo.
- Website feedback form; Render-ready settings check.

## 10 – 12 Nov

### Added
- First version: database schema, sample data, Express API, React website with the 15 core features,
  Postman collection and documentation.
