'use client';

import type { ConversationView, ShopMessageView } from '@xatu/shared';
import { Gavel } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { ConversationTranscript } from '@/components/conversation-transcript';
import { ReportResolve } from '@/components/report-resolve-form';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
import { Button, ErrorState, Loading, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';

export default function ReportedConversation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const may = useMay();
  const { refresh } = useCounts();
  const { data, error, reload } = useData<{
    conversation: ConversationView;
    messages: ShopMessageView[];
  }>(`reports/${id}/conversation`);
  const [resolving, setResolving] = useState(false);
  useCrumb('Reported chat');
  if (error || !data) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading />}
      </div>
    );
  }
  const { shop, buyer } = data.conversation;
  return (
    <>
      <PageHeader
        title="Reported chat"
        lead={`${shop.businessName} (@${shop.handle}) with ${buyer.deleted ? 'a deleted account' : (buyer.displayName ?? 'a buyer')}`}
        actions={
          may('POST /admin/reports/:id/resolve') && (
            <Button variant="primary" icon={Gavel} onClick={() => setResolving(true)}>
              Resolve report
            </Button>
          )
        }
      />
      <ConversationTranscript messages={data.messages} />
      {resolving && (
        <ReportResolve
          reportId={id}
          targetType="conversation"
          onClose={() => setResolving(false)}
          onDone={() => {
            refresh();
            router.push('/reports');
          }}
        />
      )}
    </>
  );
}
