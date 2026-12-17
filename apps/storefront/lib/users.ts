import 'server-only';
import { api, seg } from './api';
import { ensureSessionId, sessionPath } from './session';
import type { UserSession } from './auth';

/** Studio users and their saved wizard selections live in the identity service. */

export type SavedSelection = Record<string, string | string[]>;

/** Signs the Studio user in to this browser's session. Returns how many stores they have. Actions/routes only. */
export async function signInUser(user: UserSession): Promise<{ storeCount: number }> {
  const sid = await ensureSessionId();
  return api.put<{ storeCount: number }>(`/identity/sessions/${seg(sid)}/user`, { user });
}

export async function signOutUser(): Promise<void> {
  const path = await sessionPath();
  if (path) await api.delete(`${path}/user`);
}

/** Recent users, for the demo sign-in screen. */
export async function listUsers(): Promise<UserSession[]> {
  return (await api.get<{ users: UserSession[] }>('/identity/users/recent')).users;
}

export async function countUserStores(email: string): Promise<number> {
  return (await api.get<{ count: number }>(`/identity/users/${seg(email)}/store-count`)).count;
}

export async function getUserSelection(email: string): Promise<SavedSelection | null> {
  return (await api.get<{ selection: SavedSelection | null }>(`/identity/users/${seg(email)}/selection`)).selection;
}

export async function saveUserSelection(email: string, selection: SavedSelection): Promise<void> {
  await api.put(`/identity/users/${seg(email)}/selection`, { selection });
}

/** Google sign-in: identity exchanges the code (it holds the client secret) and signs the user in. */
export async function exchangeGoogleCode(code: string, redirectUri: string): Promise<{ user: UserSession; storeCount: number }> {
  const sid = await ensureSessionId();
  return api.post('/identity/oauth/google/exchange', { code, redirectUri, sid });
}
