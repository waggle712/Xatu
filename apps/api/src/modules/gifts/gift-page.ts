import { APP_NAME } from '@xatu/config/brand';
import { escapeHtml, STYLE, topBar } from '../content/web-preview.js';

/** The recipient's page (prompt 28): no scripts; one plain form; never the address back. */
export function giftCsp(mediaOrigins: string[]): string {
  const media = ["'self'", ...mediaOrigins].join(' ');
  return [
    "default-src 'none'",
    'img-src data:',
    "font-src 'self'",
    `media-src ${media}`,
    "style-src 'unsafe-inline'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const EXTRA = `
  .note { font-size: 1.15rem; white-space: pre-wrap; }
  form { display: grid; gap: 12px; margin-top: 16px; }
  label { font-weight: 600; }
  input { display: block; width: 100%; margin-top: 4px; font: inherit; padding: 12px; min-height: 48px; border-radius: 10px; border: 1px solid var(--muted); background: var(--raised); color: var(--ink); }
  fieldset { border: 0; padding: 0; display: grid; gap: 8px; }
  .slot { display: flex; align-items: center; gap: 8px; min-height: 48px; font-weight: 400; }
  .slot input { width: auto; min-height: 0; margin: 0; }
  button { font: inherit; min-height: 48px; border-radius: 999px; border: 0; padding: 12px 20px; background: var(--action); color: var(--on-action); font-weight: 700; }
  #code { font-size: 2rem; letter-spacing: .3em; font-weight: 700; }
  .error { font-weight: 700; }
`;

function shell(title: string, body: string): string {
  return `<!doctype html>
<html lang="ta">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="robots" content="noindex">
    <meta name="referrer" content="no-referrer">
    <title>${escapeHtml(title)} · ${escapeHtml(APP_NAME)}</title>
    <style>${STYLE}${EXTRA}</style>
  </head>
  <body><header class="top">${topBar()}</header><main>${body}</main></body>
</html>
`;
}

export interface GiftPageInput {
  senderName: string;
  shopName: string;
  items: string;
  cardText: string | null;
  voiceNoteUrl: string | null;
  state:
    | { kind: 'claim'; slots: { start: string; label: string }[]; error?: string; name: string }
    | { kind: 'claimed'; slot: string; code: string | null; delivered: boolean }
    | { kind: 'cancelled' };
}

export function giftPageHtml(p: GiftPageInput): string {
  const e = escapeHtml;
  const head = `
    <h1>🎁 ${e(p.senderName)} sent you a gift · <span lang="ta">உங்களுக்கு ஒரு பரிசு</span></h1>
    <p>${e(p.items)} · ${e(p.shopName)}</p>
    ${p.cardText ? `<p class="note">${e(p.cardText)}</p>` : ''}
    ${p.voiceNoteUrl ? `<audio controls preload="none" src="${e(p.voiceNoteUrl)}"></audio>` : ''}`;
  const s = p.state;
  if (s.kind === 'cancelled') {
    return shell(
      'Gift',
      `${head}<p>This gift was cancelled. · <span lang="ta">இந்தப் பரிசு ரத்து செய்யப்பட்டது.</span></p>`,
    );
  }
  if (s.kind === 'claimed') {
    return shell(
      'Gift',
      `${head}
      <p>${s.delivered ? 'Delivered. Enjoy! · <span lang="ta">வழங்கப்பட்டது.</span>' : `Arriving ${e(s.slot)} · <span lang="ta">வருகை ${e(s.slot)}</span>`}</p>
      ${
        s.code
          ? `<p>Show this code to the maker when it arrives · <span lang="ta">பரிசு வரும்போது இந்தக் குறியீட்டைக் காட்டுங்கள்</span></p><p id="code">${e(s.code)}</p>`
          : ''
      }`,
    );
  }
  const slots = s.slots
    .map(
      (t, i) =>
        `<label class="slot"><input type="radio" name="slotStart" value="${e(t.start)}"${i === 0 ? ' checked' : ''} required> ${e(t.label)}</label>`,
    )
    .join('');
  return shell(
    'Gift',
    `${head}
    <form method="post">
      ${s.error ? `<p class="error" role="alert">${e(s.error)}</p>` : ''}
      <h2>When should it come? · <span lang="ta">எப்போது வர வேண்டும்?</span></h2>
      <fieldset>${slots || '<p>No delivery times left. Please contact the sender.</p>'}</fieldset>
      <h2>Where? · <span lang="ta">எங்கே?</span></h2>
      <p>Only the maker sees your address. · <span lang="ta">உங்கள் முகவரியைக் கைவினைஞர் மட்டுமே பார்ப்பார்.</span></p>
      <label>Name · <span lang="ta">பெயர்</span><input name="name" value="${e(s.name)}" required maxlength="80" autocomplete="name"></label>
      <label>House and street · <span lang="ta">வீடு, தெரு</span><input name="line1" required minlength="3" maxlength="200" autocomplete="address-line1"></label>
      <label>Area (optional) · <span lang="ta">பகுதி</span><input name="line2" maxlength="200" autocomplete="address-line2"></label>
      <label>Landmark (optional) · <span lang="ta">அடையாளம்</span><input name="landmark" maxlength="100"></label>
      <label>Pincode · <span lang="ta">அஞ்சல் குறியீடு</span><input name="pincode" required inputmode="numeric" pattern="6[0-9]{5}" autocomplete="postal-code"></label>
      <button type="submit">Confirm · <span lang="ta">உறுதிசெய்</span></button>
    </form>`,
  );
}

export function giftGoneHtml(): string {
  return shell(
    'Gift',
    `<h1>This gift link has expired · <span lang="ta">இந்த இணைப்பு காலாவதியானது</span></h1>`,
  );
}

export function giftNotFoundHtml(): string {
  return shell('Gift', `<h1>Gift not found · <span lang="ta">பரிசு இல்லை</span></h1>`);
}
