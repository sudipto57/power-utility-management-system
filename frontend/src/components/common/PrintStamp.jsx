import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { formatDateTime } from '../../utils/format';

/** What the top line of the printed paper says: the time now and the page title */
function readStamp() {
  return { time: formatDateTime(new Date()), title: document.title };
}

/**
 * Small line at the top of a printed bill or receipt: date and time on the left,
 * the page title (e.g. "Bills & Payments · Sparkility") on the right.
 * It only shows on paper, inside the bill, so both ends line up with the bill's own edges.
 * (The browser's own date/title line is switched off for bills: see "bill-paper" in index.css.)
 */
export default function PrintStamp() {
  const [stamp, setStamp] = useState(readStamp);

  // Update the time right before printing (flushSync: the new time is on the page before the browser prints)
  useEffect(() => {
    const update = () => flushSync(() => setStamp(readStamp()));
    window.addEventListener('beforeprint', update);
    return () => window.removeEventListener('beforeprint', update);
  }, []);

  return (
    <div className="hidden justify-between gap-4 px-7 pt-3 text-[10px] font-semibold text-sand-500 print:flex">
      <span>{stamp.time}</span>
      <span className="truncate">{stamp.title}</span>
    </div>
  );
}
