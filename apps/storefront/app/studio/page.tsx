import type { Metadata } from 'next';
import Link from 'next/link';
import type { SitePurpose } from '@trika/page-schema';
import { templates } from '@trika/templates';
import { listStores } from '../../lib/stores';
import { stackOptions } from '../../lib/studio/create-store';
import { StudioForm, type TemplateCard } from './studio-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Studio | Trika Developer Store' };

const PURPOSES: { id: SitePurpose; label: string; note: string }[] = [
  { id: 'fashion', label: 'Fashion', note: 'Clothing, shoes, accessories' },
  { id: 'electronics', label: 'Electronics', note: 'Coming soon' },
  { id: 'grocery', label: 'Grocery', note: 'Coming soon' },
  { id: 'b2b', label: 'B2B', note: 'Coming soon' },
];

export default async function StudioPage() {
  const withTemplates = new Set(templates.flatMap((t) => t.purposes));
  const stores = await listStores();
  const cards: TemplateCard[] = templates.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    pageCount: t.pages.length,
    theme: t.theme,
  }));

  return (
    <div className="st">
      <header className="st-top">
        <span className="st-logo">Trika Developer Store</span>
        <span className="st-top__tag">Studio</span>
        <a className="st-top__link" href="#stores">Your stores ({stores.length})</a>
      </header>

      <section className="st-hero">
        <h1>Launch a store in minutes</h1>
        <p>Pick your platform, pages, layout and checkout, describe your brand, and AI writes the copy and colours. Your store goes live straight away, and you can keep editing it after.</p>
      </section>

      <StudioForm
        purposes={PURPOSES.map((p) => ({ ...p, enabled: withTemplates.has(p.id) }))}
        stacks={stackOptions()}
        templates={cards}
        gemini={{ ready: Boolean(process.env['GEMINI_API_KEY']), model: process.env['GEMINI_MODEL'] ?? 'gemini-3.8-flash' }}
        ollamaModel={process.env['OLLAMA_MODEL'] ?? 'llama3.2'}
      />

      <section id="stores" className="st-stores">
        <h2>Your stores</h2>
        <table>
          <thead>
            <tr><th>Store</th><th>Platform</th><th>Template</th><th>Pages</th><th /></tr>
          </thead>
          <tbody>
            {stores.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong><br /><code>{s.id}</code></td>
                <td>{s.stack.adapter}</td>
                <td>{s.templateId.replace('fashion-', '')}</td>
                <td>{s.pages.length + s.contentPages.length - (s.pages.includes('content') ? 1 : 0)}</td>
                <td className="st-stores__actions">
                  <Link href={`/?store=${s.id}`} prefetch={false}>Open</Link>
                  <Link href={`/studio/${s.id}/edit`}>Edit pages</Link>
                  {s.checkout.oms === 'built-in' && <Link href={`/studio/${s.id}/orders`}>Orders</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
