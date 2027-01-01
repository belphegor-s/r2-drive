'use client';

import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Eye, EyeOff, Loader2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import Logo from '@/assets/logo/logo.svg';

const ERRORS = {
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

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']); // 6-digit OTP state
  const [showPassword, setShowPassword] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const formRef = useRef(null);

  // A rejected code is cleared, so put the cursor back for the next one. This
  // waits for the commit because the boxes are disabled while signing in.
  useEffect(() => {
    if (error) document.getElementById('otp-0')?.focus();
  }, [error]);

  // Sign in as soon as the code is complete. Deferred a tick so state has caught
  // up when a password manager fills every field at once.
  const submitWhenReady = () => {
    setTimeout(() => {
      if (formRef.current?.checkValidity()) formRef.current.requestSubmit();
    }, 0);
  };

  const otpString = otp.join('');
  const isFormValid = username && password && otpString.length === 6;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (processing) return;
    setProcessing(true);
    setError('');

    const result = await signIn('credentials', {
      redirect: false,
      username,
      password,
      otp: otpString, // Pass OTP to NextAuth
    });

    if (result?.error) {
      setError(ERRORS[result.error] || 'Wrong username, password or code. Try again with a new code.');
      setOtp(['', '', '', '', '', '']);
      setProcessing(false);
    } else {
      router.push(redirectTarget());
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Image src={Logo} alt="" width={40} height={40} priority />
          <h1 className="text-2xl font-semibold">Sign in to R2 Drive</h1>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="username"
            label="Username"
            type="text"
            autoComplete="username"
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

          {/* OTP 6-Box Input Component */}
          <OTPInput otp={otp} setOtp={setOtp} disabled={processing} setError={setError} onComplete={submitWhenReady} />

          {error && (
            <p role="alert" className="text-sm text-danger">{error}</p>
          )}

          <button type="submit" disabled={processing || !isFormValid} className="btn btn-primary mt-2 w-full">
            {processing ? <><Loader2 aria-hidden className="animate-spin" /> Signing in…</> : 'Sign in'}
          </button>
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
