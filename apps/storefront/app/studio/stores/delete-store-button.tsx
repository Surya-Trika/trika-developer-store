'use client';

import { deleteStoreAction } from './actions';

export function DeleteStoreButton({ storeId, storeName }: { storeId: string; storeName: string }) {
  return (
    <form
      action={deleteStoreAction}
      onSubmit={(e) => {
        if (!window.confirm(`Delete "${storeName}"? This removes its pages and settings.`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="storeId" value={storeId} />
      <button type="submit" className="st-danger-btn">Delete</button>
    </form>
  );
}
