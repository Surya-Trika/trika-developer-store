import { cmsStatus } from '../../../../lib/cms';
import type { StoreAccount } from '../../../../lib/stores';
import { connectStoreAction, resetPlatformAccountAction } from '../actions';
import { addCmsSectionsAction } from './actions';

/**
 * Kibo account management for the page builder, like the VTEX tab: connect the
 * store's own Kibo Commerce app, see which account is live, or go back to the
 * server's account. The shared secret is never sent back to the browser.
 */
export async function KiboAccountPanel({ storeId, account }: { storeId: string; account: StoreAccount | null }) {
  const cms = await cmsStatus(storeId);
  // Saved values come from the studio service with secrets masked.
  const secrets = account?.values ?? {};
  const envHost = account?.env.KIBO_API_HOST ?? undefined;
  const ownHost = secrets['KIBO_API_HOST'];
  const status = ownHost
    ? `Custom store account: ${ownHost}`
    : envHost
      ? `Server environment: ${envHost}`
      : 'Not connected';
  const hasSavedSecret = Boolean(secrets['KIBO_SHARED_SECRET']);

  return (
    <div className="st-panel">
      <div className="st-pattern-head">
        <h2>Kibo account management</h2>
        <span className="st-status">{status}</span>
      </div>
      <p className="st-muted">
        Connect your own Kibo Commerce application (Dev Center → Applications). The store uses the server&apos;s Kibo account
        when no account of its own is saved.
      </p>
      <form action={connectStoreAction} className="st-pattern-editor">
        <input type="hidden" name="storeId" value={storeId} />
        <input type="hidden" name="adapterId" value="kibo" />
        <input type="hidden" name="returnTo" value={`/studio/${storeId}/edit?page=kibo`} />
        <div className="st-theme-grid">
          <label className="st-field">
            API host
            <input name="cred.KIBO_API_HOST" type="text" required defaultValue={secrets['KIBO_API_HOST'] ?? ''} placeholder="t12345-s67890.sandbox.mozu.com" />
          </label>
          <label className="st-field">
            Auth host
            <input name="cred.KIBO_AUTH_HOST" type="text" required defaultValue={secrets['KIBO_AUTH_HOST'] ?? ''} placeholder="home.mozu.com" />
          </label>
          <label className="st-field">
            Client ID
            <input name="cred.KIBO_CLIENT_ID" type="text" required defaultValue={secrets['KIBO_CLIENT_ID'] ?? ''} placeholder="Tenant.App.1.0.0.Release" />
          </label>
          <label className="st-field">
            Shared secret
            <input
              name="cred.KIBO_SHARED_SECRET"
              type="password"
              autoComplete="off"
              required={!hasSavedSecret}
              placeholder={hasSavedSecret ? 'Saved (leave blank to keep)' : '••••••••'}
            />
          </label>
          <label className="st-field">
            Currency code
            <input name="cred.KIBO_CURRENCY" type="text" defaultValue={secrets['KIBO_CURRENCY'] ?? 'USD'} placeholder="USD" />
          </label>
        </div>
        <div className="st-inline">
          <button className="st-submit" type="submit">Test &amp; connect Kibo</button>
        </div>
      </form>
      {ownHost && (
        <form action={resetPlatformAccountAction}>
          <input type="hidden" name="storeId" value={storeId} />
          <input type="hidden" name="adapterId" value="kibo" />
          <button className="st-secondary" type="submit">
            {envHost ? "Reset to the server's Kibo account" : 'Disconnect this Kibo account'}
          </button>
        </form>
      )}
      <div className="st-pattern-head" style={{ marginTop: 24 }}>
        <h2>Kibo CMS content</h2>
        <span className="st-status">{cms.ok ? 'Connected' : 'Not connected'}</span>
      </div>
      <ul className="st-muted">
        {cms.lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="st-muted">
        Add or move the <strong>CMS promo bar</strong>, <strong>Mega menu</strong>, <strong>CMS footer</strong>, <strong>CMS category banners</strong>
        and <strong>Store locator</strong> sections from Header, Footer and any page. Stock and item-number labels apply automatically. Changes published in the CMS show on the store within a minute.
      </p>
      {cms.ok && (
        <form action={addCmsSectionsAction} className="st-inline">
          <input type="hidden" name="storeId" value={storeId} />
          <input type="hidden" name="page" value="kibo" />
          <button className="st-secondary" type="submit">Add Kibo CMS sections to the draft</button>
          <small className="st-muted">Promo bar, mega menu, CMS footer, category banners and a /dealer-locator page. Sections already there are kept.</small>
        </form>
      )}
    </div>
  );
}
