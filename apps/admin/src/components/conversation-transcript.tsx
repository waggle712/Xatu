import type { ShopMessageView } from '@xatu/shared';
import { when } from '@/lib/client/api';

/**
 * A reported shop conversation, oldest message first. Bodies are user content: rendered as
 * plain text only (React escapes it; no HTML, no auto-linking). Photos come from API URLs.
 */
export function ConversationTranscript({ messages }: { messages: ShopMessageView[] }) {
  const ordered = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <>
      <p className="card" role="note">
        <strong>Viewing is logged.</strong> Your name and the time are recorded each time you open
        this conversation.
      </p>
      {ordered.length === 0 ? (
        <p className="muted">No messages.</p>
      ) : (
        <ol className="card stack" style={{ listStyle: 'none', padding: '1rem' }}>
          {ordered.map((m) => (
            <li key={m.id} className="stack">
              <p className="muted">
                <span className="badge">{m.from === 'buyer' ? 'Buyer' : 'Seller'}</span> ·{' '}
                {when(m.createdAt)}
              </p>
              {m.removed ? (
                <p className="muted">Account deleted</p>
              ) : (
                <>
                  {m.body && <p style={{ whiteSpace: 'pre-wrap' }}>{m.body}</p>}
                  {m.photos.length > 0 && (
                    <div className="row">
                      {m.photos.map((p) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={p.id}
                          src={p.urls.card}
                          alt="Photo sent in the conversation"
                          width={160}
                          style={{ height: 'auto' }}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
