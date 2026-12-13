'use client';

import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '@xatu/config/brand';
import { firebaseConfigured, phoneSignIn } from '@/lib/client/firebase';

const DEV_SIGNIN =
  process.env.NEXT_PUBLIC_ADMIN_DEV_SIGNIN === 'true' && process.env.NODE_ENV !== 'production';

type Step = 'phone' | 'otp' | 'enrol' | 'code';

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) throw new Error(data.message ?? 'Sign-in failed.');
  return data;
}

export default function LoginPage() {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('+91');
  const [otp, setOtp] = useState('');
  const [code, setCode] = useState('');
  const [enrol, setEnrol] = useState<{ secret: string; qr: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const confirm = useRef<((otp: string) => Promise<string>) | null>(null);

  useEffect(() => {
    setExpired(new URLSearchParams(window.location.search).has('expired'));
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function afterPhone(idToken: string) {
    const r = await post('/api/auth/start', { firebaseIdToken: idToken });
    if (r.step === 'enrol') {
      setEnrol({
        secret: r.secret!,
        qr: await QRCode.toDataURL(r.otpauthUri!, { margin: 1, width: 240 }),
      });
      setStep('enrol');
    } else {
      setStep('code');
    }
  }

  const sendOtp = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!/^\+91\d{10}$/.test(phone))
        throw new Error('Enter an Indian mobile number: +91 and 10 digits.');
      if (DEV_SIGNIN) {
        setStep('otp');
        return;
      }
      confirm.current = await phoneSignIn(phone, 'recaptcha');
      setStep('otp');
    });
  };

  const checkOtp = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const idToken = DEV_SIGNIN ? `dev|${phone}|${otp}` : await confirm.current!(otp);
      await afterPhone(idToken);
    });
  };

  const checkCode = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await post('/api/auth/verify', { code });
      window.location.assign('/');
    });
  };

  const configured = DEV_SIGNIN || firebaseConfigured();

  return (
    <main className="main" style={{ maxWidth: '34rem', margin: '0 auto' }}>
      <h1>{APP_NAME} staff console</h1>
      {expired && step === 'phone' && (
        <p className="card" role="status">
          You were signed out (30 minutes without activity, or 12 hours in total). Sign in again.
        </p>
      )}
      {!configured && (
        <p className="card error" role="alert">
          Phone sign-in is not set up for this console yet (Firebase Web app missing).
        </p>
      )}

      {step === 'phone' && (
        <form className="card stack" onSubmit={sendOtp}>
          <label>
            Staff phone number
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))}
            />
          </label>
          {DEV_SIGNIN && <p className="muted">Laptop test sign-in: the code is 123456.</p>}
          <button className="primary" disabled={busy || !configured}>
            {busy ? 'Sending…' : 'Send code'}
          </button>
          <div id="recaptcha" />
        </form>
      )}

      {step === 'otp' && (
        <form className="card stack" onSubmit={checkOtp}>
          <label>
            Code sent to {phone}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otp}
              onChange={(e) => setOtp(e.target.value.trim())}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Checking…' : 'Continue'}
          </button>
        </form>
      )}

      {step === 'enrol' && enrol && (
        <div className="card stack">
          <h2>Set up your authenticator app</h2>
          <p>
            Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator or
            similar). You will need a code from it every time you sign in.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- local data URL, never sent anywhere */}
          <img className="qr" src={enrol.qr} alt="QR code for your authenticator app" />
          <p>
            Can&apos;t scan? Enter this key by hand: <code>{enrol.secret}</code>
          </p>
          <button className="primary" onClick={() => setStep('code')}>
            I have added it
          </button>
        </div>
      )}

      {step === 'code' && (
        <form className="card stack" onSubmit={checkCode}>
          <label>
            6-digit code from your authenticator app
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Checking…' : 'Sign in'}
          </button>
        </form>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
