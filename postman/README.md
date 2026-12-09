# Postman

| File | What it is |
| --- | --- |
| `Power-Utility-Management-System.postman_collection.json` | Every API endpoint (162 requests, 294 automatic checks) in 20 folders |
| `Local.postman_environment.json` | Variables: `baseUrl`, tokens and saved ids |

## Use it

1. Start the backend (`cd backend` → `npm run dev`).
2. Postman → **Import** → choose both files.
3. Top-right environment dropdown → choose **Sparkility - Local**.
4. Open **1. Auth → Login as Admin** (`PUMSadmin`; first type the staff password into the **adminPassword** value of the **Local** environment. Ask the team for it: it is never saved in GitHub, and the privacy check stops a commit that has it filled in) → **Send**. The token is saved automatically (`adminToken`).
   Then send **Login as Customer** (saves `customerToken`). Customers log in with the password only; a 4-digit email code is needed only after 3 wrong passwords in 2 minutes (folder 13 shows this login lock on the demo customer `tapas.saha`).
5. Send any other request. Admin requests use `{{adminToken}}` automatically (collection Authorization tab).

## Run everything at once

Right-click the collection → **Run collection** → **Run**. Fill in **adminPassword** first (step 4), then run: all 294 checks should be green (*Save now* needs `SAVE_CUSTOMERS_TO_SQL_FILE` on and *Send feedback* needs `BREVO_API_KEY`). The run leaves `tapas.saha` locked: log in as that customer and type the code from the email (or the backend terminal), or use *Forgot password?*, to unlock it.
Running it creates a few test records ("Test Customer", "Temporary Customer"). Run `database/00_reset.sql` … `04_sample_data.sql` again to start fresh (then `npm run staff:password` in `backend`).

## Folders

0 Health · 1 Auth · 2 Dashboard · 3 Customers · 4 Connections & Meters · 5 Meter Readings · 6 Bills & Payments ·
7 My (Customer portal) · 8 Complaint Management · 9 Reports · 10 Security checks · 11 Delete rules ·
12 Bill estimator (public) · 13 Account security & profile changes (+ login lock) · 14 Feedback (public) · 15 Extra features (activity log, statement, usage alerts, late fees, outage notices, meter replacement) ·
16 Customer readings, Pay now & inbox (customer readings + Verify, Pay now + confirm / reject, payments and receipts, replies, outage notices on My Dashboard, due reminders, inbox; needs `database/12_customer_inbox.sql`) ·
17 Support, sign-up rules & permanent delete (country list, wrong phone / reserved username / missing city, Support form (no code), admin Support list, Delete permanently; needs `database/13_support_and_deletions.sql`) ·
18 Profile pictures & login tabs (customer account on the Admin tab, set / show / fake / remove a profile picture; needs `database/14_profile_photos.sql`) ·
19 Penalty (the Penalty page, wrong rate / red zone (400), save the rules, check now and email, customer blocked (403), penalties on My Dashboard; needs `database/15_band_rates_and_penalties.sql`)

## Postman desktop (local files)

The `collections/` and `environments/` folders are the files the Postman desktop app keeps for this project. Their **Login** request also uses `PUMSadmin` and the `{{adminPassword}}` environment value, and the **Local** environment's `baseUrl` is `http://localhost:5000/api`. If Postman shows an older copy, re-import both files above.
