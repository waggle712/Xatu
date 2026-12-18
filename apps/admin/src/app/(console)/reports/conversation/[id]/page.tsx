'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ConversationView, ShopMessageView } from '@xatu/shared';
import { ConversationTranscript } from '@/components/conversation-transcript';
import { ReportResolveForm } from '@/components/report-resolve-form';
import { apiGet } from '@/lib/client/api';

export default function ReportedConversation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [data, setData] = useState<{
    conversation: ConversationView;
    messages: ShopMessageView[];
  } | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await apiGet(`reports/${id}/conversation`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <div role="alert">
        <p className="error">{error}</p>
        <button onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  if (!data) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>Reported conversation</h1>
      <p className="muted">
        {data.conversation.shop.businessName} (@{data.conversation.shop.handle}) with{' '}
        {data.conversation.buyer.deleted
          ? 'Deleted user'
          : (data.conversation.buyer.displayName ?? 'Buyer')}
      </p>
      <ConversationTranscript messages={data.messages} />
      <h2>Resolve</h2>
      <div className="card">
        <ReportResolveForm
          reportId={id}
          targetType="conversation"
          onDone={() => router.push('/reports')}
        />
      </div>
    </>
  );
}
