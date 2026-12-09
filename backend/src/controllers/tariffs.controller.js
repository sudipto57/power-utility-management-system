// Bill estimator on the first page (public: tariff prices are not private data)
import { query } from '../config/db.js';
import ApiError from '../utils/ApiError.js';
import { CONNECTION_TYPES, CUSTOMER_TYPES } from '../utils/constants.js';
import { requireOneOf, requireWholeNumber } from '../utils/validate.js';

const MAX_UNITS = 100000;

// The price bands of the active tariff, and which band the units fall in (same rule as
// band_rate() / calculate_bill_amount(): ALL units are charged at the rate of that one band)
const BANDS_SQL = `
  WITH tariff AS (
    SELECT t.id
    FROM tariffs t
    WHERE t.customer_type = $1 AND t.connection_type = $2
      AND t.is_active = TRUE AND t.effective_from <= CURRENT_DATE
      AND (t.effective_to IS NULL OR t.effective_to >= CURRENT_DATE)
    ORDER BY t.effective_from DESC
    LIMIT 1
  ),
  bands AS (
    SELECT s.slab_order, s.start_unit, s.end_unit, s.rate_per_unit
    FROM tariff_slabs s JOIN tariff ON tariff.id = s.tariff_id
  ),
  chosen AS (
    SELECT COALESCE((SELECT MAX(slab_order) FROM bands WHERE start_unit <= $3),
                    (SELECT MIN(slab_order) FROM bands)) AS slab_order
  )
  SELECT b.slab_order, b.start_unit, b.end_unit, b.rate_per_unit,
         (b.slab_order = chosen.slab_order) AS applies,
         CASE WHEN b.slab_order = chosen.slab_order THEN $3 ELSE 0 END AS units,
         CASE WHEN b.slab_order = chosen.slab_order THEN ROUND($3 * b.rate_per_unit, 2) ELSE 0 END AS amount
  FROM bands b CROSS JOIN chosen
  ORDER BY b.slab_order`;

/** The price bands of the active tariff, cheapest first: [{ slab_order, start_unit, end_unit, rate_per_unit }] */
export async function activeSlabs(customerType, connectionType) {
  const { rows } = await query(
    `SELECT s.slab_order, s.start_unit, s.end_unit, s.rate_per_unit
     FROM tariff_slabs s
     WHERE s.tariff_id = (
       SELECT t.id FROM tariffs t
       WHERE t.customer_type = $1 AND t.connection_type = $2
         AND t.is_active = TRUE AND t.effective_from <= CURRENT_DATE
         AND (t.effective_to IS NULL OR t.effective_to >= CURRENT_DATE)
       ORDER BY t.effective_from DESC LIMIT 1)
     ORDER BY s.slab_order`,
    [customerType, connectionType]
  );
  return rows;
}

// GET /api/tariffs/estimate?customer_type=Residential&connection_type=Single Phase&units=250
export async function estimateBill(req, res) {
  const customerType = requireOneOf(req.query.customer_type, CUSTOMER_TYPES, 'Customer type');
  const connectionType = requireOneOf(req.query.connection_type, CONNECTION_TYPES, 'Connection type');
  const units = requireWholeNumber(req.query.units, 'Units', { min: 0 });
  if (units > MAX_UNITS) throw new ApiError(400, `Units must be at most ${MAX_UNITS}`);

  // The amounts come from the database bill function, exactly like a real bill
  const [totals, slabs] = await Promise.all([
    query('SELECT * FROM calculate_bill_amount($1, $2, $3)', [customerType, connectionType, units]),
    query(BANDS_SQL, [customerType, connectionType, units]),
  ]);
  const band = slabs.rows.find((row) => row.applies);

  res.json({
    data: {
      customer_type: customerType,
      connection_type: connectionType,
      units,
      slabs: slabs.rows, // every band; applies = the band these units fall in
      unit_rate: band ? band.rate_per_unit : null, // the price of every unit
      ...totals.rows[0], // fixed_charge, variable_charge, tax_amount, total_amount
    },
  });
}
