# Contributing to Sparkility

Thanks for helping. This is a beginner team's first full-stack project, so the rules are simple and
the code should stay easy to read and explain in a viva.

## 1. Set up

Follow [docs/04_setup_guide.md](docs/04_setup_guide.md). Running `npm install` in `backend/` also
switches on the git hooks that run the privacy check before every commit and push.

## 2. Work on a branch

```bash
git checkout main
git pull
git checkout -b feature/short-name      # or fix/short-name, docs/short-name
```

Never push straight to `main`: it is the live site.

## 3. Build one feature end to end

Do the steps in this order, and only start the next when the current one works:

1. **SQL**: write and try the query in pgAdmin.
2. **API**: route in `backend/src/routes/`, logic in the matching controller.
3. **Postman**: add the request to the collection and send it.
4. **Page**: function in `frontend/src/api/`, the page, its route in `App.jsx` and the menu.
5. **Docs**: one line in `docs/03_api_reference.md` (and the user guide if a screen changed).

Do not add, remove or rename tables or columns unless the team agreed. Do not add new libraries
without asking the team.

## Code conventions

The stack is fixed: React 19 + Vite + Tailwind CSS v4 + Chart.js + React Router on the website (plain JavaScript,
`fetch`, no UI kit), Node.js + Express 5 with plain SQL through `pg` on the API (no ORM), PostgreSQL in the database.
Keep the code simple enough to explain in a viva: short functions, clear names, a comment where the "why" is not obvious.

### API (backend)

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

### Website (frontend)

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

## 4. Check your work

```bash
cd frontend && npm run lint && npm test && npm run build   # no errors, no warnings, tests pass
cd backend  && npm test && npm run db:test                 # API unit tests, database reachable
node tools/privacy-check.mjs                     # no real people's data or secrets
```

Changed the API or the database? Also run the integration tests on your **test** database
(`DB_NAME=power_utility_test npm run test:integration`, see docs/06_testing_report.md).
A new feature gets a test too: a unit test for a new rule, an integration test for a new endpoint.

Open the changed pages in the browser as **admin and as customer**.

## 5. Commit

- Small commits, one idea each, written as a short command: `Add customer sign-up API`,
  `Fix due date on the bill list`.
- Before committing, run `git status` and make sure no `.env`, `node_modules/` or `dist/` is staged.
- Never use `--no-verify`. If the privacy check stops you, remove what it found.
- New pictures or documents: look at them first (no real people; blur real customers), then
  `node tools/privacy-check.mjs --mark-checked "path/to/file.png"` and commit the updated list.

## 6. Open a pull request

Push your branch and open a pull request to `main`. Fill in the template, wait for the green
**Checks**, and ask a teammate to review. Merge only after the review.

## Reporting bugs and ideas

Use the **Issues** tab and pick *Bug report* or *Feature request*. Security problems go by email:
see [SECURITY.md](SECURITY.md).
