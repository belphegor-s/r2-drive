'use client';

import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, Eye, EyeOff, Loader2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import Logo from '@/assets/logo/logo.svg';

const WRONG_PASSWORD = 'Wrong username or password.';
const WRONG_CODE = 'Wrong code. Wait for a new one, then try again.';
const ERRORS = {
  Expired: 'That took too long. Enter your password again.',
  RateLimited: 'Too many attempts. Wait 15 minutes, then try again.',
  Unavailable: 'Sign-in is not available right now. Try again in a minute.',
};

// Where to land after sign-in. Read from the querystring at submit time rather
// than through `useSearchParams`, which would force this page under Suspense.
// Only same-origin drive paths are honoured, so `next` cannot bounce elsewhere.
function redirectTarget() {
  if (typeof window === 'undefined') return '/upload';
  const raw = new URLSearchParams(window.location.search).get('next');
  if (!raw) return '/upload';
  if (!raw.startsWith('/upload') || raw.startsWith('//')) return '/upload';
  return raw;
}

const EMPTY_CODE = ['', '', '', '', '', ''];

export default function LoginPage() {
  const [step, setStep] = useState('password'); // then 'code'
  const [deadline, setDeadline] = useState(0); // when the code step expires
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState(EMPTY_CODE);
  const [showPassword, setShowPassword] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const formRef = useRef(null);

  // Ready for the code when its step opens, and again when a code is rejected and
  // cleared. This waits for the commit: the boxes are disabled while signing in.
  useEffect(() => {
    if (step === 'code') document.getElementById('otp-0')?.focus();
  }, [step, error]);

  const backToPassword = (message = '') => {
    setStep('password');
    setPassword('');
    setOtp(EMPTY_CODE);
    setError(message);
    // After the commit, when the field is visible again.
    setTimeout(() => document.getElementById('password')?.focus(), 0);
  };

  // The server stops accepting codes at this point, so do not let one be typed in vain.
  useEffect(() => {
    if (step !== 'code' || processing) return undefined;
    const timer = setTimeout(() => backToPassword(ERRORS.Expired), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [step, processing, deadline]);

  // Sign in as soon as the code is complete. Deferred a tick so state has caught
  // up when a password manager fills every field at once.
  const submitWhenReady = () => {
    setTimeout(() => {
      if (formRef.current?.checkValidity()) formRef.current.requestSubmit();
    }, 0);
  };

  const otpString = otp.join('');

  const submitPassword = async () => {
    setProcessing(true);
    setError('');
    const startedAt = Date.now();
    try {
      const res = await fetch('/api/auth/callback/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDeadline(startedAt + data.expiresIn * 1000);
        setStep('code');
      } else {
        setError(res.status === 401 ? WRONG_PASSWORD : ERRORS[data.error] || ERRORS.Unavailable);
      }
    } catch {
      setError(ERRORS.Unavailable);
    }
    setProcessing(false);
  };

  const submitCode = async () => {
    if (otpString.length !== OTP_LENGTH) return;
    setProcessing(true);
    setError('');

    const result = await signIn('credentials', {
      redirect: false,
      otp: otpString,
    }).catch(() => ({ error: 'Unavailable' }));

    if (result?.error === 'Expired') {
      setProcessing(false);
      backToPassword(ERRORS.Expired);
    } else if (result?.error) {
      setError(ERRORS[result.error] || WRONG_CODE);
      setOtp(EMPTY_CODE);
      setProcessing(false);
    } else {
      router.push(redirectTarget());
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (processing) return;
    if (step === 'password') submitPassword();
    else submitCode();
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Image src={Logo} alt="" width={40} height={40} priority />
          <h1 className="text-2xl font-semibold">{step === 'code' ? 'Enter your code' : 'Sign in to R2 Drive'}</h1>
          {step === 'code' && (
            <p className="max-w-full break-words text-sm text-ink-muted">Signing in as <span className="text-ink">{username}</span></p>
          )}
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          {/* Hidden rather than removed on the second step, so browsers and password
              managers still see the whole login when it is submitted. */}
          <div hidden={step !== 'password'} className="space-y-4">
            <Input
              id="username"
              label="Username"
              type="text"
              autoComplete="username"
              placeholder="Enter your username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError('');
              }}
              autoCapitalize="none"
              spellCheck={false}
              disabled={processing}
            />

            <Input
              id="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              disabled={processing}
              suffix={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="btn btn-ghost btn-icon"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </button>
              }
            />
          </div>

          {step === 'code' && (
            <OTPInput otp={otp} setOtp={setOtp} disabled={processing} setError={setError} onComplete={submitWhenReady} />
          )}

          {error && (
            <p role="alert" className="text-sm text-danger">{error}</p>
          )}

          <button type="submit" disabled={processing || (step === 'code' && otpString.length !== OTP_LENGTH)} className="btn btn-primary mt-2 w-full">
            {processing ? <><Loader2 aria-hidden className="animate-spin" /> {step === 'code' ? 'Signing in…' : 'Checking…'}</> : step === 'code' ? 'Sign in' : 'Continue'}
          </button>
          {step === 'code' && (
            <button type="button" onClick={() => backToPassword()} disabled={processing} className="btn btn-ghost w-full">
              <ArrowLeft aria-hidden /> Back
            </button>
          )}
        </form>

        <p className="mt-6 text-center">
          <Link
            href="/docs/api"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost btn-sm"
          >
            API docs
            <ExternalLink aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </Link>
        </p>
      </div>
    </main>
  );
}

function Input({ id, label, suffix, ...props }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          required
          {...props}
          className={`custom-input ${suffix ? 'pr-(--control)' : ''}`}
        />
        {suffix && <span className="absolute inset-y-0 right-0">{suffix}</span>}
      </div>
    </div>
  );
}

