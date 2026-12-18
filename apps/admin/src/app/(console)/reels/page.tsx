'use client';

import { useState } from 'react';
import type { AdminReelItem } from '@xatu/shared';
import { ListView } from '@/components/list-view';
import { reelColumns } from '@/components/reel-columns';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';

export default function Reels() {
  const [status, setStatus] = useState('');
  const [shopInput, setShopInput] = useState('');
  const [shop, setShop] = useState('');
  const query = [
    status && `status=${encodeURIComponent(status)}`,
    shop && `shop=${encodeURIComponent(shop)}`,
  ]
    .filter(Boolean)
    .join('&');
  const list = useList<AdminReelItem>(`reels${query ? `?${query}` : ''}`);
  return (
    <>
      <h1>Reels</h1>
      <form
        className="row card"
        onSubmit={(e) => {
          e.preventDefault();
          setShop(shopInput.trim());
        }}
      >
        <StatusFilter
          label="Status"
          value={status}
          options={['pending', 'live', 'held', 'removed']}
          onChange={setStatus}
        />
        <label>
          Shop (handle)
          <input value={shopInput} onChange={(e) => setShopInput(e.target.value)} />
        </label>
        <button>Apply</button>
      </form>
      <ListView {...list} rowKey={(r) => r.id} empty="No reels here." columns={reelColumns} />
    </>
  );
}
