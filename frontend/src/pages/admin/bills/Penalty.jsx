import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useFetch from '../../../hooks/useFetch';
import useToast from '../../../hooks/useToast';
import { checkPenalties, getPenalties, updatePenaltySettings } from '../../../api/penalties';
import PageHeader from '../../../components/common/PageHeader';
import Card from '../../../components/common/Card';
import Button from '../../../components/common/Button';
import Icon from '../../../components/common/Icon';
import StatCard from '../../../components/common/StatCard';
import StatusBadge from '../../../components/common/StatusBadge';
import DataTable from '../../../components/common/DataTable';
import ErrorState from '../../../components/common/ErrorState';
import FormError from '../../../components/common/FormError';
import { PageSkeleton } from '../../../components/common/Skeleton';
import { Field, Input } from '../../../components/common/FormField';
import { formatDate, formatMoney, formatMonth, formatNumber } from '../../../utils/format';
import { describePenaltyCheck } from '../../../utils/penaltyCheck';

// What the "Email" column means, shown when the mouse is on it
const NOTICE_HINTS = {
  Earlier: 'From before penalty emails started',
  'No email': 'This customer has no email address. The message is in their inbox on the website',
  'Not needed': 'No email was sent, and the bill is paid or the penalty is waived now',
  'Trying again': 'The email did not go out. It is tried again automatically',
  Failed: 'The email did not go out and is not tried again. Please contact the customer',
};
const NOTICE_PROBLEMS = ['Trying again', 'Failed'];

/** One cell of the "Email" column: Sent, one of the notices above, or Not yet. */
function NoticeCell({ notice }) {
  if (notice === 'Sent') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
        <Icon name="check" className="h-3.5 w-3.5" /> Sent
      </span>
    );
  }
  const tone = NOTICE_PROBLEMS.includes(notice) ? 'font-semibold text-rose-600' : 'text-sand-500';
  return (
    <span className={`text-xs ${tone}`} title={NOTICE_HINTS[notice]}>
      {notice || 'Not yet'}
    </span>
  );
}

/** The penalty rate and the red zone rule. A new rate is used for the next penalties only. */
function SettingsCard({ settings, onSaved }) {
  const toast = useToast();
  const [rate, setRate] = useState(String(settings.rate_percent));
  const [months, setMonths] = useState(String(settings.red_zone_months));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changed = Number(rate) !== settings.rate_percent || Number(months) !== settings.red_zone_months;

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await updatePenaltySettings({ rate_percent: rate, red_zone_months: months });
      toast.success(`Penalty rate saved: ${Number(rate)}% of the bill amount`);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Penalty rules" className="animate-fade-up" style={{ animationDelay: '60ms' }}>
      <div className="space-y-4">
        <p className="rounded-xl bg-sand-50 p-3 text-xs leading-relaxed text-sand-600">
          A bill is due <b className="text-sand-800">10 days</b> after it is made. A bill not paid by its due date gets a
          penalty: a percentage of the bill amount, added once.
        </p>
        <Field label="Penalty rate (% of the bill amount)" required hint="0 to 50. 0 = no penalties: bills that become late while it is 0 never get one">
          <Input type="number" min="0" max="50" step="0.5" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
        <Field label="Red zone after (months in a row)" required hint="Penalties this many months in a row send a red zone notice">
          <Input type="number" min="2" max="12" step="1" value={months} onChange={(e) => setMonths(e.target.value)} />
        </Field>
        <FormError message={error} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-sand-500">
            {settings.updated_by_name ? `Last changed by ${settings.updated_by_name}` : 'Default rules'}
          </p>
          <Button variant="accent" icon="check" onClick={handleSave} loading={saving} disabled={!changed}>
            Save rules
          </Button>
        </div>
      </div>
    </Card>
  );
}

/**
 * Admin: Bills & Payments -> Penalty.
 * The penalty rate, every bill with a penalty (and whether the customer got the email)
 * and the customers in the red zone.
 */