const OTP_LENGTH = 6;

function OTPInput({ otp, setOtp, disabled, setError, onComplete }) {
  const focusBox = (index) => {
    const el = document.getElementById(`otp-${Math.max(0, Math.min(index, OTP_LENGTH - 1))}`);
    el?.focus();
    el?.select();
  };

  /**
   * Write `digits` into the boxes starting at `startIndex`.
   *
   * Everything funnels through here — typing, pasting, and password-manager
   * autofill. Autofill in particular does NOT emit a paste event: extensions
   * assign the whole code to one box's value and dispatch `input`, so the
   * change handler has to cope with a multi-character value instead of
   * assuming one keystroke per box.
   */
  const fillFrom = (startIndex, digits) => {
    const clean = digits.replace(/\D/g, '');
    if (!clean) return;

    const next = [...otp];
    // A complete code always lands in box 0, wherever it was dropped.
    const start = clean.length >= OTP_LENGTH ? 0 : startIndex;

    for (let i = 0; i < clean.length && start + i < OTP_LENGTH; i++) {
      next[start + i] = clean[i];
    }

    setOtp(next);
    setError('');
    focusBox(start + clean.length);
    if (next.every(Boolean)) onComplete();
  };

  const handleChange = (value, index) => {
    if (value === '') {
      const next = [...otp];
      next[index] = '';
      setOtp(next);
      setError('');
      return;
    }
    fillFrom(index, value);
  };

  const handleKeyDown = (e, index) => {
    if (e.key === 'Backspace') {
      if (otp[index]) return; // let the change handler clear this box
      e.preventDefault();
      if (index > 0) {
        const next = [...otp];
        next[index - 1] = '';
        setOtp(next);
        focusBox(index - 1);
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (e, index) => {
    e.preventDefault();
    const clip = e.clipboardData;
    // Extensions are inconsistent about the flavour they publish.
    const text = clip.getData('text/plain') || clip.getData('text') || clip.getData('Text') || '';
    fillFrom(index, text.slice(0, 32));
  };

  return (
    <fieldset>
      <legend className="field-label">Code from your authenticator app</legend>
      <div className="grid grid-cols-6 gap-2">
        {otp.map((data, index) => (
          <input
            key={index}
            id={`otp-${index}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            // No maxLength: the browser would clip a 6-digit paste to one
            // character before React ever sees it.
            // Only the first box advertises one-time-code, otherwise browsers
            // race to autofill all six with the same full string.
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
            placeholder="0"
            value={data}
            disabled={disabled}
            onChange={(e) => handleChange(e.target.value, index)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            onPaste={(e) => handlePaste(e, index)}
            onFocus={(e) => e.target.select()}
            className="custom-input px-0 text-center font-semibold"
          />
        ))}
      </div>
    </fieldset>
  );
}
