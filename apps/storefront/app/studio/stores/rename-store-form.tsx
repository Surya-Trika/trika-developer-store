'use client';

import { useState } from 'react';
import { renameStoreAction } from './actions';

export function RenameStoreForm({ storeId, storeName }: { storeId: string; storeName: string }) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <div className="st-store-name">
        <strong>{storeName}</strong>
        <button type="button" className="st-rename-btn" onClick={() => setEditing(true)}>Rename</button>
      </div>
    );
  }

  return (
    <form
      action={async (fd) => {
        await renameStoreAction(fd);
        setEditing(false);
      }}
      className="st-rename-form"
    >
      <input type="hidden" name="storeId" value={storeId} />
      <input
        name="name"
        type="text"
        required
        minLength={2}
        maxLength={40}
        defaultValue={storeName}
        aria-label="Site name"
        autoFocus
      />
      <button type="submit" className="st-rename-save">Save</button>
      <button type="button" className="st-rename-btn" onClick={() => setEditing(false)}>Cancel</button>
    </form>
  );
}
