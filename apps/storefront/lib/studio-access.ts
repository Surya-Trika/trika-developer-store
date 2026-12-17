import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { api, ApiError, seg } from './api';
import { getSessionUser, type UserSession } from './auth';

/**
 * Who may manage a store in the Studio (page builder, platform account, orders,
 * publishing, code download, rename and delete):
 *
 * - its owner: the signed-in user it was created under;
 * - Studio admins: STUDIO_ADMIN_EMAILS, a comma-separated list of emails;
 * - a store with no recorded owner (the built-in demos, and stores made before
 *   owners were recorded): admins only in production; any signed-in user in
 *   development, so local work keeps going.
 *
 * Pages and actions call requireStoreAccess first. A signed-out visitor goes to
 * /login; a signed-in user without access gets a 404, so store ids are not confirmed.
 */

interface StoreOwner {
  ownerEmail: string | null;
  demo: boolean;
}

const normalise = (email: string) => email.trim().toLowerCase();

function adminEmails(): Set<string> {
  return new Set((process.env['STUDIO_ADMIN_EMAILS'] ?? '').split(',').map(normalise).filter(Boolean));
}

/** The store's recorded owner, or null when the store does not exist. */
async function storeOwner(storeId: string): Promise<StoreOwner | null> {
  try {
    return await api.get<StoreOwner>(`/studio/stores/${seg(storeId)}/owner`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function isStudioAdmin(user: Pick<UserSession, 'email'>): boolean {
  return adminEmails().has(normalise(user.email));
}

/** Whether this user may manage the store. False for a store that does not exist. */
export async function canManageStore(user: Pick<UserSession, 'email'> | null, storeId: string): Promise<boolean> {
  if (!user || !storeId) return false;
  const owner = await storeOwner(storeId);
  if (!owner) return false;
  if (isStudioAdmin(user)) return true;
  if (owner.ownerEmail) return owner.ownerEmail === normalise(user.email);
  return process.env.NODE_ENV !== 'production';
}

/** For pages and server actions: the signed-in user who may manage this store, or a redirect / 404. */
export async function requireStoreAccess(storeId: string): Promise<UserSession> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (!(await canManageStore(user, storeId))) notFound();
  return user;
}

/** For route handlers, which answer with a status instead of redirecting. */
export async function storeAccessStatus(storeId: string): Promise<200 | 401 | 404> {
  const user = await getSessionUser();
  if (!user) return 401;
  return (await canManageStore(user, storeId)) ? 200 : 404;
}

/** The stores this user may manage, for the "Your stores" list. */
export async function filterManageable<T extends { id: string }>(user: Pick<UserSession, 'email'>, stores: T[]): Promise<T[]> {
  const allowed = await Promise.all(stores.map((s) => canManageStore(user, s.id)));
  return stores.filter((_, i) => allowed[i]);
}
