// Sends the project's emails: login codes, confirmation codes, password reset codes, new bills,
// the answer to a profile change request and the Support emails (code, new problem, solved).
//
// We use Brevo's free email API (300 emails a day) over HTTPS. Normal Gmail sending (SMTP)
// is blocked on Render's free plan, but HTTPS is not.
// No BREVO_API_KEY in .env? Then the email is printed in the backend terminal instead,
// so you can still test everything on your computer.
import env from '../config/env.js';

/**
 * sendEmail({ to, name, subject, html, replyTo, attachments })
 * attachments (optional) = [{ name: 'photo.png', content: '<base64 text>' }]
 * Never throws: an email problem must not break signing up or generating a bill.
 * Returns true when the email was sent (or printed in the terminal on your computer), false if it was not.
 */
export async function sendEmail(email) {
  return (await trySendEmail(email)) === 'sent';
}

/**
 * The same as sendEmail(), for callers that try again later. Never throws. Returns
 *   'sent'       the email went out (or was printed in the terminal on your computer)
 *   'no address' there is nobody to send it to: trying again never helps
 *   'failed'     the email service did not take it: worth trying again
 */
export async function trySendEmail({ to, name, subject, html, replyTo, attachments }) {
  if (!to) return 'no address';

  if (!env.email.brevoApiKey || !env.email.from) {
    console.log(`\n[email] Not sent (no BREVO_API_KEY / EMAIL_FROM in .env). It would go to ${to}:`);
    console.log(`        Subject: ${subject}`);
    if (attachments?.length) console.log(`        Attached: ${attachments.map((a) => a.name).join(', ')}`);
    console.log(`        ${htmlToText(html)}\n`);
    // On your computer, printing counts as "sent" (you read the code in the terminal).
    // On the live website nobody reads the terminal, so tell the page the email did not go out.
    return env.isProduction ? 'failed' : 'sent';
  }

  // The made-up sample customers have @example.com addresses: they can never get an email,
  // and Brevo would only count them as bounced, so they are skipped.
  if (/@example\.com$/i.test(to)) {
    console.log(`[email] Skipped ${to}: a made-up sample address`);
    return 'no address';
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.email.brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: env.email.fromName, email: env.email.from },
        to: [{ email: to, ...(name ? { name } : {}) }],
        subject,
        htmlContent: html,
        // Feedback: pressing "Reply" in the inbox answers the visitor directly
        ...(replyTo ? { replyTo: { email: replyTo } } : {}),
        ...(attachments?.length ? { attachment: attachments } : {}),
      }),
      signal: AbortSignal.timeout(10000), // give up after 10 seconds
    });
    if (!response.ok) {
      console.error(`[email] Brevo refused the email to ${to}: ${response.status} ${await response.text()}`);
      return 'failed';
    }
    return 'sent';
  } catch (err) {
    console.error(`[email] Could not send the email to ${to}: ${err.message}`);
    return 'failed';
  }
}

// ---------------------------------------------------------------------
// The emails themselves (simple HTML that looks fine in Gmail and on phones)
// ---------------------------------------------------------------------

// The three kinds of code email (written like GitHub's "Please verify your identity" email)
const CODE_EMAILS = {
  login: {
    subject: '[Sparkility] Sudo email verification code',
    heading: 'Please verify your identity',
    intro: 'Here is your Sparkility sudo authentication code:',
    why: 'You are receiving this email because someone typed your password to log in to Sparkility. If this was not you, change your password now.',
  },
  confirm_email: {
    subject: '[Sparkility] Email confirmation code',
    heading: 'Please confirm your email',
    intro: 'Here is your Sparkility email confirmation code:',
    why: 'You are receiving this email because this address was used to create a Sparkility account. If this was not you, you can ignore it.',
  },
  reset_password: {
    subject: '[Sparkility] Password reset code',
    heading: 'Reset your password',
    intro: 'Here is your Sparkility password reset code:',
    why: 'You are receiving this email because a password reset was asked for your Sparkility account. If this was not you, ignore it: your password stays the same.',
  },
};

