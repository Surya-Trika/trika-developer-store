import { formatMoney, type Product, type StoreLabels } from '@trika/commerce-sdk';

export function ProductCard({ product, labels }: { product: Product; labels?: StoreLabels }) {
  const image = product.images[0];
  return (
    <a className="ts-card" href={`/p/${product.slug}`}>
      <div className="ts-card__media">
        {image ? <img src={image.url} alt={image.alt} loading="lazy" /> : <div className="ts-card__placeholder" />}
        <span className="ts-card__glare" aria-hidden="true" />
        {!product.inStock && <span className="ts-badge">{labels?.outOfStock ?? 'Sold out'}</span>}
        {product.inStock && product.listPrice && <span className="ts-badge ts-badge--sale">Sale</span>}
        <span className="ts-card__quick" aria-hidden="true">Explore →</span>
      </div>
      <div className="ts-card__body">
        {product.brand && <span className="ts-card__brand">{product.brand}</span>}
        <span className="ts-card__name">{product.name}</span>
        <span className="ts-price">
          {formatMoney(product.price)}
          {product.listPrice && <s className="ts-price__list">{formatMoney(product.listPrice)}</s>}
        </span>
      </div>
    </a>
  );
}
