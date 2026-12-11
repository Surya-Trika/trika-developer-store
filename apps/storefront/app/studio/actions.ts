'use server';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { PageTypeSchema, SitePurposeSchema } from '@trika/page-schema';
import { createStoreFromStudio } from '../../lib/studio/create-store';

const FormSchema = z.object({
  brandName: z.string().trim().min(2, 'Enter a brand name').max(40),
  description: z.string().trim().min(10, 'Describe the brand in a sentence or two').max(1000),
  purpose: SitePurposeSchema,
  stack: z.string().min(1, 'Choose a platform'),
  templateId: z.string().min(1, 'Choose a template'),
  ai: z.enum(['auto', 'gemini', 'ollama', 'none']),
  pages: z.array(PageTypeSchema),
});

/** Handles the Studio form: validate, create the store, publish it, then show the result. */
export async function createStoreAction(formData: FormData): Promise<void> {
  const parsed = FormSchema.safeParse({
    brandName: formData.get('brandName'),
    description: formData.get('description'),
    purpose: formData.get('purpose'),
    stack: formData.get('stack'),
    templateId: formData.get('templateId'),
    ai: formData.get('ai') ?? 'auto',
    pages: formData.getAll('pages'),
  });
  if (!parsed.success) {
    redirect(`/studio?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Check the form')}`);
  }

  let storeId: string;
  try {
    const result = await createStoreFromStudio(parsed.data);
    storeId = result.storeId;
    // Keep how the store was generated, for the result page.
    const dir = path.join(process.cwd(), 'data', 'sites', storeId);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'generation.json'), JSON.stringify({ ...result, createdAt: new Date().toISOString() }, null, 2));
  } catch (error) {
    redirect(`/studio?error=${encodeURIComponent((error as Error).message.slice(0, 200))}`);
  }
  redirect(`/studio/${storeId}`);
}