/** 4-digit code email. purpose = 'login' | 'confirm_email' | 'reset_password' */
export function codeEmail(username, code, purpose) {
  const text = CODE_EMAILS[purpose];
  return {
    subject: text.subject,
    html: layout(
      `${text.heading}, ${escapeHtml(username)}`,
      `<p>${text.intro}</p>
       <p style="font-family:Consolas,'Courier New',monospace;font-size:34px;font-weight:800;letter-spacing:10px;margin:18px 0;color:#1f1a15">${code}</p>
       <p>This code is valid for 15 minutes and can only be used once.</p>
       <p><b>Please don't share this code with anyone:</b> we'll never ask for it on the phone or via email.</p>
       <p>Thanks,<br />The Sparkility Team</p>
       <p style="margin-top:20px;color:#94a3b8;font-size:12px">${text.why}</p>`
    ),
  };
}

/** A new bill (bill = one row from BILL_SELECT in bills.controller.js) */
export function billEmail(bill) {
  const rows = [
    ['Bill number', bill.bill_number],
    ['Meter', bill.meter_number],
    ['Period', `${formatDate(bill.billing_period_start)} to ${formatDate(bill.billing_period_end)}`],
    ['Units used', `${bill.consumption ?? '-'} kWh`],
    ['Fixed charge', formatTaka(bill.fixed_charge)],
    [
      bill.unit_rate ? `Energy charge (${bill.consumption} kWh × ${formatTaka(bill.unit_rate)})` : 'Energy charge',
      formatTaka(bill.variable_charge),
    ],
    ['VAT', formatTaka(bill.tax_amount)],
  ]
    .map(([label, value]) => `<tr><td style="padding:6px 0;color:#64748b">${label}</td><td style="padding:6px 0;text-align:right;font-weight:600">${escapeHtml(value)}</td></tr>`)
    .join('');

  return {
    subject: `Your electricity bill ${bill.bill_number}: ${formatTaka(bill.total_amount)}, due ${formatDate(bill.due_date)}`,
    html: layout(
      'Your new electricity bill',
      `<p>Hello ${escapeHtml(bill.customer_name)},</p>
       <p>Your bill for ${escapeHtml(bill.notes || 'this month')} is ready.</p>
       <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
         <tr><td style="padding:10px 0;border-top:2px solid #0f172a;font-weight:800">Total to pay</td>
             <td style="padding:10px 0;border-top:2px solid #0f172a;text-align:right;font-weight:800;font-size:18px">${formatTaka(bill.total_amount)}</td></tr>
       </table>
       <p><b>Please pay by ${formatDate(bill.due_date)}.</b> A bill paid later gets a penalty.
          You can see and print the bill when you log in.</p>`,
      { label: 'Open my bills', url: `${env.appUrl}/my/bills/${bill.id}` }
    ),
  };
}

/**
 * Penalty: the bill was not paid by its due date, so the office added a penalty.
 * bill = one row from BILL_SELECT (late_fee = the penalty, penalty_percent = its % of the bill).
 */
export function penaltyEmail(bill) {
  return {
    subject: `Penalty on your bill ${bill.bill_number}: ${formatTaka(bill.late_fee)}`,
    html: layout(
      'You got a penalty',
      `<p>Hello ${escapeHtml(bill.customer_name)},</p>
       <p>Your bill <b>${escapeHtml(bill.bill_number)}</b> (${escapeHtml(bill.notes || 'meter ' + bill.meter_number)}) was not paid
          by <b>${formatDate(bill.due_date)}</b>. The system admins added a penalty of
          <b>${Number(bill.penalty_percent)}% of the bill amount</b>.</p>
       <table style="width:100%;border-collapse:collapse;font-size:14px">
         <tr><td style="padding:6px 0;color:#64748b">Bill amount</td><td style="padding:6px 0;text-align:right;font-weight:600">${formatTaka(bill.total_amount)}</td></tr>
         <tr><td style="padding:6px 0;color:#e11d48">Penalty (${Number(bill.penalty_percent)}%)</td><td style="padding:6px 0;text-align:right;font-weight:700;color:#e11d48">+ ${formatTaka(bill.late_fee)}</td></tr>
         <tr><td style="padding:10px 0;border-top:2px solid #0f172a;font-weight:800">Now to pay</td>
             <td style="padding:10px 0;border-top:2px solid #0f172a;text-align:right;font-weight:800;font-size:18px">${formatTaka(bill.balance)}</td></tr>
       </table>
       <p>Please pay as soon as you can. Pay every bill by the due date on it to avoid a penalty.</p>`,
      { label: 'Pay my bill', url: `${env.appUrl}/my/bills/${bill.id}` }
    ),
  };
}

