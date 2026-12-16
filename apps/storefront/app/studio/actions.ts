'use server';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { LayoutSchema, PageTypeSchema, PaymentMethodSchema, SitePurposeSchema } from '@trika/page-schema';
import { getSessionUser } from '../../lib/auth';
import { recordUserStore, saveUserSelection, upsertUser } from '../../lib/db';
import { createStoreFromStudio, stackOptions } from '../../lib/studio/create-store';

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

const SECRET_KEYS = new Set(stackOptions().flatMap((s) => s.settings.filter((x) => x.secret).map((x) => x.key)));

function echoValues(formData: FormData): StudioFormState['values'] {
  const values: StudioFormState['values'] = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith('$') || SECRET_KEYS.has(key.replace(/^cred\./, ''))) continue;
    const all = formData.getAll(key).map(String);
    values[key] = ['pages', 'contentPages', 'payments', 'packages'].includes(key) ? all : (all[0] ?? '');
  }
  return values;
}

/** Studio form: validate, test the platform connection, create and publish the store. */
export async function createStoreAction(_prev: StudioFormState, formData: FormData): Promise<StudioFormState> {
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
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the form', values: echoValues(formData) };
  const d = parsed.data;

  // Only the selected platform's connection fields are used ("cred.VTEX_ACCOUNT", ...).
  const option = stackOptions().find((s) => s.id === d.stack);
  const credentials = Object.fromEntries(
    (option?.settings ?? []).map((s) => [s.key, String(formData.get(`cred.${s.key}`) ?? '')]),
  );
  const missing = (option?.settings ?? []).filter((s) => s.required && !s.fromServer && !credentials[s.key]?.trim());
  if (missing.length) {
    return { error: `Enter the ${option?.label} ${missing.map((m) => m.label).join(', ')}`, values: echoValues(formData) };
  }
  if (option?.checkout === 'built-in' && d.payments.filter((p) => p !== 'platform').length === 0) {
    return { error: 'Choose at least one payment method', values: echoValues(formData) };
  }

  let storeId: string;
  const user = await getSessionUser();
  try {
    const result = await createStoreFromStudio({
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
      ownerEmail: user?.email,
    });
    storeId = result.storeId;
    const dir = path.join(process.cwd(), 'data', 'sites', storeId);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'generation.json'), JSON.stringify({ ...result, createdAt: new Date().toISOString() }, null, 2));

    if (user) {
      await upsertUser(user).catch((err) => console.error('upsertUser failed:', err));
      await Promise.all([
        saveUserSelection(user.email, echoValues(formData)),
        recordUserStore(user.email, storeId),
      ]).catch((err) => console.error('saveUserSelection failed:', err));
    }
  } catch (error) {
    return { error: (error as Error).message.slice(0, 300), values: echoValues(formData) };
  }
  redirect(`/studio/${storeId}`);
}
