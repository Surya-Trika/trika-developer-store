import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { api, orNull, seg } from '../../../lib/api';
import { getSessionUser } from '../../../lib/auth';
import { getStore } from '../../../lib/stores';
import { canManageStore } from '../../../lib/studio-access';
import type { GenerationStatus } from '../../../lib/studio-types';
import { BackButton } from '../back-button';

export const dynamic = 'force-dynamic';

function Top() {
  return (
    <header className="st-top">
      <BackButton href="/studio/stores" />
      <Link className="st-logo" href="/studio">Trika Developer Store</Link>
      <span className="st-top__tag">Studio</span>
      <Link className="st-top__link" href="/studio/stores">Your stores</Link>
    </header>
  );
}

/**
 * Where the wizard lands. The studio service writes the store in the
 * background (AI copy and colours), so this page shows progress and reloads
 * itself until the store is live, then shows the result.
 */
export default async function StudioResult({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const [store, generation] = await Promise.all([
    getStore(storeId),
    orNull(api.get<GenerationStatus>(`/studio/stores/${seg(storeId)}/generation`)),
  ]);
  // While the store is being generated it has no record yet, so signing in is enough to watch the progress;
  // once it exists, only someone who may manage it sees this page.
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (store && !(await canManageStore(user, storeId))) notFound();

  if (!store) {
    if (generation?.status === 'pending') {
      return (
        <div className="st">
          {/* Reloads every 3 seconds until the worker has published the store (works without JavaScript). */}
          <meta httpEquiv="refresh" content="3" />
          <Top />
          <section className="st-result">
            <div>
              <h1>Building {generation.brandName}…</h1>
              <p>
                AI is choosing the template and writing your copy and colours. This usually takes under a minute, and this page
                updates by itself.
              </p>
            </div>
          </section>
        </div>
      );
    }
    if (generation?.status === 'failed') {
      return (
        <div className="st">
          <Top />
          <section className="st-result">
            <div>
              <h1>{generation.brandName} could not be created</h1>
              <p className="st-warnings">{generation.error}</p>
            </div>
            <div className="st-result__actions">
              <Link className="st-submit" href="/studio">Back to the wizard</Link>
            </div>
          </section>
        </div>
      );
    }
    notFound();
  }

  const result = generation?.status === 'ready' ? generation.result : null;
  const storeUrl = `/?store=${store.id}`;

  return (
    <div className="st">
      <Top />
      <section className="st-result">
        <div>
          <h1>{store.name} is live</h1>
          <p>
            Store id <code>{store.id}</code> · {store.stack.adapter} · template <strong>{store.templateId.replace('fashion-', '')}</strong> · {store.pages.length} pages · copy by{' '}
            <strong>{result?.generatedBy === 'template' ? 'the template (no AI)' : result?.generatedBy ?? 'unknown'}</strong>
          </p>
          {result?.templateReason && <p><small>AI template choice: {result.templateReason}</small></p>}
          {result?.warnings.length ? (
            <ul className="st-warnings">
              {result.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          ) : null}
        </div>
        <div className="st-result__actions">
          <a className="st-submit" href={storeUrl}>Open store</a>
          <a className="st-secondary" href={`/api/stores/${store.id}/download`} download>Download code (.zip)</a>
          <Link className="st-secondary" href={`/studio/${store.id}/edit`}>Edit pages</Link>
          <Link className="st-secondary" href="/studio">Create another</Link>
        </div>
      </section>
      <iframe className="st-preview" src={storeUrl} title={`${store.name} preview`} />
    </div>
  );
}
