import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import useToast from '../../../hooks/useToast';
import { generateBill, getBillable, previewBill } from '../../../api/bills';
import PageHeader from '../../../components/common/PageHeader';
import Card from '../../../components/common/Card';
import Button from '../../../components/common/Button';
import Icon from '../../../components/common/Icon';
import FormError from '../../../components/common/FormError';
import ErrorState from '../../../components/common/ErrorState';
import EmptyState from '../../../components/common/EmptyState';
import Skeleton, { PageSkeleton } from '../../../components/common/Skeleton';
import { Field, Select } from '../../../components/common/FormField';
import { formatDate, formatMoney, formatMonth, formatNumber } from '../../../utils/format';

/**
 * Feature 9: pick a month and a reading -> see the calculated amounts -> save the bill.
 * A bill normally covers one full month (1st to the last day) and is due on the 10th of the next month.
 * A reading that is not a full month (new connection, late reading) is billed as a PART MONTH,
 * so its units are never lost: fixed charge for the days only, band chosen for a 30-day month.
 * A part month is due 10 days after its last day, and a bill made late 10 days from today.
 */
export default function GenerateBill() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [readings, setReadings] = useState([]);
  const [totalWaiting, setTotalWaiting] = useState(0); // all readings waiting (the list shows the newest first)
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [readingId, setReadingId] = useState(searchParams.get('reading') || '');
  const [month, setMonth] = useState('');
  // Result of the last preview: which reading it was for + the amounts (or an error)
  const [previewResult, setPreviewResult] = useState({ readingId: '', data: null, error: '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const isCurrent = readingId !== '' && previewResult.readingId === readingId;
  const preview = isCurrent ? previewResult.data : null;
  const previewing = readingId !== '' && !isCurrent;
  const error = saveError || (isCurrent ? previewResult.error : '');
  // The chosen reading is not one full month: it is billed as a part month
  const partMonth = readings.some((r) => r.id === readingId && !r.full_month);

  // Readings that do not have a bill yet (with their billing month)
  useEffect(() => {
    let active = true;
    getBillable()
      .then(({ data: list, meta }) => {
        if (!active) return;
        setReadings(list);
        setTotalWaiting(meta?.total ?? list.length);
        // Start on the reading in the link (a full month opens its month), else the latest full month
        const linked = list.find((r) => r.id === searchParams.get('reading'));
        const firstFull = list.find((r) => r.full_month);
        setMonth(linked ? (linked.full_month ? linked.bill_month : '') : firstFull?.bill_month || '');
        if (!linked) setReadingId('');
      })
      .catch((err) => active && setLoadError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [searchParams]);

  // Calculate the bill as soon as a reading is chosen (nothing is saved yet)
  useEffect(() => {
    if (!readingId) return undefined;
    const request = { active: true }; // ignore an answer that arrives after another reading was chosen
    previewBill(readingId, partMonth)
      .then((data) => request.active && setPreviewResult({ readingId, data, error: '' }))
      .catch((err) => request.active && setPreviewResult({ readingId, data: null, error: err.message }));
    return () => {
      request.active = false;
    };
  }, [readingId, partMonth]);

  const chooseReading = (id) => {
    setSaveError('');
    setReadingId(id);
  };

  const chooseMonth = (value) => {
    setMonth(value);
    chooseReading('');
  };

  // A part-month reading is chosen from its own list, so the month list is cleared
  const choosePartMonthReading = (id) => {
    setMonth('');
    chooseReading(id);
  };

  const handleGenerate = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const bill = await generateBill({ reading_id: readingId, part_month: partMonth });
      toast.success(
        `Bill ${bill.bill_number} created: ${formatMoney(bill.total_amount)}` +
          (bill.email_sent ? ` · emailed to ${bill.customer_email}` : bill.customer_email ? ' · email could not be sent' : ' · no email on file')
      );
      navigate(`/admin/bills/${bill.id}`);
    } catch (err) {
      setSaveError(err.message);
      setSaving(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (loadError) return <ErrorState message={loadError} />;

  // Full months (1st to the last day) are chosen by month; the others are billed as a part month
  const fullMonth = readings.filter((r) => r.full_month);
  const notFullMonth = readings.filter((r) => !r.full_month);
  const months = [...new Set(fullMonth.map((r) => r.bill_month))];
  const monthOptions = months.map((m) => ({ value: m, label: formatMonth(m) }));
  const options = fullMonth
    .filter((r) => r.bill_month === month)
    .map((r) => ({
      value: r.id,
      label: `${r.meter_number} · ${r.customer_name} · ${formatNumber(r.consumption)} kWh`,
    }));
  const partMonthOptions = notFullMonth.map((r) => ({
    value: r.id,
    label: `${r.meter_number} · ${r.customer_name} · ${formatDate(r.period_start)} – ${formatDate(r.period_end)} (${formatNumber(r.days)} days)`,
  }));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back="/admin/bills"
        title="Generate bill"
        subtitle="One bill per month (1st to the last day), or a part month for a reading that is not. Every unit is charged at the rate of its band."
        actions={
          <Button variant="secondary" icon="alert" to="/admin/bills/penalty">
            Penalty
          </Button>
        }
      />

      {fullMonth.length === 0 && notFullMonth.length === 0 ? (
        <Card>
          <EmptyState
            icon="receipt"
            title="Every reading already has a bill"
            text="Enter a new meter reading first, then come back here."
            action={
              <Button variant="accent" icon="gauge" to="/admin/readings/new">
                Enter reading
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="animate-fade-up lg:col-span-2" title="1. Choose a reading" style={{ animationDelay: '60ms' }}>
            <div className="space-y-5">
              <Field label="Billing month" required hint="From the 1st to the last day of the month">
                <Select
                  value={month}
                  onChange={(e) => chooseMonth(e.target.value)}
                  options={monthOptions}
                  placeholder={months.length ? 'Choose...' : 'No full month to bill'}
                />
              </Field>
              <Field label="Reading waiting for a bill" required>
                <Select
                  value={partMonth ? '' : readingId}
                  onChange={(e) => chooseReading(e.target.value)}
                  options={options}
                  placeholder="Choose..."
                  disabled={!month}
                />
              </Field>
              {notFullMonth.length > 0 && (
                <div className="space-y-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                  <div>
                    <p className="flex items-center gap-1.5 font-bold">
                      <Icon name="info" className="h-4 w-4" />
                      {formatNumber(notFullMonth.length)} reading{notFullMonth.length === 1 ? ' is' : 's are'} not a full month
                    </p>
                    <p className="mt-1">
                      Bill them as a part month so no units are lost: the fixed charge is for the days only, and the
                      band is chosen as if the units were used over 30 days. Take the next reading on the 1st.
                    </p>
                  </div>
                  <Field label="Part-month reading">
                    <Select
                      value={partMonth ? readingId : ''}
                      onChange={(e) => choosePartMonthReading(e.target.value)}
                      options={partMonthOptions}
                      placeholder="Choose..."
                    />
                  </Field>
                </div>
              )}
              {totalWaiting > readings.length && (
                <p className="text-xs text-sand-500">
                  Showing the newest {formatNumber(readings.length)} of {formatNumber(totalWaiting)} readings waiting for a
                  bill. Bill these first and the rest appear here.
                </p>
              )}
            </div>
          </Card>

          <Card className="animate-fade-up lg:col-span-3" title="2. Check the amounts" style={{ animationDelay: '120ms' }}>
            {!readingId && (
              <EmptyState icon="info" title="Choose a reading" text="The bill amounts appear here before anything is saved." />
            )}
            {previewing && (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-2/3" />
              </div>
            )}
            {preview && !previewing && (
              <div className="animate-fade-in">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sand-50 p-4">
                  <div>
                    <p className="font-bold text-sand-900">{preview.reading.customer_name}</p>
                    <p className="text-xs text-sand-500">
                      {preview.reading.customer_type} · {preview.reading.meter_number} ({preview.reading.connection_type})
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-sand-500">Billing period</p>
                    <p className="text-sm font-semibold text-sand-800">
                      {formatDate(preview.billing_period_start)} – {formatDate(preview.billing_period_end)}
                    </p>
                  </div>
                </div>

                <dl className="mt-5 space-y-3 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-sand-500">Units used</dt>
                    <dd className="font-semibold text-sand-900">
                      {formatNumber(preview.reading.previous_reading)} → {formatNumber(preview.reading.current_reading)} ={' '}
                      {formatNumber(preview.reading.consumption)} kWh
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sand-500">Fixed charge</dt>
                    <dd className="text-sand-800">{formatMoney(preview.fixed_charge)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sand-500">
                      Energy charge{preview.unit_rate !== null && ` (${formatMoney(preview.unit_rate)} each)`}
                    </dt>
                    <dd className="text-sand-800">{formatMoney(preview.variable_charge)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-sand-500">VAT</dt>
                    <dd className="text-sand-800">{formatMoney(preview.tax_amount)}</dd>
                  </div>
                </dl>
                {preview.part_month && (
                  <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                    <b>Part month: {formatNumber(preview.days)} days.</b> Fixed charge for {formatNumber(preview.days)} of 30
                    days; the band is chosen as if {formatNumber(preview.reading.consumption)} kWh were used over 30 days.
                  </p>
                )}
                <p className="mt-4 flex items-center gap-1.5 text-xs text-sand-600">
                  <Icon name="calendar" className="h-4 w-4" />
                  Due {formatDate(preview.due_date)}: a bill paid after this day gets a penalty.
                </p>
                <div className="mt-4 flex items-center justify-between rounded-2xl bg-sand-950 px-5 py-4 text-white">
                  <span className="flex items-center gap-2 font-semibold">
                    <Icon name="bolt" className="h-5 w-5 text-amber-300" /> Total
                  </span>
                  <span className="animate-scale-in text-2xl font-extrabold">{formatMoney(preview.total_amount)}</span>
                </div>
              </div>
            )}
            <div className="mt-5 space-y-4">
              <FormError message={error} />
              <div className="flex justify-end">
                <Button
                  variant="accent"
                  icon="receipt"
                  onClick={handleGenerate}
                  loading={saving}
                  disabled={!preview || previewing}
                >
                  Save bill
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
