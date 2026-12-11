import type { Money } from './types';

export function money(amount: number, currency: string): Money {
  return { amount: Math.round(amount * 100) / 100, currency };
}

export function formatMoney(value: Money, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: value.currency }).format(value.amount);
}
