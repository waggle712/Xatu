import type { ShopMessageView } from '@xatu/shared';
import { MessagesSquare } from 'lucide-react';
import { when } from '@/lib/client/api';
import { Empty, Notice } from './ui/primitives';

/**
 * A reported shop conversation, oldest message first. Bodies are user content: rendered as
 * plain text only (React escapes it; no HTML, no auto-linking). Photos come from API URLs.
 */
export function ConversationTranscript({ messages }: { messages: ShopMessageView[] }) {
  const ordered = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <div className="stack loose">
      <Notice>
        <strong>Viewing is logged.</strong> Your name and the time are recorded each time you open
        this conversation.
      </Notice>
      {ordered.length === 0 ? (
        <div className="card">
          <Empty icon={MessagesSquare} title="No messages" />
        </div>
      ) : (
        <ol className="card pad transcript">
          {ordered.map((m) => (
            <li key={m.id} className={m.from === 'buyer' ? undefined : 'maker'}>
              <div className="muted small">
                <strong>{m.from === 'buyer' ? 'Buyer' : 'Seller'}</strong>, {when(m.createdAt)}
              </div>
              <div className={m.from === 'buyer' ? 'bubble' : 'bubble maker'}>
                {m.removed ? (
                  <span className="muted">Account deleted</span>
                ) : (
                  <>
                    {m.body && <p className="prose">{m.body}</p>}
                    {m.photos.length > 0 && (
                      <div className="row">
                        {m.photos.map((p) => (
                          <img
                            key={p.id}
                            src={p.urls.card}
                            alt="Photo sent in the conversation"
                            width={160}
                            style={{ height: 'auto', borderRadius: 8 }}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
