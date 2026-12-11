'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { adapterFor } from '../../lib/stores';
import { cartCookie, currentStore } from '../../lib/request';

const CheckoutSchema = z.object({
  email: z.email('Enter a valid email'),
  name: z.string().trim().min(2, 'Enter the full name'),
  line1: z.string().trim().min(3, 'Enter the address'),
  line2: z.string().trim().optional(),
  city: z.string().trim().min(2, 'Enter the city'),
  postalCode: z.string().trim().min(3, 'Enter the postal code'),
  country: z.string().trim().min(2, 'Enter the country'),
  phone: z.string().trim().optional(),
  paymentMethod: z.string().min(1, 'Choose a payment method'),
});

/** Places the order through the store's adapter, then shows the confirmation. */
export async function placeOrderAction(formData: FormData): Promise<void> {
  const store = await currentStore();
  if (!store) redirect('/studio');

  const parsed = CheckoutSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/checkout?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Check the form')}`);
  const d = parsed.data;
  if (!store.checkout.payments.includes(d.paymentMethod as never)) redirect('/checkout?error=Choose%20a%20payment%20method');

  const jar = await cookies();
  const cartId = jar.get(cartCookie(store.id))?.value;
  const adapter = await adapterFor(store);
  if (!cartId || !adapter.placeOrder) redirect('/cart');

  let orderId: string;
  try {
    const order = await adapter.placeOrder(cartId, {
      email: d.email,
      paymentMethod: d.paymentMethod,
      shippingAddress: { name: d.name, line1: d.line1, line2: d.line2 || undefined, city: d.city, postalCode: d.postalCode, country: d.country, phone: d.phone || undefined },
    });
    orderId = order.id;
  } catch (error) {
    redirect(`/checkout?error=${encodeURIComponent((error as Error).message.slice(0, 160))}`);
  }
  jar.delete(cartCookie(store.id));
  redirect(`/order/${orderId}`);
}
