-- =====================================================================
-- Sparkility - 15_band_rates_and_penalties.sql   (9 Dec 2026, changed 10 Dec 2026)
--
-- Run after 14_profile_photos.sql. Safe to run more than once.
-- Ran the copy of 9 Dec already? Run this one too: the backend needs its new columns.
--
-- 1. BAND RATE BILLS. All units of a bill are charged at the rate of the band
--    (tariff slab) the total falls in:
--      160 kWh   -> 76-200 band      -> 160 x 8.50
--      1,030 kWh -> "above 600" band -> 1,030 x 17.35
--    band_rate() and calculate_bill_amount() are the same as in 03 and 11; they
--    are repeated here so an EXISTING database gets them without a rebuild.
--    Unpaid bills that were certainly never sent to the customer get the new price
--    too, ONCE, when this file is installed: reprice_unsent_bills().
--    A bill the customer was sent, or may have been sent, keeps the amount they were told.
--
-- 2. ONE BILL = ONE FULL MONTH. bill_period() gives the period of a reading
--    (previous reading .. the day before this one), whether it is one full month
--    (1st to the last day) and a due date that new bills no longer use: since
--    10 Dec 2026 a bill is due 10 days after the day it is made.
--    The backend makes bills for last month only, normally a full month. A reading that is not a full month
--    (a new connection, a reading taken late, readings from before this change)
--    can be billed by an admin as a PART-MONTH bill, so its units are never lost:
--    calculate_part_month_bill() charges the fixed charge for the days only and
--    picks the band as if the units were used over a 30-day month.
--
-- 3. PENALTIES (the team's penalty system). A bill that is not paid by its due date
--    gets a penalty: a percentage of the bill amount. No penalty for
--      - a bill the customer paid online in time, while the office still has to confirm it
--      - a bill that became late while the penalty rate was 0
--    Adds TWO new tables (the original tables in 01 and 02 are not changed):
--      penalty_settings : ONE row with the penalty rate (%) and after how many
--                         months in a row a customer is in the red zone.
--                         Admins change it on the Penalty page.
--      penalty_notices  : which penalty / red zone emails were sent, so a
--                         customer gets each email only once. Penalties from
--                         BEFORE this file was installed are marked as done
--                         without an email (no flood of old penalty emails).
--    apply_late_fees() now takes the % of the BILL AMOUNT, check_overdue_bills()
--    uses the rate from penalty_settings, and the view customer_penalty_status
--    shows each customer's penalties and red zone.
-- =====================================================================


-- =====================================================================
-- 1. Band rate bills
-- =====================================================================
CREATE OR REPLACE FUNCTION band_rate(p_tariff_id UUID, p_units INTEGER)
RETURNS DECIMAL(10,2) AS $$
    SELECT COALESCE(
        -- the last band that starts at or below the units
        (SELECT s.rate_per_unit FROM tariff_slabs s
         WHERE s.tariff_id = p_tariff_id AND s.start_unit <= p_units
         ORDER BY s.slab_order DESC LIMIT 1),
        -- (0 units, or a tariff whose first band starts above 0: the first band)
        (SELECT s.rate_per_unit FROM tariff_slabs s
         WHERE s.tariff_id = p_tariff_id
         ORDER BY s.slab_order LIMIT 1)
    );
$$ LANGUAGE sql STABLE;

-- The tariff in force on p_on_date (same choice as in 11). No row: every column is NULL.
CREATE OR REPLACE FUNCTION bill_tariff(p_customer_type VARCHAR, p_connection_type VARCHAR, p_on_date DATE)
RETURNS tariffs AS $$
    SELECT t.*
    FROM tariffs t
    WHERE t.customer_type = p_customer_type
      AND t.connection_type = p_connection_type
      AND t.is_active = TRUE
      AND (t.effective_to IS NULL OR t.effective_to >= COALESCE(p_on_date, CURRENT_DATE))
    ORDER BY (t.effective_from <= COALESCE(p_on_date, CURRENT_DATE)) DESC,
             CASE WHEN t.effective_from <= COALESCE(p_on_date, CURRENT_DATE) THEN t.effective_from END DESC,
             t.effective_from ASC
    LIMIT 1;
$$ LANGUAGE sql STABLE;

-- One full month: units x band rate + fixed charge + VAT
CREATE OR REPLACE FUNCTION calculate_bill_amount(
    p_customer_type   VARCHAR,
    p_connection_type VARCHAR,
    p_consumption     INTEGER,
    p_on_date         DATE
)
RETURNS TABLE(
    fixed_charge    DECIMAL(12,2),
    variable_charge DECIMAL(12,2),
    tax_amount      DECIMAL(12,2),
    total_amount    DECIMAL(12,2)
) AS $$
#variable_conflict use_column
DECLARE
    v_tariff   tariffs;
    v_variable DECIMAL(12,2);
    v_tax      DECIMAL(12,2);
BEGIN
    IF p_consumption IS NULL OR p_consumption < 0 THEN
        RAISE EXCEPTION 'Consumption must be 0 or more (got %)', p_consumption;
    END IF;

    v_tariff := bill_tariff(p_customer_type, p_connection_type, p_on_date);
    IF v_tariff.id IS NULL THEN
        RAISE EXCEPTION 'No active tariff found for % / %', p_customer_type, p_connection_type;
    END IF;

    -- Energy charge: all units x the rate of the band they fall in
    v_variable := p_consumption * band_rate(v_tariff.id, p_consumption);
    -- VAT on (fixed + energy)
    v_tax := ROUND((v_tariff.fixed_charge + v_variable) * v_tariff.tax_rate / 100, 2);

    RETURN QUERY SELECT v_tariff.fixed_charge, v_variable, v_tax, v_tariff.fixed_charge + v_variable + v_tax;
END;
$$ LANGUAGE plpgsql;

-- A PART-MONTH bill (any period that is not the 1st to the last day of one month).
-- A month counts as 30 days:
--   fixed charge : fixed charge x days / 30
--   band         : the band of the units the customer would use in 30 days
--                  (60 kWh in 16 days = 113 kWh a month -> the 76-200 band)
--   energy       : ALL units x that band's rate, then VAT on (fixed + energy)
-- Tariff: the one in force at the end of the period (same as a full month).
CREATE OR REPLACE FUNCTION calculate_part_month_bill(
    p_customer_type   VARCHAR,
    p_connection_type VARCHAR,
    p_consumption     INTEGER,
    p_period_start    DATE,
    p_period_end      DATE
)
RETURNS TABLE(
    fixed_charge    DECIMAL(12,2),
    variable_charge DECIMAL(12,2),
    tax_amount      DECIMAL(12,2),
    total_amount    DECIMAL(12,2)
) AS $$
#variable_conflict use_column
DECLARE
    v_days     INTEGER;
    v_monthly  INTEGER;
    v_tariff   tariffs;
    v_fixed    DECIMAL(12,2);
    v_variable DECIMAL(12,2);
    v_tax      DECIMAL(12,2);
BEGIN
    IF p_consumption IS NULL OR p_consumption < 0 THEN
        RAISE EXCEPTION 'Consumption must be 0 or more (got %)', p_consumption;
    END IF;
    v_days := p_period_end - p_period_start + 1;
    IF v_days IS NULL OR v_days < 1 THEN
        RAISE EXCEPTION 'The billing period must be at least one day (got % to %)', p_period_start, p_period_end;
    END IF;

    v_tariff := bill_tariff(p_customer_type, p_connection_type, p_period_end);
    IF v_tariff.id IS NULL THEN
        RAISE EXCEPTION 'No active tariff found for % / %', p_customer_type, p_connection_type;
    END IF;

    v_monthly  := ROUND(p_consumption * 30.0 / v_days);
    v_fixed    := ROUND(v_tariff.fixed_charge * v_days / 30.0, 2);
    v_variable := p_consumption * band_rate(v_tariff.id, v_monthly);
    v_tax      := ROUND((v_fixed + v_variable) * v_tariff.tax_rate / 100, 2);

    RETURN QUERY SELECT v_fixed, v_variable, v_tax, v_fixed + v_variable + v_tax;
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION band_rate(UUID, INTEGER) SET search_path = public, pg_temp;
ALTER FUNCTION bill_tariff(VARCHAR, VARCHAR, DATE) SET search_path = public, pg_temp;
ALTER FUNCTION calculate_bill_amount(VARCHAR, VARCHAR, INTEGER, DATE) SET search_path = public, pg_temp;
ALTER FUNCTION calculate_part_month_bill(VARCHAR, VARCHAR, INTEGER, DATE, DATE) SET search_path = public, pg_temp;

-- New price for unpaid bills that were NEVER SENT to the customer. A bill made on the website is
-- always sent, so only a bill that the activity log (audit_log) shows was added WITHOUT the
-- website (by an SQL file, changed_by is empty) counts as never sent, and only with no "New bill"
-- message, no payment, no penalty and no waiver. A bill from before the activity log is left
-- alone: nobody can tell whether the customer got it.
-- Returns how many bills changed. Runs once, in the first-install block at the end of part 3.
CREATE OR REPLACE FUNCTION reprice_unsent_bills()
RETURNS INTEGER AS $$
DECLARE
    v_changed INTEGER;
BEGIN
    UPDATE bills b
    SET fixed_charge = n.fixed_charge,
        variable_charge = n.variable_charge,
        tax_amount = n.tax_amount,
        total_amount = n.total_amount
    FROM (
        SELECT ub.id, calc.*
        FROM bills ub
        JOIN connections co ON co.id = ub.connection_id
        JOIN customers c ON c.id = co.customer_id
        JOIN meter_readings mr ON mr.connection_id = ub.connection_id
                              AND mr.reading_date = ub.billing_period_end + 1
                              AND mr.status = 'Verified'
        CROSS JOIN LATERAL calculate_bill_amount(c.customer_type, co.connection_type,
                                                 mr.current_reading - mr.previous_reading,
                                                 ub.billing_period_end) AS calc
        WHERE ub.status IN ('Unpaid', 'Overdue')
          -- full months only: a part-month bill is priced by calculate_part_month_bill()
          AND ub.billing_period_start = date_trunc('month', ub.billing_period_end)::date
          AND ub.billing_period_end = (date_trunc('month', ub.billing_period_end) + INTERVAL '1 month - 1 day')::date
          AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.bill_id = ub.id)
          AND NOT EXISTS (SELECT 1 FROM bill_adjustments a WHERE a.bill_id = ub.id)
          AND NOT EXISTS (SELECT 1 FROM notifications nt WHERE nt.ref_id = ub.id AND nt.kind = 'bill')
          AND EXISTS (SELECT 1 FROM audit_log al
                      WHERE al.table_name = 'bills' AND al.record_id = ub.id
                        AND al.action = 'INSERT' AND al.changed_by IS NULL)
    ) AS n
    WHERE n.id = b.id
      AND b.total_amount <> n.total_amount;

    GET DIAGNOSTICS v_changed = ROW_COUNT;
    RETURN v_changed;
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION reprice_unsent_bills() SET search_path = public, pg_temp;


