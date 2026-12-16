'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionUser } from '../../../lib/auth';
import { deleteUserStore } from '../../../lib/db';
import { deleteStore } from '../../../lib/stores';

export async function deleteStoreAction(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const storeId = String(formData.get('storeId') ?? '').trim();
  if (!storeId) return;

  await deleteStore(storeId);
  await deleteUserStore(storeId).catch((err) => console.error('deleteUserStore failed:', err));
  revalidatePath('/studio/stores');
  revalidatePath('/studio');
  revalidatePath('/');
}
