# 5. User guide

How to use each feature. Screenshots are in `docs/screenshots/` (taken on 30 Nov 2026: the first page and login from the live site, every logged-in page from a local copy with the made-up sample data).

## Logging in (features 1, 2)

Open http://localhost:5173. The first page has the login card on the right.

1. Pick **Customer** or **Admin** on the slide switch (Role Based Login: an account only works on its own tab). A customer who types their login on the Admin tab sees a yellow warning, *This is a customer account. Switch to the Customer tab to log in.*, with a button that switches tabs and keeps what was typed.
2. Type your **email or username** and password (demo logins: `PUMSadmin` / `<staff password>` on the Admin tab, `sumaiya.khanam` / `customer123` on the Customer tab). The eye button shows or hides the password.
3. New customers can press **Create an account** (or **Sign up** in the top bar). Sign up is for customers only; admin accounts are made by the system administrator.
   The sign-up form checks everything while you type (a green tick for each rule that is met):
   - **Username:** 3 to 20 characters, only letters, numbers, `.` and `_`, starting and ending with a letter or number, no `..` or `__`, not a system word like `admin` or `support`.
   - **Email:** a real-looking address such as `jane.doe@company.com` (no `..`, no spaces, an ending like `.com`).
   - **Password:** 8 to 64 characters with a capital and a small letter, a number and a symbol (or a passphrase of 3+ words), without your name, username, email or phone, and without easy patterns like `1234` or `qwerty`. Use a password you do not use anywhere else.
   - **Phone number:** pick the country code first (the box shows the code, e.g. **+880**, with the country name under it; Bangladesh is at the top of the list), then the number. Bangladeshi numbers must be mobile numbers (013 to 019).
   - **Address:** House / road is optional, but **Area** and **City** are both required.
   **Customers log in with the password only.** After **3 wrong passwords within 2 minutes** the login is **locked**, like GitHub: the next time the right password is typed, the card shows **Verify your identity** and a **4-digit code** is emailed to you (subject *[Sparkility] Sudo email verification code*), valid for 15 minutes and usable once. Type it and press **Verify**; the lock is then over. There is no way around the code (resetting the password with *Forgot password?* also ends the lock). No email? Check spam, or press **Send a new code** (once a minute). Admins log in with the password only.
4. After signing up, a **4-digit code** arrives by email. Type it in the box to confirm the email; you are then logged in. No email? Check spam, or press **Send a new code** (once a minute). The code works for 15 minutes.
5. **Forgot password?** (under the password box, Customer tab): type your **email or phone number** → a 4-digit code goes to the email saved on your account → type the code and a new password. Anyone still logged in with the old password is logged out.

