import { readFile } from 'node:fs/promises';
import path from 'node:path';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStore } from '../../../lib/stores';
import { BackButton } from '../back-button';

export const dynamic = 'force-dynamic';

interface Generation {
  generatedBy: string;
  templateId?: string;
  templateReason?: string;
  designReference?: string;
  warnings: string[];
}

export default async function StudioResult({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const store = await getStore(storeId);
  if (!store) notFound();

  let generation: Generation | null;
  try {
    generation = JSON.parse(await readFile(path.join(process.cwd(), 'data', 'sites', storeId, 'generation.json'), 'utf8'));
  } catch {
    generation = null;
  }
  const storeUrl = `/?store=${store.id}`;

  return (
    <div className="st">
      <header className="st-top">
        <BackButton href="/studio/stores" />
        <Link className="st-logo" href="/studio">Trika Developer Store</Link>
        <span className="st-top__tag">Studio</span>
        <Link className="st-top__link" href="/studio/stores">Your stores</Link>
      </header>
      <section className="st-result">
        <div>
          <h1>{store.name} is live</h1>
          <p>
            Store id <code>{store.id}</code> · {store.stack.adapter} · template <strong>{store.templateId.replace('fashion-', '')}</strong> · {store.pages.length} pages · copy by{' '}
            <strong>{generation?.generatedBy === 'template' ? 'the template (no AI)' : generation?.generatedBy ?? 'unknown'}</strong>
          </p>
          {generation?.templateReason && <p><small>AI template choice: {generation.templateReason}</small></p>}
          {generation?.warnings.length ? (
            <ul className="st-warnings">
              {generation.warnings.map((w) => <li key={w}>{w}</li>)}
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
