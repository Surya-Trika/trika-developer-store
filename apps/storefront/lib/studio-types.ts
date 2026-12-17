import type { Oms } from '@trika/page-schema';

/** Shapes the studio service sends for the wizard (see apps/studio/src/setup.ts). */

export interface StackPackage {
  id: string;
  label: string;
  note: string;
  defaultSelected?: boolean;
}

export interface StackOption {
  id: string;
  label: string;
  settings: { key: string; label: string; secret?: boolean; required: boolean; fromServer: boolean }[];
  packages: StackPackage[];
  /** Built-in checkout (placeOrder) or the platform's own hosted checkout. */
  checkout: 'built-in' | 'hosted' | 'not-yet';
  oms: Oms;
}

export interface StudioResult {
  storeId: string;
  generatedBy: string;
  templateId: string;
  templateReason?: string;
  designReference: string;
  warnings: string[];
}

/** A store being made: the AI writes it in the background, the result page polls this. */
export type GenerationStatus =
  | { status: 'pending'; storeId: string; brandName: string; createdAt: string }
  | { status: 'ready'; storeId: string; brandName: string; createdAt: string; finishedAt: string; result: StudioResult }
  | { status: 'failed'; storeId: string; brandName: string; createdAt: string; finishedAt: string; error: string };