export default function Penalty() {
  const navigate = useNavigate();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useFetch(() => getPenalties({ page }), [page]);
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const { ok, text } = describePenaltyCheck(await checkPenalties());
      if (ok) toast.success(text);
      else toast.error(text);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setChecking(false);
    }
  };

  if (loading && !data) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const { settings, totals, bills, bills_page: billsPage, red_zone: redZone } = data;
  const pageCount = Math.max(1, Math.ceil(billsPage.total / billsPage.limit));

  const billColumns = [
    {
      key: 'bill_number',
      header: 'Bill',
      render: (b) => (
        <div>
          <p className="font-mono font-bold text-sand-900">{b.bill_number}</p>
          <p className="text-xs text-sand-500">{formatMonth(b.billing_period_start)}</p>
        </div>
      ),
    },
    {
      key: 'customer_name',
      header: 'Customer',
      render: (b) => (
        <div>
          <p className="font-semibold text-sand-900">{b.customer_name}</p>
          <p className="font-mono text-xs text-sand-500">{b.customer_number}</p>
        </div>
      ),
    },
    { key: 'due_date', header: 'Due', render: (b) => formatDate(b.due_date) },
    { key: 'total_amount', header: 'Bill amount', className: 'text-right', render: (b) => formatMoney(b.total_amount) },
    {
      key: 'late_fee',
      header: 'Penalty',
      className: 'text-right',
      render: (b) =>
        b.waived >= b.late_fee ? (
          <span className="text-sand-500 line-through">{formatMoney(b.late_fee)}</span>
        ) : (
          <span className="font-bold text-rose-600">
            {formatMoney(b.late_fee)} <span className="text-xs font-semibold">({Number(b.penalty_percent)}%)</span>
          </span>
        ),
    },
    { key: 'status', header: 'Status', render: (b) => <StatusBadge status={b.waived >= b.late_fee ? 'Waived' : b.status} /> },
    { key: 'notice', header: 'Email', render: (b) => <NoticeCell notice={b.notice} /> },
  ];

  const redZoneColumns = [
    {
      key: 'customer_name',
      header: 'Customer',
      render: (c) => (
        <div>
          <p className="font-semibold text-sand-900">{c.customer_name}</p>
          <p className="font-mono text-xs text-sand-500">{c.customer_number}</p>
        </div>
      ),
    },
    {
      key: 'months_in_a_row',
      header: 'In a row',
      render: (c) => <span className="font-bold text-rose-600">{formatNumber(c.months_in_a_row)} months</span>,
    },
    { key: 'latest_month', header: 'Latest', render: (c) => formatMonth(c.latest_month) },
    {
      key: 'unpaid_penalty_amount',
      header: 'Unpaid penalties',
      className: 'text-right',
      render: (c) => formatMoney(c.unpaid_penalty_amount),
    },
  ];

  return (
    <div>
      <PageHeader
        back="/admin/bills"
        title="Penalty"
        subtitle="Bills not paid by their due date get a penalty. Customers get an email for each penalty, and a red zone notice when it happens month after month."
        actions={
          <Button variant="secondary" icon="refresh" loading={checking} onClick={handleCheck}>
            Check now and email
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Penalty rate" value={settings.rate_percent} icon="alert" tone="rose" hint="% of the bill amount" />
        <StatCard
          label="Bills with a penalty"
          value={totals.penalty_bills}
          icon="receipt"
          tone="amber"
          hint={`${formatNumber(totals.unpaid_bills)} still unpaid`}
          delay={70}
        />
        <StatCard
          label="Penalties added"
          value={totals.penalty_amount}
          format="money"
          icon="wallet"
          tone="violet"
          hint="Not counting waived ones"
          delay={140}
        />
        <StatCard
          label="Red zone"
          value={totals.red_zone_customers}
          icon="shield"
          tone="rose"
          hint={`Penalties ${settings.red_zone_months} months in a row`}
          delay={210}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <SettingsCard key={`${settings.rate_percent}-${settings.red_zone_months}`} settings={settings} onSaved={reload} />
        <Card
          title="Red zone customers"
          subtitle={`A penalty ${settings.red_zone_months} or more months in a row`}
          className="animate-fade-up lg:col-span-2"
          bodyClassName="p-0"
          style={{ animationDelay: '120ms' }}
        >
          <DataTable
            columns={redZoneColumns}
            rows={redZone}
            onRowClick={(c) => navigate(`/admin/customers/${c.customer_id}`)}
            emptyIcon="shield"
            emptyTitle="Nobody is in the red zone"
            emptyText="A customer gets here after a penalty several months in a row."
          />
        </Card>
      </div>

      <Card
        title="Bills with a penalty"
        subtitle="Open a bill to see it or to waive its penalty"
        className="mt-6 animate-fade-up"
        bodyClassName="p-0"
        style={{ animationDelay: '180ms' }}
      >
        <DataTable
          columns={billColumns}
          rows={bills}
          onRowClick={(b) => navigate(`/admin/bills/${b.id}`)}
          emptyIcon="check"
          emptyTitle="No penalties"
          emptyText="Every bill was paid by its due date."
        />
        {pageCount > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-sand-100 px-5 py-3 text-xs text-sand-600">
            <span>
              Page {formatNumber(billsPage.page)} of {formatNumber(pageCount)} · {formatNumber(billsPage.total)} bills
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= pageCount || loading} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
