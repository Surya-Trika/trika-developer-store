import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatMoney } from '@trika/commerce-sdk';
import { adapterFor, getStore } from '../../../../lib/stores';
import { requireStoreAccess } from '../../../../lib/studio-access';
import { BackButton } from '../../back-button';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Orders | Studio' };

/** Orders in the built-in OMS. Stores on VTEX or Kibo see their orders in the platform's own admin. */
export default async function OrdersPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  await requireStoreAccess(storeId);
  const store = await getStore(storeId);
  if (!store) notFound();
  const adapter = await adapterFor(store).catch(() => null);
  const orders = adapter?.listOrders ? await adapter.listOrders() : null;

  return (
    <div className="st">
      <header className="st-top">
        <BackButton href="/studio/stores" />
        <Link className="st-logo" href="/studio">Trika Developer Store</Link>
        <span className="st-top__tag">Orders</span>
        <strong className="st-builder__store">{store.name}</strong>
      </header>
      <section className="st-stores">
        <h2>Orders</h2>
        {orders === null ? (
          <p>Orders for this store are managed in the {store.stack.adapter.toUpperCase()} admin (platform OMS).</p>
        ) : orders.length === 0 ? (
          <p>No orders yet. Orders placed since the server last started appear here.</p>
        ) : (
          <table>
            <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Payment</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.number}</strong></td>
                  <td>{new Date(o.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td>{o.shippingAddress.name}<br /><small>{o.email}</small></td>
                  <td>{o.lines.reduce((n, l) => n + l.quantity, 0)}</td>
                  <td>{o.paymentMethod}</td>
                  <td>{formatMoney(o.total)}</td>
                  <td>{o.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
