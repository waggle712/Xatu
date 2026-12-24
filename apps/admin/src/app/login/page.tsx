'use client';

import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '@xatu/config/brand';
import emblem from '@/assets/emblem-large-dark.png';
import { Button, Notice } from '@/components/ui/primitives';
import { firebaseConfigured, phoneSignIn } from '@/lib/client/firebase';

const DEV_SIGNIN =
  process.env.NEXT_PUBLIC_ADMIN_DEV_SIGNIN === 'true' && process.env.NODE_ENV !== 'production';

type Step = 'phone' | 'otp' | 'enrol' | 'code';
const HEADING: Record<Step, string> = {
  phone: 'Sign in',
  otp: 'Enter the code we sent',
  enrol: 'Set up your authenticator app',
  code: 'Enter your authenticator code',
};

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

  const startAgain = () => {
    setStep('phone');
    setOtp('');
    setCode('');
    setError('');
  };
  const configured = DEV_SIGNIN || firebaseConfigured();

  return (
    <main className="login">
      <div className="login-brand">
        <h1>{APP_NAME} staff console</h1>
        <img className="emblem" src={emblem.src} alt="" width={1000} height={811} />
        <p>For staff only. Everything you do here is written to the audit log.</p>
      </div>
      <div className="login-form">
        <div className="stack">
          <h2>{HEADING[step]}</h2>
          {expired && step === 'phone' && (
            <Notice>
              You were signed out. That happens after 30 minutes without activity, after 12 hours,
              or when your access changes. Sign in again.
            </Notice>
          )}
          {!configured && (
            <Notice tone="bad">
              Phone sign-in is not set up for this console yet (Firebase Web app missing).
            </Notice>
          )}

          {step === 'phone' && (
            <form className="stack" onSubmit={sendOtp}>
              <label className="field">
                Staff phone number
                <input
                  className="input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))}
                />
                {DEV_SIGNIN && (
                  <span className="hint">Laptop test sign-in: the code is 123456.</span>
                )}
              </label>
              <Button
                type="submit"
                variant="primary"
                className="block"
                busy={busy}
                disabled={!configured}
              >
                {busy ? 'Sending…' : 'Send code'}
              </Button>
              <div id="recaptcha" />
            </form>
          )}

          {step === 'otp' && (
            <form className="stack" onSubmit={checkOtp}>
              <label className="field">
                Code sent to {phone}
                <input
                  className="input code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.trim())}
                />
              </label>
              <Button type="submit" variant="primary" className="block" busy={busy}>
                {busy ? 'Checking…' : 'Continue'}
              </Button>
              <Button variant="quiet" className="block" onClick={startAgain}>
                Use another number
              </Button>
            </form>
          )}

          {step === 'enrol' && enrol && (
            <div className="stack">
              <p>
                Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator
                or similar). You will need a code from it every time you sign in.
              </p>
              {/* A local data URL, never sent anywhere. */}
              <img className="qr" src={enrol.qr} alt="QR code for your authenticator app" />
              <p className="small">
                Can&apos;t scan? Enter this key by hand:{' '}
                <code style={{ overflowWrap: 'anywhere' }}>{enrol.secret}</code>
              </p>
              <Button variant="primary" className="block" onClick={() => setStep('code')}>
                I have added it
              </Button>
            </div>
          )}

          {step === 'code' && (
            <form className="stack" onSubmit={checkCode}>
              <label className="field">
                6-digit code from your authenticator app
                <input
                  className="input code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
                />
              </label>
              <Button type="submit" variant="primary" className="block" busy={busy}>
                {busy ? 'Checking…' : 'Sign in'}
              </Button>
              <Button variant="quiet" className="block" onClick={startAgain}>
                Start again
              </Button>
            </form>
          )}

          {error && <Notice tone="bad">{error}</Notice>}
        </div>
      </div>
    </main>
  );
}
