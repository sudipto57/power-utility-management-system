import Logo from '../common/Logo';
import PrintStamp from '../common/PrintStamp';
import StatusBadge from '../common/StatusBadge';
import useCountUp from '../../hooks/useCountUp';
import { formatDate, formatMoney, formatNumber } from '../../utils/format';
import PhoneNumber from '../common/PhoneNumber';

// "1,030 kWh × ৳17.35": every unit is charged at the rate of its band (unit_rate comes from the API)
function energyText(bill) {
  const units = `${formatNumber(bill.consumption)} kWh`;
  return bill.unit_rate === null || bill.unit_rate === undefined ? units : `${units} × ${formatMoney(bill.unit_rate)}`;
}

/** Printable bill. Used by the admin "Bill details" page and the customer "My bill" page. */
export default function BillInvoice({ bill }) {
  const isPaid = bill.status === 'Paid';
  const animatedTotal = useCountUp(bill.total_amount); // the total counts up when the bill opens

  return (
    <article className="print-area relative animate-fade-up overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand-200/70">
      {/* Coloured top strip */}
      <div className="h-2 bg-gradient-to-r from-amber-300 via-amber-500 to-orange-500" />
      <PrintStamp />

      <div className="p-6 sm:p-10 print:p-7">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <Logo />
          <div className="text-right">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sand-500">Electricity bill</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-sand-900">{bill.bill_number}</p>
            <div className="mt-2 flex justify-end">
              <StatusBadge status={bill.status} />
            </div>
          </div>
        </header>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 print:mt-5">
          <div className="rounded-xl bg-sand-50 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sand-500">Billed to</p>
            <p className="mt-2 font-bold text-sand-900">{bill.customer_name}</p>
            <p className="text-sm text-sand-600">{bill.customer_number}</p>
            <p className="mt-1 text-sm text-sand-600">{bill.customer_address}</p>
            <p className="text-sm text-sand-600">
              <PhoneNumber value={bill.customer_phone} />
            </p>
          </div>
          <div className="rounded-xl bg-sand-50 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sand-500">Service</p>
            <dl className="mt-2 grid grid-cols-2 gap-y-1.5 text-sm">
              <dt className="text-sand-500">Meter</dt>
              <dd className="text-right font-mono font-bold text-sand-900">{bill.meter_number}</dd>
              <dt className="text-sand-500">Connection</dt>
              <dd className="text-right text-sand-800">{bill.connection_type}</dd>
              <dt className="text-sand-500">Period</dt>
              <dd className="text-right text-sand-800">
                {formatDate(bill.billing_period_start)} – {formatDate(bill.billing_period_end)}
              </dd>
              <dt className="text-sand-500">Due date</dt>
              <dd className={`text-right font-bold ${bill.status === 'Overdue' ? 'text-rose-600' : 'text-sand-900'}`}>
                {formatDate(bill.due_date)}
              </dd>
            </dl>
          </div>
        </div>

        {/* Meter reading strip */}
        <div className="mt-6 grid grid-cols-3 overflow-hidden rounded-xl ring-1 ring-sand-200">
          {[
            ['Previous reading', bill.previous_reading],
            ['Current reading', bill.current_reading],
            ['Units used', bill.consumption],
          ].map(([label, value], i) => (
            <div key={label} className={`p-4 text-center ${i === 2 ? 'bg-sand-950 text-white' : 'bg-white'}`}>
              <p className={`text-[11px] font-bold uppercase tracking-wider ${i === 2 ? 'text-amber-300' : 'text-sand-400'}`}>
                {label}
              </p>
              <p className="mt-1 text-xl font-extrabold">
                {value === null || value === undefined ? '-' : `${formatNumber(value)}${i === 2 ? ' kWh' : ''}`}
              </p>
            </div>
          ))}
        </div>

        {/* Charges (+ a "PAID" stamp in the empty middle when fully paid) */}
        <div className="relative">
          {isPaid && (
            <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 rotate-[-12deg] animate-scale-in rounded-xl border-4 border-emerald-500/60 px-5 py-1 text-3xl font-black tracking-[0.25em] text-emerald-500/60">
              PAID
            </div>
          )}
          <table className="mt-8 w-full text-sm print:mt-5">
            <thead>
              <tr className="border-b border-sand-200 text-left text-[11px] font-bold uppercase tracking-wider text-sand-500">
                <th className="pb-2">Description</th>
                <th className="pb-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100">
              <tr>
                <td className="py-3 text-sand-700">Fixed monthly charge</td>
                <td className="py-3 text-right text-sand-800">{formatMoney(bill.fixed_charge)}</td>
              </tr>
              <tr>
                <td className="py-3 text-sand-700">
                  Energy charge
                  {bill.consumption !== null && bill.consumption !== undefined && (
                    <span className="text-sand-500">{` (${energyText(bill)})`}</span>
                  )}
                </td>
                <td className="py-3 text-right text-sand-800">{formatMoney(bill.variable_charge)}</td>
              </tr>
              <tr>
                <td className="py-3 text-sand-700">VAT</td>
                <td className="py-3 text-right text-sand-800">{formatMoney(bill.tax_amount)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-sand-900">
                <td className="pt-4 text-base font-extrabold text-sand-900">Total</td>
                <td className="pt-4 text-right font-display text-xl font-extrabold text-sand-900">
                  <span className="tabular-nums print:hidden">{formatMoney(animatedTotal)}</span>
                  {/* The printed copy always shows the exact amount */}
                  <span className="hidden print:inline">{formatMoney(bill.total_amount)}</span>
                </td>
              </tr>
              {/* Penalty (added by the database when the bill became Overdue) and its waiver */}
              {bill.late_fee > 0 && (
                <tr>
                  <td className="pt-2 text-sand-500">
                    Penalty{bill.penalty_percent ? ` (${Number(bill.penalty_percent)}% of the bill)` : ''}
                  </td>
                  <td className="pt-2 text-right font-semibold text-rose-600">+ {formatMoney(bill.late_fee)}</td>
                </tr>
              )}
              {bill.waived > 0 && (
                <tr>
                  <td className="pt-1 text-sand-500">Penalty waived</td>
                  <td className="pt-1 text-right font-semibold text-emerald-600">- {formatMoney(bill.waived)}</td>
                </tr>
              )}
              <tr>
                <td className="pt-2 text-sand-500">Paid</td>
                <td className="pt-2 text-right font-semibold text-emerald-600">{formatMoney(bill.paid_amount)}</td>
              </tr>
              <tr>
                <td className="pt-1 font-bold text-sand-700">Balance due</td>
                <td className={`pt-1 text-right font-extrabold ${bill.balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatMoney(bill.balance)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {bill.payments?.length > 0 && (
          <div className="mt-8 print:mt-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sand-500">Payments</p>
            <ul className="mt-2 divide-y divide-sand-100 rounded-xl ring-1 ring-sand-200">
              {bill.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span className="font-mono text-xs font-bold text-sand-500">{p.payment_number}</span>
                  <span className="text-sand-600">
                    {formatDate(p.payment_date)} · {p.method}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </span>
                  {/* Online payments wait (Pending) until staff confirm them; Failed ones never count */}
                  {p.status !== 'Completed' && <StatusBadge status={p.status} />}
                  <span
                    className={`font-bold ${p.status === 'Completed' ? 'text-emerald-600' : p.status === 'Failed' ? 'text-sand-500 line-through' : 'text-amber-700'}`}
                  >
                    {formatMoney(p.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-10 border-t border-dashed border-sand-200 pt-4 text-center text-xs text-sand-500 print:mt-6">
          {bill.notes} · Thank you for using Sparkility
        </p>
      </div>
    </article>
  );
}
