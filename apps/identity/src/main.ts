import { z } from 'zod';
import { badRequest, bus, createService, env, HttpError, kv, startService, TOPICS } from '@trika/backend-core';
import { deleteSession, getSession, isSessionId, newSessionId, updateSession } from './sessions';
import { countUserStores, deleteUserStore, getUserSelection, listUsers, recordUserStore, saveUserSelection, upsertUser, type UserSession } from './users';

/**
 * Identity service: sessions (Redis), Studio users and their saved wizard
 * selections (Postgres), Google sign-in, and which stores each user made.
 */
const app = createService('identity');

const SidParams = z.object({ sid: z.string().refine(isSessionId, 'Invalid session id') });
const SidStoreParams = SidParams.extend({ storeId: z.string().min(1).max(80) });
const EmailParams = z.object({ email: z.string().email().max(200) });

const UserSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(200),
  picture: z.string().url().max(2000).optional(),
  provider: z.enum(['google', 'google-demo']),
});

/* ---- Sessions ---- */

app.post('/sessions', async () => {
  const sid = newSessionId();
  await updateSession(sid, () => undefined);
  return { sid };
});

app.get('/sessions/:sid', async (request) => {
  const { sid } = SidParams.parse(request.params);
  return { session: await getSession(sid) };
});

app.delete('/sessions/:sid', async (request) => {
  const { sid } = SidParams.parse(request.params);
  await deleteSession(sid);
  return { ok: true };
});

/** Signs a Studio user in to the session (and records the login). */
app.put('/sessions/:sid/user', async (request) => {
  const { sid } = SidParams.parse(request.params);
  const user = UserSchema.parse((request.body as { user?: unknown })?.user);
  const session: UserSession = { ...user, email: user.email.toLowerCase() };
  await upsertUser(session).catch((err) => request.log.error(`upsertUser failed: ${(err as Error).message}`));
  await updateSession(sid, (s) => {
    s.user = session;
  });
  return { user: session, storeCount: await countUserStores(session.email).catch(() => 0) };
});

app.delete('/sessions/:sid/user', async (request) => {
  const { sid } = SidParams.parse(request.params);
  await updateSession(sid, (s) => {
    s.user = null;
  });
  return { ok: true };
});

app.put('/sessions/:sid/shoppers/:storeId', async (request) => {
  const { sid, storeId } = SidStoreParams.parse(request.params);
  const { shopper } = z.object({ shopper: z.record(z.string(), z.unknown()) }).parse(request.body);
  if (JSON.stringify(shopper).length > 16_000) throw badRequest('Shopper session is too large');
  await updateSession(sid, (s) => {
    s.shoppers[storeId] = shopper;
  });
  return { ok: true };
});

app.delete('/sessions/:sid/shoppers/:storeId', async (request) => {
  const { sid, storeId } = SidStoreParams.parse(request.params);
  await updateSession(sid, (s) => {
    delete s.shoppers[storeId];
  });
  return { ok: true };
});

app.put('/sessions/:sid/carts/:storeId', async (request) => {
  const { sid, storeId } = SidStoreParams.parse(request.params);
  const { cartId } = z.object({ cartId: z.string().min(1).max(200) }).parse(request.body);
  await updateSession(sid, (s) => {
    s.carts[storeId] = cartId;
  });
  return { ok: true };
});

app.delete('/sessions/:sid/carts/:storeId', async (request) => {
  const { sid, storeId } = SidStoreParams.parse(request.params);
  await updateSession(sid, (s) => {
    delete s.carts[storeId];
  });
  return { ok: true };
});

/* ---- Users ---- */

/** Recent users, for the demo sign-in screen when Google OAuth is not configured. */
app.get('/users/recent', async () => ({ users: await listUsers().catch(() => []) }));

app.get('/users/:email/selection', async (request) => {
  const { email } = EmailParams.parse(request.params);
  return { selection: await getUserSelection(email).catch(() => null) };
});

app.put('/users/:email/selection', async (request) => {
  const { email } = EmailParams.parse(request.params);
  const { selection } = z
    .object({ selection: z.record(z.string(), z.union([z.string(), z.array(z.string())])) })
    .parse(request.body);
  await saveUserSelection(email, selection);
  return { ok: true };
});

app.get('/users/:email/store-count', async (request) => {
  const { email } = EmailParams.parse(request.params);
  return { count: await countUserStores(email).catch(() => 0) };
});

/* ---- Google sign-in ---- */

const googleConfigured = () => Boolean(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET'));

/** The storefront builds the consent URL itself; the client secret never leaves this service. */
app.get('/oauth/google/config', async () => ({ configured: googleConfigured(), clientId: googleConfigured() ? env('GOOGLE_CLIENT_ID') : null }));

/** Exchanges the code from Google's redirect for the user's profile and signs them in to the session. */
app.post('/oauth/google/exchange', async (request) => {
  const { code, redirectUri, sid } = z
    .object({ code: z.string().min(1), redirectUri: z.string().url(), sid: z.string().refine(isSessionId) })
    .parse(request.body);
  if (!googleConfigured()) throw new HttpError(409, 'oauth_failed');

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env('GOOGLE_CLIENT_ID') as string,
      client_secret: env('GOOGLE_CLIENT_SECRET') as string,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) throw new HttpError(502, 'token_failed');
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) throw new HttpError(502, 'userinfo_failed');
  const profile = (await userRes.json()) as { name?: string; email?: string; picture?: string };
  if (!profile.email) throw new HttpError(400, 'no_email');

  const user: UserSession = {
    name: profile.name || profile.email.split('@')[0] || 'Google User',
    email: profile.email.toLowerCase(),
    picture: profile.picture,
    provider: 'google',
  };
  await upsertUser(user).catch((err) => request.log.error(`upsertUser failed: ${(err as Error).message}`));
  await updateSession(sid, (s) => {
    s.user = user;
  });
  return { user, storeCount: await countUserStores(user.email).catch(() => 0) };
});

/* ---- Events: keep each user's store list in step with studio ---- */

async function startConsumers() {
  await bus('identity').subscribe('identity', [TOPICS.stores], async (_topic, event) => {
    if (event.type === 'store.created' && event.ownerEmail) await recordUserStore(event.ownerEmail, event.storeId);
    if (event.type === 'store.deleted') await deleteUserStore(event.storeId);
  });
}

await startService(app, 'identity', async () => {
  await bus().close();
  await kv().close();
});
startConsumers().catch((error) => app.log.error(`identity consumers could not start: ${(error as Error).message}`));