-- =====================================================================
-- 2. One bill = one full month
-- =====================================================================
--   period_start : the previous verified reading (or one month before, for a first reading)
--   period_end   : the day before this reading
--   full_month   : TRUE when the period is exactly one month, from the 1st to the last day
--                  (readings taken on the 1st of each month)
--   due_date     : NOT used for new bills since 10 Dec 2026: the backend makes them due 10 days
--                  after the day they are made (backend/src/controllers/bills.controller.js).
--                  It is the old rule: 10 days after the period ends, or 10 days from today
--                  when that day has passed
CREATE OR REPLACE FUNCTION bill_period(p_connection_id UUID, p_reading_date DATE)
RETURNS TABLE(period_start DATE, period_end DATE, full_month BOOLEAN, due_date DATE) AS $$
    WITH d AS (
        SELECT COALESCE(
                 (SELECT MAX(prev.reading_date) FROM meter_readings prev
                  WHERE prev.connection_id = p_connection_id AND prev.status = 'Verified'
                    AND prev.reading_date < p_reading_date),
                 (p_reading_date - INTERVAL '1 month')::date
               ) AS period_start,
               p_reading_date - 1 AS period_end
    )
    SELECT period_start,
           period_end,
           period_start = date_trunc('month', period_end)::date
             AND period_end = (date_trunc('month', period_end) + INTERVAL '1 month - 1 day')::date,
           CASE WHEN period_end + 10 >= CURRENT_DATE THEN period_end + 10 ELSE CURRENT_DATE + 10 END
    FROM d;
