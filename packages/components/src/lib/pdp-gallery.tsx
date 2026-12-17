'use client';

import { useState } from 'react';

interface ImageItem {
  url: string;
  alt: string;
}

export function PdpGallery({ images, name }: { images: ImageItem[]; name: string }) {
  const [index, setIndex] = useState(0);

  if (images.length === 0) {
    return (
      <div className="ts-pdp__media">
        <div className="ts-pdp__placeholder" aria-label={name}>
          No image available
        </div>
      </div>
    );
  }

  if (images.length === 1) {
    const img = images[0]!;
    return (
      <div className="ts-pdp__media">
        <div className="ts-pdp__stage">
          <img src={img.url} alt={img.alt || name} />
        </div>
      </div>
    );
  }

  const current = images[index] ?? images[0]!;
  const prev = () => setIndex((i) => (i - 1 + images.length) % images.length);
  const next = () => setIndex((i) => (i + 1) % images.length);

  return (
    <div className="ts-pdp__media">
      <div className="ts-pdp__stage">
        <img key={current.url} src={current.url} alt={current.alt || name} className="ts-pdp__slide-img" />
        <button type="button" className="ts-pdp__nav ts-pdp__nav--prev" onClick={prev} aria-label="Previous image">
          ‹
        </button>
        <button type="button" className="ts-pdp__nav ts-pdp__nav--next" onClick={next} aria-label="Next image">
          ›
        </button>
        <span className="ts-pdp__count">
          {index + 1} / {images.length}
        </span>
      </div>
      <div className="ts-pdp__thumbs" role="tablist" aria-label="Product gallery thumbnails">
        {images.map((img, i) => (
          <button
            key={`${img.url}-${i}`}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={`ts-pdp__thumb ${i === index ? 'is-active' : ''}`}
            onClick={() => setIndex(i)}
            aria-label={`View image ${i + 1}`}
          >
            <img src={img.url} alt={img.alt || `${name} ${i + 1}`} />
          </button>
        ))}
      </div>
    </div>
  );
}
