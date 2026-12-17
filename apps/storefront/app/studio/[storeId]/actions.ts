'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, seg } from '../../../lib/api';
import { adapterInfos } from '../../../lib/stores';
import { requireStoreAccess } from '../../../lib/studio-access';

/** Only same-site paths: returnTo comes from the form, so an absolute URL would be an open redirect. */
const safePath = (value: string, fallback: string) => (value.startsWith('/') && !value.startsWith('//') ? value : fallback);

/**
 * Tests and saves the store's own platform account (studio service). A blank
 * secret keeps the saved one while the other settings are unchanged.
 */
export async function connectStoreAction(formData: FormData) {
  const storeId = String(formData.get('storeId') ?? '').trim();
  const adapterId = String(formData.get('adapterId') ?? '').trim();
  const returnTo = safePath(String(formData.get('returnTo') ?? '').trim(), `/studio/${storeId}`);
  if (!storeId || !adapterId) return;
  // Saving an account replaces where the store's data and orders go: only its owner may do that.
  await requireStoreAccess(storeId);

  const info = (await adapterInfos()).find((a) => a.id === adapterId);
  if (!info) return;

  const credentials = Object.fromEntries(
    info.settings.map((s) => [s.key, String(formData.get(`cred.${s.key}`) ?? '').trim()]),
  );

  try {
    await api.post(`/studio/stores/${seg(storeId)}/connect`, { adapterId, credentials });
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

/** Forgets the store's own account, so it uses the server's (VTEX: the default demo account). */
export async function resetPlatformAccountAction(formData: FormData) {
  const storeId = String(formData.get('storeId') ?? '').trim();
  const adapterId = String(formData.get('adapterId') ?? '').trim();
  const info = (await adapterInfos()).find((a) => a.id === adapterId);
  if (!storeId || !info) return;
  await requireStoreAccess(storeId);
  await api.post(`/studio/stores/${seg(storeId)}/reset-account`, { adapterId });
  revalidatePath(`/studio/${storeId}`);
  revalidatePath(`/studio/${storeId}/edit`);
  revalidatePath('/');
  const notice = adapterId === 'vtex' ? 'Reset to default VTEX account (trika)' : `Reset to the server's ${info.label} account`;
  redirect(`/studio/${storeId}/edit?page=${adapterId}&notice=${encodeURIComponent(notice)}`);
}