$$ LANGUAGE sql STABLE;

ALTER FUNCTION bill_period(UUID, DATE) SET search_path = public, pg_temp;


-- =====================================================================
-- 3. Penalties
-- =====================================================================

-- ONE row (id = 1): the penalty rate and the red zone rule
CREATE TABLE IF NOT EXISTS penalty_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    rate_percent DECIMAL(5,2) NOT NULL DEFAULT 5 CHECK (rate_percent >= 0 AND rate_percent <= 50), -- 0 = no new penalties
    red_zone_months INTEGER NOT NULL DEFAULT 3 CHECK (red_zone_months BETWEEN 2 AND 12),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
INSERT INTO penalty_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
-- When the penalty emails started (set once, at the end of this file). Penalties added
-- BEFORE this time are never emailed (mark_existing_penalty_notices() below), so installing
-- this file does not send every customer an email about old penalties, some paid long ago.
ALTER TABLE penalty_settings ADD COLUMN IF NOT EXISTS notices_since TIMESTAMP WITH TIME ZONE;
-- Only bills due on or after this day can get a penalty (empty = every bill). Set by the trigger
-- below when the rate goes from 0 to more than 0: bills that became late while the rate was 0
-- stay without a penalty for ever, they are not charged afterwards.
ALTER TABLE penalty_settings ADD COLUMN IF NOT EXISTS penalties_from DATE;

