'use client';

import { useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { createAiPageAction } from './actions';

const PAGE_IDEAS = [
  'Sustainability & eco-friendly packaging',
  'Size & fit guide',
  'Wholesale & bulk orders',
  'Shipping & returns policy',
];

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <>
      <button className="st-submit" type="submit" disabled={pending}>
        {pending ? 'Generating page with AI…' : 'Create page with AI →'}
      </button>
      {pending && (
        <p className="st-muted" role="status" aria-live="polite">
          Designing page layout, sections, and copy in the background…
        </p>
      )}
    </>
  );
}

export function AiPageForm({ storeId }: { storeId: string }) {
  const textRef = useRef<HTMLTextAreaElement>(null);

  return (
    <form action={createAiPageAction} className="st-panel">
      <input type="hidden" name="storeId" value={storeId} />
      <div className="st-ai-bot__head">
        <h2>Create new page with AI</h2>
        <span className="st-badge">AI</span>
      </div>
      <p className="st-muted">
        Describe the page you want to create (e.g. Sustainability, Size Guide, Wholesale Inquiries). AI will generate its layout, sections, and copy.
      </p>
      <div className="st-ai-bot__chips">
        {PAGE_IDEAS.map((idea) => (
          <button
            key={idea}
            type="button"
            className="st-ai-bot__chip"
            onClick={() => {
              if (textRef.current) {
                textRef.current.value = idea;
                textRef.current.focus();
              }
            }}
          >
            {idea}
          </button>
        ))}
      </div>
      <label className="st-field">
        Page topic or prompt
        <textarea
          ref={textRef}
          name="prompt"
          rows={3}
          required
          placeholder="e.g. Sustainability & eco-friendly packaging commitments with key metrics and highlights"
        />
      </label>
      <SubmitButton />
    </form>
  );
}
