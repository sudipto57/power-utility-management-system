import { useState } from 'react';
import useAuth from '../../hooks/useAuth';
import useNow from '../../hooks/useNow';
import * as authApi from '../../api/auth';
import Icon from '../common/Icon';
import Spinner from '../common/Spinner';
import FormError from '../common/FormError';
import { Field, Input, PasswordInput } from '../common/FormField';
import RuleList from '../common/RuleList';
import { allRulesOk, passwordRules } from '../../utils/accountRules';

// The small forms that use a 4-digit code from an email (like GitHub's email codes):
//   LoginCodeForm      - a locked customer login (3 wrong passwords in 2 minutes): "Verify your identity"
//   ConfirmEmailForm   - after signing up (the account works once the email is confirmed)
//   ForgotPasswordForm - email or phone number -> code -> new password

const WAIT_SECONDS = 60; // the backend sends at most one new code per minute

/** Green "good news" box (FormError is the red one). */
export function FormNotice({ message }) {
  if (!message) return null;
  return (
    <div className="flex animate-fade-in items-start gap-2.5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 ring-1 ring-emerald-100">
      <Icon name="mail" className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{message}</p>
    </div>
  );
}

const CODE_LENGTH = 4; // the codes in the emails have 4 digits

/** Big box for the 4 digits (numbers only). */
function CodeInput({ value, onChange }) {
  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={CODE_LENGTH}
      placeholder="••••"
      className="text-center font-mono text-3xl font-extrabold tracking-[0.6em]"
    />
  );
}

/** "Send a new code" link that waits a minute between two emails. */
function ResendLink({ onResend, sentAt }) {
  const now = useNow(1000);
  const secondsLeft = Math.max(0, WAIT_SECONDS - Math.floor((now - sentAt) / 1000));
  return (
    <button
      type="button"
      onClick={onResend}
      disabled={secondsLeft > 0}
      className="text-sm font-bold text-orange-600 hover:underline disabled:cursor-not-allowed disabled:font-semibold disabled:text-sand-500 disabled:no-underline"
    >
      {secondsLeft > 0 ? `Send a new code in ${secondsLeft}s` : 'Send a new code'}
    </button>
  );
}

/** Big gradient button used by every form on the login card. */
export function SubmitButton({ loading, gradient, label, busyLabel }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className={`flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r ${gradient} bg-[length:200%_100%] py-3 text-sm font-bold text-white shadow-lg transition-all duration-300 hover:bg-right hover:shadow-xl active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70`}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {loading ? busyLabel : label}
      {!loading && <Icon name="arrowRight" className="h-4 w-4" />}
    </button>
  );
}

