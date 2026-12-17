'use client';

import { useActionState, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { addAiSectionAction, generateAiSectionAction, type AiChatState } from './actions';

const QUICK_PROMPTS = [
  'Summer sale hero banner',
  '4-card feature strip',
  'Customer reviews',
  'FAQ accordion',
  'Newsletter signup',
];

function SendButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="st-submit" disabled={pending}>
      {pending ? 'Thinking…' : 'Generate'}
    </button>
  );
}

function AddButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="st-secondary" disabled={pending}>
      {pending ? 'Adding…' : 'Add to page →'}
    </button>
  );
}

export function AiSectionBot({ storeId, pageKey }: { storeId: string; pageKey: string }) {
  const initialState: AiChatState = { messages: [], error: null };
  const [state, formAction] = useActionState(generateAiSectionAction, initialState);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="st-panel st-ai-bot">
      <div className="st-ai-bot__head">
        <h2>AI Section Assistant</h2>
        <span className="st-badge">AI</span>
      </div>
      <p className="st-muted">Describe a new section to generate its layout &amp; copy, then add it to this page.</p>

      <div className="st-ai-bot__chips">
        {QUICK_PROMPTS.map((chip) => (
          <button
            key={chip}
            type="button"
            className="st-ai-bot__chip"
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.value = chip;
                inputRef.current.focus();
              }
            }}
          >
            {chip}
          </button>
        ))}
      </div>

      {state.messages.length > 0 && (
        <div className="st-ai-bot__thread" aria-live="polite">
          {state.messages.map((m, idx) => (
            <div key={idx} className={`st-ai-bot__msg st-ai-bot__msg--${m.role}`}>
              <p>{m.text}</p>
              {m.proposal && (
                <div className="st-ai-bot__card">
                  <div className="st-ai-bot__card-meta">
                    <strong>
                      {'heading' in m.proposal.props && typeof m.proposal.props['heading'] === 'string'
                        ? m.proposal.props['heading']
                        : m.proposal.label}
                    </strong>
                    <code>{m.proposal.label}</code>
                  </div>
                  {'subheading' in m.proposal.props && typeof m.proposal.props['subheading'] === 'string' && (
                    <small>{m.proposal.props['subheading']}</small>
                  )}
                  <form action={addAiSectionAction}>
                    <input type="hidden" name="storeId" value={storeId} />
                    <input type="hidden" name="page" value={pageKey} />
                    <input type="hidden" name="component" value={m.proposal.component} />
                    <input type="hidden" name="propsJson" value={JSON.stringify(m.proposal.props)} />
                    <AddButton />
                  </form>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {state.error && <p className="st-form-error" role="alert">{state.error}</p>}

      <form
        action={formAction}
        className="st-ai-bot__form"
        onSubmit={() => {
          setTimeout(() => {
            if (inputRef.current) inputRef.current.value = '';
          }, 0);
        }}
      >
        <input type="hidden" name="storeId" value={storeId} />
        <input type="hidden" name="page" value={pageKey} />
        <input
          ref={inputRef}
          name="prompt"
          type="text"
          required
          placeholder="e.g. Add a winter promo hero banner..."
          aria-label="Describe section to generate"
        />
        <SendButton />
      </form>
    </div>
  );
}
