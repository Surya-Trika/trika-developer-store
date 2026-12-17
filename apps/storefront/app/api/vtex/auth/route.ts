import { NextResponse, type NextRequest } from 'next/server';

function vtexBase(account: string, environment: string) {
  const safeAcc = account.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'trika';
  const safeEnv = environment.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'vtexcommercestable';
  return { account: safeAcc, base: `https://${safeAcc}.${safeEnv}.com.br` };
}

function cookieStringFrom(res: Response): string {
  const list = res.headers.getSetCookie?.() ?? [];
  return list.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

function extractAuthCookie(res: Response, body: { authCookie?: { Value?: string } }, account: string): string | undefined {
  if (body.authCookie?.Value) return body.authCookie.Value;
  const setCookies = res.headers.getSetCookie?.() ?? [];
  const prefix = `VtexIdclientAutCookie_${account}=`;
  for (const c of setCookies) {
    if (c.startsWith(prefix)) return c.slice(prefix.length).split(';')[0];
  }
  return undefined;
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    action?: 'sendCode' | 'verifyCode' | 'password';
    account?: string;
    environment?: string;
    email?: string;
    code?: string;
    password?: string;
    authToken?: string;
    sessionCookies?: string;
  };

  const { account, base } = vtexBase(body.account ?? 'trika', body.environment ?? 'vtexcommercestable');
  const email = body.email?.trim() ?? '';
  if (!email.includes('@')) {
    return NextResponse.json({ error: 'Enter a valid VTEX account email.' }, { status: 400 });
  }

  try {
    if (body.action === 'sendCode') {
      const startRes = await fetch(
        `${base}/api/vtexid/pub/authentication/start?scope=${encodeURIComponent(account)}`,
        { headers: { Accept: 'application/json' }, cache: 'no-store' },
      );
      if (!startRes.ok) {
        return NextResponse.json({ error: `Could not reach VTEX account "${account}" (${startRes.status}).` }, { status: 400 });
      }
      const startData = (await startRes.json()) as { authenticationToken?: string };
      const authToken = startData.authenticationToken;
      if (!authToken) {
        return NextResponse.json({ error: 'VTEX did not return an authentication token.' }, { status: 400 });
      }
      const rawCookies = cookieStringFrom(startRes);
      const cookies = rawCookies.includes('_vss=')
        ? rawCookies
        : [rawCookies, `_vss=${authToken}`].filter(Boolean).join('; ');
      const sendRes = await fetch(
        `${base}/api/vtexid/pub/authentication/accesskey/send?email=${encodeURIComponent(email)}&authenticationToken=${encodeURIComponent(authToken)}`,
        {
          method: 'POST',
          headers: { Accept: 'application/json', Cookie: cookies },
          cache: 'no-store',
        },
      );
      if (!sendRes.ok) {
        return NextResponse.json({ error: `VTEX could not send verification code (${sendRes.status}).` }, { status: 400 });
      }
      return NextResponse.json({ ok: true, authToken, sessionCookies: cookies, account });
    }

    if (body.action === 'verifyCode') {
      const code = body.code?.trim() ?? '';
      if (!code) return NextResponse.json({ error: 'Enter the 6-digit code sent to your email.' }, { status: 400 });
      const cookies = body.sessionCookies || (body.authToken ? `_vss=${body.authToken}` : '');
      const form = new URLSearchParams({ login: email, accessKey: code });
      if (body.authToken) form.set('authenticationToken', body.authToken);

      const valRes = await fetch(`${base}/api/vtexid/pub/authentication/accesskey/validate`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          ...(cookies ? { Cookie: cookies } : {}),
        },
        body: form.toString(),
        cache: 'no-store',
      });
      const valData = (await valRes.json().catch(() => ({}))) as {
        authStatus?: string;
        authCookie?: { Value?: string };
      };
      if (!valRes.ok || valData.authStatus !== 'Success') {
        return NextResponse.json({ error: 'Invalid or expired VTEX verification code.' }, { status: 401 });
      }
      const token = extractAuthCookie(valRes, valData, account);
      if (!token) {
        return NextResponse.json({ error: 'VTEX verified login, but no auth cookie was issued.' }, { status: 400 });
      }
      return NextResponse.json({ ok: true, authCookie: token, email, account });
    }

    if (body.action === 'password') {
      const password = body.password ?? '';
      if (!password) return NextResponse.json({ error: 'Enter your VTEX password.' }, { status: 400 });
      const startRes = await fetch(
        `${base}/api/vtexid/pub/authentication/start?scope=${encodeURIComponent(account)}`,
        { headers: { Accept: 'application/json' }, cache: 'no-store' },
      );
      if (!startRes.ok) {
        return NextResponse.json({ error: `Could not reach VTEX account "${account}" (${startRes.status}).` }, { status: 400 });
      }
      const startData = (await startRes.json()) as { authenticationToken?: string };
      const authToken = startData.authenticationToken;
      if (!authToken) {
        return NextResponse.json({ error: 'VTEX did not return an authentication token.' }, { status: 400 });
      }
      const cookies = cookieStringFrom(startRes);
      const form = new URLSearchParams({ login: email, password, authenticationToken: authToken });
      const valRes = await fetch(`${base}/api/vtexid/pub/authentication/classic/validate`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          ...(cookies ? { Cookie: cookies } : {}),
        },
        body: form.toString(),
        cache: 'no-store',
      });
      const valData = (await valRes.json().catch(() => ({}))) as {
        authStatus?: string;
        authCookie?: { Value?: string };
      };
      if (!valRes.ok || valData.authStatus !== 'Success') {
        return NextResponse.json({ error: 'Invalid VTEX email or password.' }, { status: 401 });
      }
      const token = extractAuthCookie(valRes, valData, account);
      if (!token) {
        return NextResponse.json({ error: 'VTEX verified login, but no auth cookie was issued.' }, { status: 400 });
      }
      return NextResponse.json({ ok: true, authCookie: token, email, account });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message || 'VTEX login failed' }, { status: 500 });
  }
}
