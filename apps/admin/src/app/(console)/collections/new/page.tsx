'use client';

import type { AdminCollectionView } from '@xatu/shared';
import { useRouter } from 'next/navigation';
import { CollectionEditor } from '@/components/collection-editor';
import { PageHeader } from '@/components/ui/primitives';

export default function NewCollection() {
  const router = useRouter();
  return (
    <>
      <PageHeader
        title="Make a collection"
        lead="Choose a photo, pick the products in it, then press the photo where each one is. It stays hidden until someone approves it."
      />
      <CollectionEditor
        onSaved={(c: AdminCollectionView) => router.replace(`/collections/${c.id}`)}
      />
    </>
  );
}