Admins land on the **Admin panel**; customers land on the **Customer portal**. Each role only sees its own menu.
The top of the first page shows a **live clock** (today's date and the time). Scroll down for the Vision, the Overview (search box + category buttons), the **Bill estimator**, How it works, the FAQ, **Support** and contact details.

- **Support** (also in the top menu and under Explore at the bottom): anybody can describe a problem and attach one photo or PDF (2 MB). Press **Send my problem** and the problem goes straight to the office (no email code) (the admins' inbox `pums.admins@gmail.com` and the admin **Support** page) with a ticket number like SUP-2026-001. When the office solves it, the reply arrives by email.

- **Bill estimator**: pick Residential / Commercial and Single / Three Phase, type the units (or use the slider). The estimate comes from the database bill function: every unit at the rate of the band the total falls in.
- **▶ Watch demo** (next to *Explore services* and in *How it works*): a one-minute video tour of the website (updated 29 Nov 2026: password-only customer login, energy tips, dashboard Refresh).
- **Light / dark mode**: press the round **moon** button in the top bar (a **sun** in dark mode) to switch the whole website. The choice is remembered on this computer. Printed bills always stay light.

All money is shown in Bangladeshi Taka, for example **৳2,476.95**; big totals use lakh and crore (৳2.65 lakh).
**Log out** is in the top-right corner.

![Login](screenshots/02_login.jpg)

---

## Admin

### Dashboard (feature 3)

Four live numbers (customers, active services, unpaid bills, open complaints), a **billed vs collected** chart for the last 6 months, bills by status, the **latest 10 activities**, quick-action buttons and **Needs attention** (online payments to confirm, customer readings to check, overdue bills, complaints waiting, money to collect — click one to open the filtered list). **Refresh** (in the banner) loads the numbers, charts, activities and profile change requests again: the button spins, the old numbers stay until the new ones arrive, then *Dashboard updated* pops up.

On every page (Admin and Customer):

- The greeting and the dashboard banner follow the clock: morning, afternoon, evening (sunset) and night (moon and stars).
- The round picture in the top bar (computers and tablets): admins see the **Sparkility admin logo** (a yellow bolt), customers see their initials.
- The **bell** in the top bar: admins see what needs attention (online payments to confirm, readings customers sent, overdue bills, new complaints, profile changes). Customers see their **inbox**: new bills, due reminders, payments confirmed or not received, readings accepted or not, office replies, power notices and profile answers. Unread messages have an orange dot; opening one marks it read, **Mark all as read** clears the count. The browser tab shows the unread count, e.g. *(2) My Bills*.
- The thin **News** strip at the top scrolls announcements. Edit them in `frontend/src/components/layout/announcements.js`. The **X** hides it.

![Dashboard](screenshots/10_admin_dashboard.jpg)

### Customers (features 4, 5, 14)

- **Customers** menu → search by name, ID, phone or e-mail; filter by type and status.
- **Add customer** → fill the form. Tick *Create a login for this customer* to give them portal access.
- Click a row to open the **profile**: contact details, connections (meters), bills and requests.
- **Profile picture:** press the small camera button on the picture (or on the initials) and choose a JPG, PNG or WebP photo of **2 MB at most** (a bigger file shows *Profile Picture must be in 2 MB.*). The **Crop your picture** window opens: drag the picture to move it and use the **Zoom** slider, then **Save picture** (saved as a small 320 × 320 picture). **Remove picture** goes back to the initials. The picture also shows next to the name in the **Customers** list.
- The green strip above the list says how many customers were added on the website (e.g. *3 new customers are added in the system*) and that they are saved in the live database and on the team laptop (with the time of the last copy). Behind the scenes the laptop keeps them in `database/private/website_customers.sql`, a private file that never goes to GitHub; the screen never names it. On the live website an amber strip means some sign-ups are waiting for the laptop to be switched on (they are copied automatically). On the laptop you can also press **Save now**.
- Long lists (bills, readings, customers ...) show the first **50 rows**; **Show 50 more** at the bottom adds the next ones. Search and the filters always look through every record.
- ✏️ edits, 🗑️ deletes. A customer **with bills cannot be deleted** (that would erase billing history), so the app offers **Set as Inactive** instead.
- The newest customers are at the top; people who joined in the last 7 days have a green **New** label.
- After a customer signs up, the sign-up card shows their new customer number (e.g. *CUST-201*).

![Customers](screenshots/11_customers.jpg)

### Connections & meters (features 6, 7)

- **Connections & Meters** → list of every service with its meter and last reading.
- **New connection** (or *Add connection* on a customer profile). Leave *Meter number* empty to create one automatically (MET-####).
- Open a connection to see the **meter card** (number, status, odometer of the last reading), meter information, a consumption chart, all readings and bills.
- **Replace meter** (on a connection): type the old meter's final reading, the new meter number (empty = automatic) and its start reading. The old meter's last reading is saved, the history appears under **Meter replacements**, and the next reading starts from the new meter's start reading.

![Connection details](screenshots/18_connection_details.jpg)

### Meter readings (feature 8)

- **Meter Readings → Enter reading** → choose the meter. The **previous reading is filled in automatically** from the last reading.
- Type the current reading. The live box shows the consumption. The current reading can never be lower than the previous one.
- After saving, click **Generate bill now**.
- The *Waiting for a bill* tab lists readings that have no bill yet.
- A reading far from the meter's usual use shows a warning after saving. **Usage alerts** (button on *Meter Readings*) lists every reading whose use per day is more than double or less than a third of usual. Check them before billing.
- The **Sent by customers** tab lists readings customers typed in themselves (*Pending*). **Verify** makes it count (it can be billed straight away); **Reject** asks for an optional note. Either way the customer gets an inbox message. A Pending reading is never billed.

![Reading entry](screenshots/21_reading_entry.jpg)

### Bills (features 9, 10, 11)

- **Bills & Payments → Generate bill** → the **Billing month** calendar opens on **last month** and only last month can be chosen (in December 2026: November 2026, from its 1st to its last day); older months cannot be billed any more, and this month's readings are billed next month. Then choose a reading. A bill normally covers **one full month** (the 1st to the last day), so take the meter readings on the **1st of each month**; readings that do not give a full month (a new connection, a late reading) are listed in an amber box and can be billed there as a **part month**: the fixed charge is for the days only. The amounts are calculated by the database **before** you save: fixed charge + energy charge (**every unit at the rate of its band**, e.g. *Energy charge (৳8.50 each)*) + VAT. The customer has **10 days from the day the bill is made** (the page shows the due date).
- The bill list shows amount, due date and status; filter with the status chips or search.
- Every new bill is **emailed** to the customer (if they have an email address). The message after *Generate* says whether the email went out.
- **Mark paid** → choose the method (cash, mobile banking …) → the bill becomes **Paid** (a green tick and confetti confirm it).
  **Mark unpaid** removes the payment again.
- A bill not paid by its due date becomes **Overdue** and gets a **penalty** once, automatically: a percentage of the bill amount (5 % by default). The bill shows it under the total, e.g. *Penalty (5% of the bill)*. **Waive penalty** (on the bill, with a reason) cancels it. A bill the customer paid online **in time** gets no penalty while the payment waits for you; if you reject the payment, the penalty is added.
- **Bills & Payments → Penalty** (also on the Generate bill page): set the **penalty rate** (% of the bill amount; 0 = no penalties, and bills that become late while it is 0 never get one) and after how many months in a row a customer is in the **red zone** (3 by default). The page lists every bill with a penalty (and whether the customer got the email) and the red zone customers. The customer gets an email and an inbox message for each penalty, and a **red zone notice** by email when they get a penalty month after month. **Check now and email** does it at once (the backend also does it every 30 minutes) and says how many emails really went out. The **Email** column shows *Sent*, *Trying again* (the email did not go out and is tried again automatically, 6 times in about 3 days), *Failed* (given up: contact the customer), *Not needed* (no email went out, and the bill is paid or the penalty waived now), *No email* (no email address, inbox message only) or *Earlier* (from before penalty emails started).
- **Paid online:** when a customer uses *Pay now*, the bill shows **Check** and a green box *The customer paid … online* with the method and transaction reference. Check the money arrived, then **Confirm payment** (the bill becomes Paid, the customer gets the receipt) or **Not received** (optional note; the bill stays unpaid). The **Paid online** chip lists every bill waiting for this.
- **Send due reminders** puts a message in the inbox of every customer whose bill is overdue or due in the next 3 days (and emails them). Pressing it again within 3 days does not remind the same bill twice.
- Open a bill to see the printable invoice → **Print** (or *Save as PDF* in the print window). The printed copy keeps the logo and colours and fits on **one A4 page** (the print window picks A4 by itself). The top line shows the print date and time at the left and the page name at the right, lined up with the bill; receipts print the same way.

![Generate bill](screenshots/24_generate_bill.jpg)
![Bill](screenshots/25_bill_with_late_fee.jpg)

### Account statement

On a customer profile → **View statement**: every bill, late fee and payment in date order with the balance after each line, like a bank statement. **Print** gives a paper copy.

### Outage notices

**Outage Notices** (menu) → **New notice**: title, area, when the power goes off and comes back. Notices that have not ended yet scroll in the news strip at the top for staff **and** customers. Customers whose address contains the **first place of the area** (e.g. *Mirpur 10* in *Mirpur 10, Dhaka*) also see it on **My Dashboard** and get an inbox message; type **All areas** to tell everyone. The list shows how many customers each notice reaches. Click a notice to edit it.

### Activity log

**Activity Log** (menu): who changed what and when, for customers, meters, readings, bills, payments, requests and notices. Filter by area or action, or search a bill / customer / meter number or a person's name. The database writes it by itself, so nothing is missed.

### Profile change requests

At the bottom of the **Dashboard** (and in *Needs attention* and the bell): customers' requests to change their email, phone, customer type or connection type. Each card shows old → new value and the reason.
**Approve** makes the change at once (an approved email also becomes the customer's login email). **Reject** asks for an optional note for the customer. Either way the customer gets an email.

### Complaints (feature 13)

- **Complaints** → the four coloured cards count Pending / In Progress / Resolved / Cancelled (click one to filter).
- Open a request → change **status**, **priority**, **assigned staff**, write a **resolution note** (required to resolve), and add notes to the conversation.

![Complaint](screenshots/28_complaint_details.jpg)

### Reports (feature 15)

Totals (billed, collected, outstanding, VAT), customers by type, **top customers** (from the `customer_billing_summary` view), billed per month, bills by status, collected per month, payment methods and the latest payments. **Print** gives a paper copy.

![Reports](screenshots/29_reports.jpg)

---

## Customer

- **My Dashboard**: a red **Penalty** chip in the welcome banner when a bill was not paid by its due date, and a red **Red zone** chip after penalties several months in a row (click one to open My Bills); amount due, overdue bills, open requests, active services, **Alerts** (a bill overdue or due in 3 days, a new bill since your last visit, an office reply, a payment being checked: click one to open it), **Power notices** (outage notices for your area), kWh used per month, latest bill, a **usage gauge** for the latest month (green / amber / red) with a *compared to last month* badge, and **energy-saving tips** (**← Back tip** / **Next tip →**).
- **Meter & Usage**: type the number on your meter (**Send reading**). It waits as *Pending* until the office checks it. You see **this month so far** (kWh since the last official reading), how much a full month will be at this pace and the **bill it is heading for**, plus a warning before the price per kWh goes up (home tariffs have price bands, and every unit of the month costs the rate of the band the total falls in). Below: your last readings and a **bill calculator** with **Count my appliances** (fans, lights, fridge, AC … × hours a day → kWh a month). The calculator and the appliance helper are also on the first page, no login needed.
- **My Bills**: every bill with its payment status; open one for the full printable bill. Each bill shows its **due date** (10 days after the bill was made); a bill paid later shows its **penalty** (e.g. 5 % of the bill), and you get an email about it. **Pay now** (demo): choose *Mobile Banking* or *Card*, pay, then type the **transaction reference** from your payment message. You never type a card number or PIN. The full balance is paid; the bill says *Your payment is being checked* until the office confirms it.
- **My Payments**: every payment (being checked, completed, not received) with totals. **Receipt** opens a printable receipt with a *PAID* stamp (*Print / Save as PDF*).
- **My Statement**: all your bills and payments in date order with the balance after each one.
- **My Requests → New request**: choose what it is about, how urgent, describe it. Follow the progress bar (Pending → In Progress → Resolved) and staff replies. While it is open you can **reply** to the office at the bottom of *Updates*.
- **My Profile**: contact details and meters (the meter numbers roll up like a real meter). Press the camera button on your picture to add or change your **profile picture**; it also shows next to your name in the top bar.
- **Give Feedback** (also at the bottom of the first page, no login needed): choose 1-5 stars and a topic, write what you think. Each message is emailed to the team.
  - **Edit my details**: change your **name and address** straight away.
  - **Request a change**: a new **email, phone number, customer type** or a meter's **connection type** needs the office's OK. The request appears under **My change requests** as *Pending*, then *Approved* or *Rejected* (with the office's note). You also get an email with the answer.

![Customer dashboard](screenshots/40_my_dashboard.jpg)
![New request](screenshots/46_new_request.jpg)