// "We just sent your authentication code via email to s****8@gmail.com. The code will expire at 5:07 PM."
function loginCodeMessage(result) {
  if (!result.email_sent) {
    return 'We could not send the email just now. Press "Send a new code" in a minute.';
  }
  const time = new Date(result.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (result.already_sent) {
    return `We already emailed your authentication code to ${result.email}. It still works until ${time}.`;
  }
  return `We just sent your authentication code via email to ${result.email}. The code will expire at ${time}.`;
}

/**
 * A locked customer login (3 wrong passwords in 2 minutes, like GitHub): the password was right,
 * now type the 4-digit code from the email. There is no other way in. loginResult = what the backend answered: { email, expires_at, email_sent }.
 */
export function LoginCodeForm({ loginName, password, role, loginResult, gradient, onDone }) {
  const { verifyLogin } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => loginCodeMessage(loginResult));
  const [loading, setLoading] = useState(false);
  const [sentAt, setSentAt] = useState(() => Date.now());

  const handleVerify = async (event) => {
    event.preventDefault();
    setError('');
    if (code.length !== CODE_LENGTH) {
      setError('Please enter the 4-digit code from the email.');
      return;
    }
    setLoading(true);
    try {
      onDone(await verifyLogin(loginName, code));
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  // A new code = log in again with the same email/username and password, asking for a new code
  const handleResend = async () => {
    setError('');
    try {
      const result = await authApi.login(loginName, password, role, true);
      setNotice(loginCodeMessage(result));
      setSentAt(Date.now());
      setCode('');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={handleVerify} className="mt-6 space-y-5" noValidate>
      <FormNotice message={notice} />
      <Field label="Email code" hint="Didn't get it? Check your spam folder.">
        <CodeInput value={code} onChange={setCode} />
      </Field>
      <FormError message={error} />
      <SubmitButton loading={loading} gradient={gradient} label="Verify" busyLabel="Verifying..." />
      <p className="text-center">
        <ResendLink onResend={handleResend} sentAt={sentAt} />
      </p>
    </form>
  );
}

/**
 * Confirm email (after sign up, or when an unconfirmed customer tries to log in).
 * loginName = the email or username of the new account.
 */
export function ConfirmEmailForm({ loginName, firstNotice, gradient, onDone }) {
  const { confirmEmail } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(firstNotice);
  const [loading, setLoading] = useState(false);
  const [sentAt, setSentAt] = useState(() => Date.now());

  const handleConfirm = async (event) => {
    event.preventDefault();
    setError('');
    if (code.length !== CODE_LENGTH) {
      setError('Please enter the 4-digit code from the email.');
      return;
    }
    setLoading(true);
    try {
      onDone(await confirmEmail(loginName, code));
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    try {
      await authApi.resendCode(loginName);
      setNotice('A new code is on its way. Check your inbox (and the spam folder).');
      setSentAt(Date.now());
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={handleConfirm} className="mt-6 space-y-5" noValidate>
      <FormNotice message={notice} />
      <Field label="4-digit code" hint="The code works for 15 minutes.">
        <CodeInput value={code} onChange={setCode} />
      </Field>
      <FormError message={error} />
      <SubmitButton loading={loading} gradient={gradient} label="Confirm email" busyLabel="Checking..." />
      <p className="text-center">
        <ResendLink onResend={handleResend} sentAt={sentAt} />
      </p>
    </form>
  );
}

/**
 * Forgot password: 1) email or phone number  2) code + new password  3) done.
 * The code always goes to the email address saved on the account.
 */
export function ForgotPasswordForm({ gradient, onDone }) {
  const [stage, setStage] = useState('ask'); // 'ask' | 'reset'
  const [loginName, setLoginName] = useState('');
  const [form, setForm] = useState({ code: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentAt, setSentAt] = useState(0);

  // What was typed to find the account may not be part of the new password
  const about = { username: loginName.trim(), email: loginName.trim(), phone: loginName };

  const sendCode = async () => {
    const result = await authApi.forgotPassword(loginName.trim());
    setNotice(result.message);
    setSentAt(Date.now());
  };

  const handleAsk = async (event) => {
    event.preventDefault();
    setError('');
    if (!loginName.trim()) {
      setError('Please enter your email or phone number.');
      return;
    }
    setLoading(true);
    try {
      await sendCode();
      setStage('reset');
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  };

  const handleReset = async (event) => {
    event.preventDefault();
    setError('');
    if (form.code.length !== CODE_LENGTH) {
      setError('Please enter the 4-digit code from the email.');
      return;
    }
    if (!allRulesOk(passwordRules(form.password, about))) {
      setError('The new password does not follow the rules under the box.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const result = await authApi.resetPassword(loginName.trim(), form.code, form.password);
      onDone(result.message);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    try {
      await sendCode();
    } catch (err) {
      setError(err.message);
    }
  };

  if (stage === 'ask') {
    return (
      <form onSubmit={handleAsk} className="mt-6 space-y-5" noValidate>
        <Field label="Email or phone number" hint="We send a 4-digit code to the email saved on your account.">
          <Input
            value={loginName}
            onChange={(e) => setLoginName(e.target.value)}
            placeholder="you@email.com or 01XXXXXXXXX"
            autoComplete="username"
          />
        </Field>
        <FormError message={error} />
        <SubmitButton loading={loading} gradient={gradient} label="Send me a code" busyLabel="Sending..." />
      </form>
    );
  }

  return (
    <form onSubmit={handleReset} className="mt-6 space-y-4" noValidate>
      <FormNotice message={notice} />
      <Field label="4-digit code">
        <CodeInput value={form.code} onChange={(code) => setForm({ ...form, code })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="New password">
          <PasswordInput
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="A strong password"
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm password">
          <PasswordInput
            value={form.confirm}
            onChange={(e) => setForm({ ...form, confirm: e.target.value })}
            placeholder="Type it again"
            autoComplete="new-password"
          />
        </Field>
      </div>
      {form.password && <RuleList rules={passwordRules(form.password, about)} className="-mt-1" />}
      <FormError message={error} />
      <SubmitButton loading={loading} gradient={gradient} label="Save new password" busyLabel="Saving..." />
      <p className="text-center">
        <ResendLink onResend={handleResend} sentAt={sentAt} />
      </p>
    </form>
  );
}
