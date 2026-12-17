'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { LayoutSchema, PageTypeSchema, PaymentMethodSchema, SitePurposeSchema } from '@trika/page-schema';
import { getSessionUser } from '../../lib/auth';
import { api } from '../../lib/api';
import { setupOptions } from '../../lib/stores';
import type { StackOption } from '../../lib/studio-types';
import { saveUserSelection } from '../../lib/users';

const FormSchema = z.object({
  brandName: z.string().trim().min(2, 'Enter a brand name').max(40),
  logo: z.string().trim().max(40).optional(),
  logoUrl: z.string().trim().max(250_000).optional(),
  description: z.string().trim().min(10, 'Describe the brand in a sentence or two').max(1000),
  purpose: SitePurposeSchema,
  stack: z.string().min(1, 'Choose a platform'),
  packages: z.array(z.string()).default([]),
  templateId: z.string().min(1, 'Choose a template'),
  ai: z.enum(['auto', 'gemini', 'claude', 'ollama', 'none']),
  pages: z.array(PageTypeSchema),
  contentPages: z.array(z.enum(['about', 'contact', 'faq'])),
  plpLayout: LayoutSchema,
  columns: z.coerce.number().int().min(2).max(4),
  payments: z.array(PaymentMethodSchema),
});

export interface StudioFormState {
  error: string | null;
  /** What the client typed, so the form keeps it after an error. Secrets are never sent back. */
  values: Record<string, string | string[]>;
}

function echoValues(formData: FormData, stacks: StackOption[]): StudioFormState['values'] {
  const secretKeys = new Set(stacks.flatMap((s) => s.settings.filter((x) => x.secret).map((x) => x.key)));
  const values: StudioFormState['values'] = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith('$') || secretKeys.has(key.replace(/^cred\./, ''))) continue;
    const all = formData.getAll(key).map(String);
    values[key] = ['pages', 'contentPages', 'payments', 'packages'].includes(key) ? all : (all[0] ?? '');
  }
  return values;
}

/**
 * Studio form: validate, then ask the studio service to create the store. It
 * tests the platform connection straight away and queues the AI generation;
 * the result page shows progress until the store is live.
 */
export async function createStoreAction(_prev: StudioFormState, formData: FormData): Promise<StudioFormState> {
  // Every store is created under a signed-in user, who becomes its owner.
  const user = await getSessionUser();
  if (!user) redirect('/login');

  let stacks: StackOption[];
  try {
    stacks = (await setupOptions()).stacks;
  } catch (error) {
    return { error: (error as Error).message.slice(0, 300), values: echoValues(formData, []) };
  }
  const echo = () => echoValues(formData, stacks);
  const parsed = FormSchema.safeParse({
    brandName: formData.get('brandName'),
    logo: formData.get('logo') || undefined,
    logoUrl: formData.get('logoUrl') || undefined,
    description: formData.get('description'),
    purpose: formData.get('purpose'),
    stack: formData.get('stack'),
    packages: formData.getAll('packages'),
    templateId: formData.get('templateId'),
    ai: formData.get('ai') ?? 'auto',
    pages: formData.getAll('pages'),
    contentPages: formData.getAll('contentPages'),
    plpLayout: formData.get('plpLayout') ?? 'sidebar',
    columns: formData.get('columns') ?? 3,
    payments: formData.getAll('payments'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the form', values: echo() };
  const d = parsed.data;

  // Only the selected platform's connection fields are used ("cred.VTEX_ACCOUNT", ...).
  const option = stacks.find((s) => s.id === d.stack);
  const credentials = Object.fromEntries(
    (option?.settings ?? []).map((s) => [s.key, String(formData.get(`cred.${s.key}`) ?? '')]),
  );
  const missing = (option?.settings ?? []).filter((s) => s.required && !s.fromServer && !credentials[s.key]?.trim());
  if (missing.length) {
    return { error: `Enter the ${option?.label} ${missing.map((m) => m.label).join(', ')}`, values: echo() };
  }
  if (option?.checkout === 'built-in' && d.payments.filter((p) => p !== 'platform').length === 0) {
    return { error: 'Choose at least one payment method', values: echo() };
  }

  let storeId: string;
  try {
    ({ storeId } = await api.post<{ storeId: string }>('/studio/stores', {
      brandName: d.brandName,
      logo: d.logo,
      logoUrl: d.logoUrl,
      description: d.description,
      purpose: d.purpose,
      stack: d.stack,
      packages: d.packages,
      credentials,
      pages: d.pages,
      contentPages: d.contentPages,
      layout: { plp: d.plpLayout, columns: d.columns },
      payments: d.payments,
      templateId: d.templateId,
      ai: d.ai,
      ownerEmail: user.email,
    }));
  } catch (error) {
    return { error: (error as Error).message.slice(0, 300), values: echo() };
  }
  // The wizard remembers the choices for next time (identity). A failure here must not lose the new store.
  await saveUserSelection(user.email, echo()).catch((err) => console.error('saveUserSelection failed:', err));
  redirect(`/studio/${storeId}`);
}
