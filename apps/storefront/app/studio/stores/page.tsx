import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '../../../lib/auth';
import { isBuiltInDemoStore, listStores } from '../../../lib/stores';
import { filterManageable } from '../../../lib/studio-access';
import { signOutAction } from '../../login/actions';
import { BackButton } from '../back-button';
import { DeleteStoreButton } from './delete-store-button';
import { RenameStoreForm } from './rename-store-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your Stores | Trika Developer Store' };

export default async function StudioStoresPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  // Only the stores this user may manage (their own; every store for admins).
  const stores = await filterManageable(user, (await listStores()).filter((s) => !isBuiltInDemoStore(s.id)));

  return (
    <div className="st">
      <header className="st-top">
        <BackButton href="/" />
        <Link className="st-logo" href="/">Trika Developer Store</Link>
        <span className="st-top__tag">Stores</span>
        <div className="st-top__right">
          <Link className="st-top__link" href="/studio">+ New store wizard</Link>
          <span className="st-user" title={user.email}>{user.name}</span>
          <form action={signOutAction}>
            <button type="submit" className="st-signout">Sign out</button>
          </form>
        </div>
      </header>

      <section className="st-stores">
        <div className="st-stores__head">
          <div>
            <h1>Your stores</h1>
            <p className="st-stores__sub">Open a live storefront, edit its pages in the Page Builder, or view orders.</p>
          </div>
          <Link href="/studio" className="st-submit">+ Create new store</Link>
        </div>

        {stores.length === 0 ? (
          <div className="st-step" style={{ alignItems: 'flex-start' }}>
            <p className="st-stores__sub">You haven&apos;t created any stores yet.</p>
            <Link href="/studio" className="st-submit">Launch Store Wizard →</Link>
          </div>
        ) : (
          <table>
            <thead>
              <tr><th>Store</th><th>Purpose</th><th>Platform</th><th>Template</th><th>Pages</th><th /></tr>
            </thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s.id}>
                  <td><RenameStoreForm storeId={s.id} storeName={s.name} /><code>{s.id}</code></td>
                  <td>{s.purpose}</td>
                  <td>{s.stack.adapter}</td>
                  <td>{s.templateId.replace('fashion-', '')}</td>
                  <td>{s.pages.length + s.contentPages.length - (s.pages.includes('content') ? 1 : 0)}</td>
                  <td className="st-stores__actions">
                    <Link href={`/?store=${s.id}`} prefetch={false}>Open</Link>
                    <Link href={`/studio/${s.id}/edit`}>Edit pages</Link>
                    {s.stack.adapter === 'vtex' && <Link href={`/studio/${s.id}/edit?page=vtex`}>VTEX account</Link>}
                    {s.stack.adapter === 'kibo' && <Link href={`/studio/${s.id}/edit?page=kibo`}>Kibo account</Link>}
                    <a href={`/api/stores/${s.id}/download`} download>Download code</a>
                    {s.checkout.oms === 'built-in' && <Link href={`/studio/${s.id}/orders`}>Orders</Link>}
                    <DeleteStoreButton storeId={s.id} storeName={s.name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
