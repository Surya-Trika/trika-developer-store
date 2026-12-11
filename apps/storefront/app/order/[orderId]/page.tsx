import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatMoney } from '@trika/commerce-sdk';
import { loadStoreRequest } from '../../../lib/store-request';
import { NotConnected, StoreShell } from '../../store-shell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order confirmed' };

const PAYMENT_LABELS: Record<string, string> = { card: 'Card', upi: 'UPI', 'cash-on-delivery': 'Cash on delivery' };

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const { store, site, adapter, adapterError, cartId } = await loadStoreRequest();
  if (!adapter) return <NotConnected store={store} message={adapterError ?? 'Unknown error'} />;
  const order = adapter.getOrder ? await adapter.getOrder(orderId) : null;
  if (!order) notFound();
  const a = order.shippingAddress;
  const context = { storeName: store.name, path: `/order/${orderId}`, searchParams: {} };

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={null} context={context} cartId={cartId}>
      <section className="ts-section ts-order">
        <p className="ts-hero__eyebrow">Order {order.number}</p>
        <h1 className="ts-section__heading">Thank you, your order is placed</h1>
        <p>A confirmation will be sent to {order.email}.</p>
        <div className="ts-order__grid">
          <div>
            <h2>Items</h2>
            <ul className="ts-order__lines">
              {order.lines.map((l) => (
                <li key={l.id}><span>{l.name} × {l.quantity}</span><span>{formatMoney(l.total)}</span></li>
              ))}
            </ul>
            <p className="ts-checkout__total"><span>Subtotal</span><span>{formatMoney(order.subtotal)}</span></p>
            <p className="ts-checkout__total"><span>Shipping</span><span>{order.shipping.amount === 0 ? 'Free' : formatMoney(order.shipping)}</span></p>
            <p className="ts-checkout__total"><span>Total</span><strong>{formatMoney(order.total)}</strong></p>
          </div>
          <div>
            <h2>Shipping to</h2>
            <p>{a.name}<br />{a.line1}{a.line2 ? <>, {a.line2}</> : null}<br />{a.city} {a.postalCode}<br />{a.country}</p>
            <h2>Payment</h2>
            <p>{PAYMENT_LABELS[order.paymentMethod] ?? order.paymentMethod}</p>
            <h2>Status</h2>
            <p className="ts-order__status">{order.status}</p>
          </div>
        </div>
        <Link className="ts-button" href="/">Continue shopping</Link>
      </section>
    </StoreShell>
  );
}
