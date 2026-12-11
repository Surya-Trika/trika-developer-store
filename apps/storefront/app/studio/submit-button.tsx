'use client';

import { useFormStatus } from 'react-dom';

/** Shows progress while the AI writes the store; generation can take up to a minute. */
export function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="st-submit" disabled={pending}>
      {pending ? 'Generating your store…' : 'Generate my store'}
    </button>
  );
}