CREATE OR REPLACE FUNCTION set_penalties_from()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.rate_percent = 0 AND NEW.rate_percent > 0 THEN
        NEW.penalties_from := CURRENT_DATE;   -- a bill due today is not late yet
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION set_penalties_from() SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trigger_set_penalties_from ON penalty_settings;
CREATE TRIGGER trigger_set_penalties_from
BEFORE UPDATE ON penalty_settings
FOR EACH ROW EXECUTE FUNCTION set_penalties_from();

-- The penalty and red zone emails that were sent (each one only once)
CREATE TABLE IF NOT EXISTS penalty_notices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    bill_id UUID REFERENCES bills(id) ON DELETE CASCADE,  -- the bill with the penalty (empty for a red zone notice)
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('Penalty', 'Red zone')),
    bill_month DATE NOT NULL,                             -- the month of the bill (its 1st day)
    emailed BOOLEAN NOT NULL DEFAULT FALSE,               -- TRUE when the email really went out
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()     -- when the notice was claimed
);
-- done_at      : when the notice was finished: the email went out, the customer has no email
--                address, or the last try failed. Empty = still being sent, or tried again later.
-- skipped      : TRUE for a penalty / red zone from before notices_since: no email was sent on purpose.
-- in_inbox     : TRUE when the customer's inbox message was saved (so a new try adds no second one).
-- failed_tries : how many times the email service did not take the email.
-- next_try_at  : not before this time. Empty = 15 minutes after created_at (the server stopped half way).
--                How often and how long it tries: backend/src/utils/penalties.js
ALTER TABLE penalty_notices ADD COLUMN IF NOT EXISTS done_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE penalty_notices ADD COLUMN IF NOT EXISTS skipped BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE penalty_notices ADD COLUMN IF NOT EXISTS in_inbox BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE penalty_notices ADD COLUMN IF NOT EXISTS failed_tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE penalty_notices ADD COLUMN IF NOT EXISTS next_try_at TIMESTAMP WITH TIME ZONE;
-- one penalty email per bill, one red zone email per customer and month
CREATE UNIQUE INDEX IF NOT EXISTS penalty_notices_one_per_bill
    ON penalty_notices(bill_id) WHERE kind = 'Penalty';
CREATE UNIQUE INDEX IF NOT EXISTS penalty_notices_one_red_zone_per_month
    ON penalty_notices(customer_id, bill_month) WHERE kind = 'Red zone';

-- A penalty is p_percent % of the BILL AMOUNT (the bill total), added once per bill.
-- Not for a bill with an online payment made by the due date that waits for the office: when the
-- office confirms it the bill is Paid, when the office rejects it the next check adds the penalty.
CREATE OR REPLACE FUNCTION apply_late_fees(p_percent NUMERIC DEFAULT 5)
RETURNS INTEGER AS $$
DECLARE
    v_added INTEGER;
BEGIN
    INSERT INTO bill_adjustments (bill_id, adjustment_type, amount, reason)
    SELECT b.id,
           'Penalty',
           ROUND(b.total_amount * p_percent / 100, 2),
           'Penalty: ' || TRIM(TO_CHAR(p_percent, 'FM990.##'), '.') || ' % of the bill amount, not paid by '
               || TO_CHAR(b.due_date, 'DD Mon YYYY')
    FROM bills b
    WHERE b.status = 'Overdue'
      AND ROUND(b.total_amount * p_percent / 100, 2) >= 0.01
      AND NOT EXISTS (SELECT 1 FROM bill_adjustments a WHERE a.bill_id = b.id AND a.adjustment_type = 'Penalty')
      AND NOT EXISTS (SELECT 1 FROM payments p
                      WHERE p.bill_id = b.id AND p.status = 'Pending' AND p.payment_date <= b.due_date)
      AND b.due_date >= COALESCE((SELECT ps.penalties_from FROM penalty_settings ps WHERE ps.id = 1), b.due_date)
    ON CONFLICT (bill_id) WHERE adjustment_type = 'Penalty' DO NOTHING;

    GET DIAGNOSTICS v_added = ROW_COUNT;
    RETURN v_added;