/** Red zone: the customer got a penalty several months in a row (customer_penalty_status). */
export function redZoneEmail(customer, months) {
  return {
    subject: 'Red zone notice: penalties several months in a row',
    html: layout(
      'Red zone notice',
      `<p>Hello ${escapeHtml(customer.full_name)},</p>
       <p>You got a penalty <b>${months} months in a row</b> for paying your electricity bills late.
          The system admins have put your account (${escapeHtml(customer.customer_number)}) in the <b style="color:#e11d48">red zone</b>.</p>
       <p>Please pay all your open bills now, and pay every new bill by the due date on it.
          Your account leaves the red zone when a month goes by without a penalty.</p>`,
      { label: 'Open my bills', url: `${env.appUrl}/my/bills` }
    ),
  };
}

/** Answer to a profile change request */
// Reminder for a bill that is due soon or overdue (POST /api/bills/send-reminders)
export function reminderEmail(bill) {
  const late = bill.status === 'Overdue';
  return {
    subject: late
      ? `Reminder: bill ${bill.bill_number} is overdue (${formatTaka(bill.balance)})`
      : `Reminder: bill ${bill.bill_number} is due on ${formatDate(bill.due_date)}`,
    html: layout(
      late ? 'Your bill is overdue' : 'Your bill is due soon',
      `<p>Hello ${escapeHtml(bill.customer_name)},</p>
       <p>Bill <b>${escapeHtml(bill.bill_number)}</b> for meter ${escapeHtml(bill.meter_number)} still has
          <b>${formatTaka(bill.balance)}</b> to pay. The due date ${late ? 'was' : 'is'} <b>${formatDate(bill.due_date)}</b>.</p>
       <p>You can pay online (Mobile Banking or Card) from My Bills. If you already paid, please ignore this email.</p>`,
      { label: 'Pay my bill', url: `${env.appUrl}/my/bills/${bill.id}` }
    ),
  };
}

export function changeDecisionEmail(fullName, fieldLabel, newValue, approved, note) {
  return {
    subject: approved ? `Your ${fieldLabel.toLowerCase()} was changed` : `Your ${fieldLabel.toLowerCase()} change request was not approved`,
    html: layout(
      approved ? 'Change approved' : 'Change not approved',
      `<p>Hello ${escapeHtml(fullName)},</p>
       <p>${
         approved
           ? `Your ${escapeHtml(fieldLabel.toLowerCase())} is now <b>${escapeHtml(newValue)}</b>.`
           : `Your request to change your ${escapeHtml(fieldLabel.toLowerCase())} to <b>${escapeHtml(newValue)}</b> was not approved.`
       }</p>
       ${note ? `<p>Note from the office: ${escapeHtml(note)}</p>` : ''}`,
      { label: 'Open my profile', url: `${env.appUrl}/my/profile` }
    ),
  };
}

/** A message from the website's feedback form, sent to the team */
export function feedbackEmail({ rating, topic, message, name, email }) {
  const stars = '&#9733;'.repeat(rating) + '&#9734;'.repeat(5 - rating);
  return {
    subject: `[Sparkility feedback] ${rating}/5 - ${topic}`,
    html: layout(
      'New website feedback',
      `<p style="font-size:22px;color:#f59e0b;margin:0 0 8px">${stars}</p>
       <p><b>Topic:</b> ${escapeHtml(topic)}</p>
       <p style="white-space:pre-wrap;background:#f8fafc;border-radius:10px;padding:12px">${escapeHtml(message)}</p>
       <p><b>From:</b> ${escapeHtml(name || 'Not given')} (${escapeHtml(email || 'no email')})</p>`
    ),
  };
}

// ---------------------------------------------------------------------
// Support emails (the Support form on the first page)
// ---------------------------------------------------------------------

