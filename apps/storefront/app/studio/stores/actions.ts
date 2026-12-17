'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionUser } from '../../../lib/auth';
import { deleteStore, renameStore } from '../../../lib/stores';
import { canManageStore } from '../../../lib/studio-access';

/** Deletes the store. studio removes it; cms (site files) and identity (store list) follow from its event. */
export async function deleteStoreAction(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const storeId = String(formData.get('storeId') ?? '').trim();
  if (!storeId) return;
  // Signed in is not enough: only the store's owner (or an admin) may delete it.
  if (!(await canManageStore(user, storeId))) return;

  await deleteStore(storeId);
  revalidatePath('/studio/stores');
  revalidatePath('/studio');
  revalidatePath('/');
}

export async function renameStoreAction(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const storeId = String(formData.get('storeId') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  if (!storeId || name.length < 2) return;
  if (!(await canManageStore(user, storeId))) return;

  await renameStore(storeId, name);
  revalidatePath('/studio/stores');
  revalidatePath('/studio');
  revalidatePath(`/studio/${storeId}`);
  revalidatePath(`/studio/${storeId}/edit`);
  revalidatePath('/');
}