END;
$$ LANGUAGE plpgsql;

-- Marks late bills Overdue and adds their penalty at today's rate
CREATE OR REPLACE FUNCTION check_overdue_bills()
RETURNS VOID AS $$
BEGIN
    UPDATE bills
    SET status = 'Overdue'
    WHERE status IN ('Unpaid', 'Partially Paid')
      AND due_date < CURRENT_DATE;

    PERFORM apply_late_fees(COALESCE((SELECT rate_percent FROM penalty_settings WHERE id = 1), 5));
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION apply_late_fees(NUMERIC) SET search_path = public, pg_temp;
ALTER FUNCTION check_overdue_bills() SET search_path = public, pg_temp;

-- Each customer's penalties:
--   penalty_months        : months with a penalty (that was not waived)
--   months_in_a_row       : penalties in CALENDAR months in a row, counted back from the customer's
--                           latest month (only months whose due date has passed count). A month
--                           without a penalty, or without a bill at all, ends the row.
--   unpaid_penalty_bills / unpaid_penalty_amount : penalised bills that still have money to pay
--   red_zone              : months_in_a_row reached red_zone_months (3 by default)
CREATE OR REPLACE VIEW customer_penalty_status
WITH (security_invoker = true) AS
WITH months AS (
    SELECT co.customer_id,
           date_trunc('month', b.billing_period_start)::date AS bill_month,
           BOOL_OR(bb.late_fee > bb.waived)                  AS penalised
    FROM bills b
    JOIN connections co ON co.id = b.connection_id
    JOIN bill_balance bb ON bb.bill_id = b.id
    WHERE b.due_date < CURRENT_DATE
    GROUP BY co.customer_id, date_trunc('month', b.billing_period_start)
),
numbered AS (
    SELECT *,
           ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY bill_month DESC) AS n,   -- 1 = latest month
           MAX(bill_month) OVER (PARTITION BY customer_id)                      AS latest
    FROM months
),
-- in_row: penalised AND exactly n-1 calendar months before the latest month
-- (a missing month makes this and every older row false)
checked AS (
    SELECT *,
           penalised AND bill_month = (latest - (n - 1) * INTERVAL '1 month')::date AS in_row
    FROM numbered
),
streaks AS (
    SELECT customer_id,
           COUNT(*) FILTER (WHERE penalised)                               AS penalty_months,
           COALESCE(MIN(n) FILTER (WHERE NOT in_row) - 1, COUNT(*))        AS months_in_a_row,
           MAX(bill_month)                                                 AS latest_month
    FROM checked
    GROUP BY customer_id
),
unpaid AS (
    SELECT co.customer_id,
           COUNT(*)                         AS unpaid_penalty_bills,
           SUM(bb.late_fee - bb.waived)     AS unpaid_penalty_amount
    FROM bills b
    JOIN connections co ON co.id = b.connection_id
    JOIN bill_balance bb ON bb.bill_id = b.id
    WHERE bb.late_fee > bb.waived AND bb.balance > 0
    GROUP BY co.customer_id
)
SELECT s.customer_id,
       s.penalty_months::INTEGER,
       s.months_in_a_row::INTEGER,
       s.latest_month,
       COALESCE(u.unpaid_penalty_bills, 0)::INTEGER AS unpaid_penalty_bills,
       COALESCE(u.unpaid_penalty_amount, 0)         AS unpaid_penalty_amount,
       s.months_in_a_row >= ps.red_zone_months      AS red_zone
FROM streaks s
JOIN penalty_settings ps ON ps.id = 1
LEFT JOIN unpaid u ON u.customer_id = s.customer_id;

-- Penalties and red zones from BEFORE notices_since get a 'skipped' notice (done, no email),
-- so the backend never emails them. Safe to run again: a penalty added after notices_since
-- is left alone, so its customer still gets the email. Returns how many notices it added.
CREATE OR REPLACE FUNCTION mark_existing_penalty_notices()
RETURNS INTEGER AS $$
DECLARE
    v_since TIMESTAMP WITH TIME ZONE := (SELECT notices_since FROM penalty_settings WHERE id = 1);
    v_bills INTEGER;
    v_red   INTEGER;