const ticketTable = (ticket) =>
  `<table style="width:100%;border-collapse:collapse;font-size:14px">
     <tr><td style="padding:4px 0;color:#64748b;width:110px">Ticket</td><td style="padding:4px 0;font-weight:700">${escapeHtml(ticket.ticket_number)}</td></tr>
     <tr><td style="padding:4px 0;color:#64748b">From</td><td style="padding:4px 0">${escapeHtml(ticket.name)} (${escapeHtml(ticket.email)})</td></tr>
     <tr><td style="padding:4px 0;color:#64748b">Category</td><td style="padding:4px 0">${escapeHtml(ticket.category)}</td></tr>
     <tr><td style="padding:4px 0;color:#64748b">Subject</td><td style="padding:4px 0;font-weight:700">${escapeHtml(ticket.subject)}</td></tr>
   </table>
   <p style="white-space:pre-wrap;background:#f8fafc;border-radius:10px;padding:12px">${escapeHtml(ticket.message)}</p>`;

/** To the office: a new problem (the email address was confirmed with the code) */
export function supportNewEmail(ticket) {
  return {
    subject: `[Sparkility support] ${ticket.ticket_number} - ${ticket.category}: ${ticket.subject}`,
    html: layout(
      'New support problem',
      `<p>A new problem was sent from the Support form on the website.</p>
       ${ticketTable(ticket)}
       ${ticket.attachment_name ? `<p>Attached file: <b>${escapeHtml(ticket.attachment_name)}</b></p>` : ''}`,
      { label: 'Open in the admin panel', url: `${env.appUrl}/admin/support/${ticket.id}` }
    ),
  };
}

/** To the person: we received the problem */
export function supportReceivedEmail(ticket) {
  return {
    subject: `We received your problem (${ticket.ticket_number})`,
    html: layout(
      'We received your problem',
      `<p>Hello ${escapeHtml(ticket.name)},</p>
       <p>Thank you for writing to us. Our office will look at it and email you when it is solved.</p>
       ${ticketTable(ticket)}`
    ),
  };
}

/** To the person: the office solved the problem (with the admin's reply) */
export function supportSolvedEmail(ticket) {
  return {
    subject: `Solved: ${ticket.subject} (${ticket.ticket_number})`,
    html: layout(
      'Your problem is solved',
      `<p>Hello ${escapeHtml(ticket.name)},</p>
       <p>Good news: the Sparkility office has solved the problem you sent us.</p>
       <p><b>Reply from the office:</b></p>
       <p style="white-space:pre-wrap;background:#ecfdf5;border-radius:10px;padding:12px">${escapeHtml(ticket.admin_reply)}</p>
       ${ticketTable(ticket)}
       <p>If anything is still wrong, please send us a new problem from the Support part of the website.</p>`,
      { label: 'Open the website', url: `${env.appUrl}/login#support` }
    ),
  };
}

// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------

function layout(title, body, button) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
    <div style="height:6px;background:linear-gradient(90deg,#fbbf24,#f97316,#f43f5e)"></div>
    <div style="padding:28px;color:#1e293b;font-size:15px;line-height:1.6">
      <p style="margin:0 0 4px;font-weight:800;color:#f97316">&#9889; Sparkility</p>
      <h1 style="margin:0 0 16px;font-size:22px;color:#0f172a">${title}</h1>
      ${body}
      ${button ? `<p style="margin-top:24px"><a href="${button.url}" style="background:#f97316;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">${button.label}</a></p>` : ''}
    </div>
    <p style="margin:0;padding:16px 28px;background:#f1f5f9;color:#64748b;font-size:12px">Sparkility - this is an automatic email, please do not reply.</p>
  </div>
</div>`;
}

// 1537 -> "৳1,537.00" (Bangladeshi digit grouping, like the website)
// Also used for the inbox messages (utils/notify.js callers)
export function formatTaka(value) {
  return `৳${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// '2026-12-07' -> "07 Dec 2026"
export function formatDate(ymd) {
  const [year, month, day] = String(ymd).split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return names[Number(month) - 1] ? `${day} ${names[Number(month) - 1]} ${year}` : String(ymd);
}

// Stops a name like "<script>" from turning into real HTML in the email
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// For the terminal: the email without its HTML tags
function htmlToText(html) {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#9889;/g, '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
