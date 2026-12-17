'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { saveStoreSecrets } from '../../../lib/secrets';
import { adapters, markStoreConnected } from '../../../lib/stores';
import { testConnection } from '../../../lib/studio/create-store';

export async function connectStoreAction(formData: FormData) {
  const storeId = String(formData.get('storeId') ?? '').trim();
  const adapterId = String(formData.get('adapterId') ?? '').trim();
  const returnTo = String(formData.get('returnTo') ?? `/studio/${storeId}`).trim();
  if (!storeId || !adapterId) return;

  const info = adapters.list().find((a) => a.id === adapterId);
  if (!info) return;

  const credentials = Object.fromEntries(
    info.settings.map((s) => [s.key, String(formData.get(`cred.${s.key}`) ?? '').trim()]),
  );
  const nonEmpty = Object.fromEntries(Object.entries(credentials).filter(([, v]) => Boolean(v)));

  try {
    await testConnection(adapterId, credentials);
    await saveStoreSecrets(storeId, nonEmpty);
    await markStoreConnected(storeId, adapterId);
  } catch (error) {
    const msg = encodeURIComponent((error as Error).message.slice(0, 200));
    const sep = returnTo.includes('?') ? '&' : '?';
    const param = returnTo.includes('/studio/') ? 'error' : 'connectError';
    redirect(`${returnTo}${sep}${param}=${msg}`);
  }

  revalidatePath(`/studio/${storeId}`);
  revalidatePath(`/studio/${storeId}/edit`);
  revalidatePath('/');
  if (returnTo.includes('/studio/')) {
    const sep = returnTo.includes('?') ? '&' : '?';
    redirect(`${returnTo}${sep}notice=${encodeURIComponent(`${info.label} account connected & verified`)}`);
  }
  redirect(returnTo);
}

export async function resetVtexAccountAction(formData: FormData) {
  const storeId = String(formData.get('storeId') ?? '').trim();
  if (!storeId) return;
  await saveStoreSecrets(storeId, {});
  revalidatePath(`/studio/${storeId}`);
  revalidatePath(`/studio/${storeId}/edit`);
  revalidatePath('/');
  redirect(`/studio/${storeId}/edit?page=vtex&notice=${encodeURIComponent('Reset to default VTEX account (trika)')}`);
}