BEGIN
    -- Penalties added before the notices started
    INSERT INTO penalty_notices (customer_id, bill_id, kind, bill_month, emailed, skipped, done_at)
    SELECT co.customer_id, b.id, 'Penalty', date_trunc('month', b.billing_period_start)::date, FALSE, TRUE, NOW()
    FROM bills b
    JOIN connections co ON co.id = b.connection_id
    JOIN bill_adjustments a ON a.bill_id = b.id AND a.adjustment_type = 'Penalty'
    WHERE a.created_at < v_since
    ON CONFLICT (bill_id) WHERE kind = 'Penalty' DO NOTHING;
    GET DIAGNOSTICS v_bills = ROW_COUNT;

    -- Customers already in the red zone whose latest month's penalties are all from before then
    INSERT INTO penalty_notices (customer_id, bill_id, kind, bill_month, emailed, skipped, done_at)
    SELECT s.customer_id, NULL, 'Red zone', s.latest_month, FALSE, TRUE, NOW()
    FROM customer_penalty_status s
    WHERE s.red_zone
      AND NOT EXISTS (
          SELECT 1 FROM bills b
          JOIN connections co ON co.id = b.connection_id
          JOIN bill_adjustments a ON a.bill_id = b.id AND a.adjustment_type = 'Penalty'
          WHERE co.customer_id = s.customer_id
            AND date_trunc('month', b.billing_period_start)::date = s.latest_month
            AND a.created_at >= v_since)
    ON CONFLICT (customer_id, bill_month) WHERE kind = 'Red zone' DO NOTHING;
    GET DIAGNOSTICS v_red = ROW_COUNT;

    RETURN v_bills + v_red;
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION mark_existing_penalty_notices() SET search_path = public, pg_temp;

-- First install only: bills that were never sent get the band price (part 1), then bills that are
-- ALREADY late get their penalty, then the emails
-- start (clock_timestamp: later than every row above, also when the SQL Editor runs this
-- whole file as one transaction). Everything from before that is marked as done, no email.
-- Running the file again changes nothing here: notices_since is already set.
DO $$
BEGIN
    IF (SELECT notices_since FROM penalty_settings WHERE id = 1) IS NULL THEN
        PERFORM reprice_unsent_bills();
        PERFORM check_overdue_bills();
        UPDATE penalty_settings SET notices_since = clock_timestamp() WHERE id = 1;
        -- Notices from an earlier copy of this file (before done_at existed) were already handled
        UPDATE penalty_notices SET done_at = created_at WHERE done_at IS NULL;
    END IF;
END
$$;

SELECT mark_existing_penalty_notices();


-- ---------------------------------------------------------------------
-- Supabase only: keep the new tables away from the public Data API (same as 07, 09 ... 14)
-- ---------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        RAISE NOTICE 'Not a Supabase database - skipping the Supabase part.';
        RETURN;
    END IF;
    ALTER TABLE public.penalty_settings ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.penalty_notices ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.penalty_settings, public.penalty_notices FROM anon, authenticated;
    REVOKE ALL ON TABLE public.customer_penalty_status FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.band_rate(uuid, integer) FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.bill_period(uuid, date) FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.bill_tariff(varchar, varchar, date) FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.calculate_part_month_bill(varchar, varchar, integer, date, date) FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.reprice_unsent_bills() FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.mark_existing_penalty_notices() FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.apply_late_fees(numeric) FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.check_overdue_bills() FROM PUBLIC, anon, authenticated;
    REVOKE EXECUTE ON FUNCTION public.set_penalties_from() FROM PUBLIC, anon, authenticated;
END
$$;

-- Try it (pgAdmin -> Query Tool):
--   SELECT * FROM calculate_bill_amount('Residential', 'Single Phase', 160, CURRENT_DATE);   -- 160 x 8.50
--   SELECT * FROM bill_period('<connection id>', DATE '2026-12-01');                          -- Nov 2026
--   SELECT * FROM calculate_part_month_bill('Residential', 'Single Phase', 60, '2026-11-15', '2026-11-30');
--   SELECT * FROM penalty_settings;
--   SELECT check_overdue_bills();
--   SELECT * FROM customer_penalty_status ORDER BY months_in_a_row DESC;
