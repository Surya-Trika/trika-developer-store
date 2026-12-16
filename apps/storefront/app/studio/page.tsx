import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { SitePurpose } from '@trika/page-schema';
import { templates } from '@trika/templates';
import { getSessionUser } from '../../lib/auth';
import { getUserSelection } from '../../lib/db';
import { isBuiltInDemoStore, listStores } from '../../lib/stores';
import { stackOptions } from '../../lib/studio/create-store';
import { signOutAction } from '../login/actions';
import { BackButton } from './back-button';
import { StudioForm, type TemplateCard } from './studio-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Studio Wizard | Trika Developer Store' };

const PURPOSES: { id: SitePurpose; label: string; note: string }[] = [
  { id: 'fashion', label: 'Fashion', note: 'Clothing, shoes, accessories' },
  { id: 'electronics', label: 'Electronics', note: 'Gadgets, audio, computers' },
  { id: 'grocery', label: 'Grocery', note: 'Fresh food, pantry, drinks' },
  { id: 'b2b', label: 'B2B', note: 'Wholesale, bulk, trade' },
  { id: 'general', label: 'General', note: 'Multi-category, flagship, lifestyle' },
];

export default async function StudioPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const withTemplates = new Set(templates.flatMap((t) => t.purposes));
  const [savedSelection, allStores] = await Promise.all([
    getUserSelection(user.email).catch(() => null),
    listStores(),
  ]);
  const stores = allStores.filter((s) => !isBuiltInDemoStore(s.id));
  const cards: TemplateCard[] = templates.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    purposes: t.purposes,
    pageCount: t.pages.length,
    theme: t.theme,
  }));

  return (
    <div className="st">
      <header className="st-top">
        <BackButton href="/" />
        <Link className="st-logo" href="/">Trika Developer Store</Link>
        <span className="st-top__tag">Wizard</span>
        <div className="st-top__right">
          <Link className="st-top__link" href="/studio/stores">Your stores ({stores.length})</Link>
          <span className="st-user" title={user.email}>{user.name}</span>
          <form action={signOutAction}>
            <button type="submit" className="st-signout">Sign out</button>
          </form>
        </div>
      </header>

      <section className="st-hero">
        <h1>Launch a store in minutes</h1>
        <p>Complete each step in the wizard below. Once you finish, AI writes your copy and colours and your store goes live straight away.</p>
      </section>

      <StudioForm
        purposes={PURPOSES.map((p) => ({ ...p, enabled: withTemplates.has(p.id) }))}
        stacks={stackOptions()}
        templates={cards}
        gemini={{ ready: Boolean(process.env['GEMINI_API_KEY']), model: process.env['GEMINI_MODEL'] ?? 'gemini-3.8-flash' }}
        claude={{ ready: Boolean(process.env['ANTHROPIC_API_KEY']), model: process.env['ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-20250514' }}
        ollamaModel={process.env['OLLAMA_MODEL'] ?? 'llama3.2'}
        initialValues={savedSelection ?? undefined}
      />
    </div>
  );
}
