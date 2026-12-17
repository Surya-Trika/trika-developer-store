'use client';

import { useRef, useState, type ChangeEvent } from 'react';

export function ImageField({
  name,
  label,
  defaultValue,
  defaultPreview,
}: {
  name: string;
  label: string;
  defaultValue: string;
  defaultPreview: string;
}) {
  const [url, setUrl] = useState(defaultValue);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !data?.url) {
        setError(data?.error ?? 'Upload failed');
      } else {
        setUrl(data.url);
      }
    } catch {
      setError('Upload failed. Check your connection and try again.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const previewSrc = url.trim() || defaultPreview;

  return (
    <div className="st-field st-image-field">
      <span>{label} <small>(optional · uses default if empty)</small></span>
      <div className="st-image-field__preview">
        <img src={previewSrc} alt={`${label} preview`} />
      </div>
      <input
        name={name}
        type="text"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://... or upload an image below"
      />
      <div className="st-image-field__actions">
        <label className="st-secondary st-image-field__upload">
          {uploading ? 'Uploading…' : 'Upload image'}
          <input ref={fileRef} type="file" accept="image/*" onChange={handleFileChange} disabled={uploading} hidden />
        </label>
        {url && (
          <button type="button" className="st-secondary" onClick={() => setUrl('')}>
            Use default
          </button>
        )}
      </div>
      {error && <small className="st-form-error">{error}</small>}
    </div>
  );
}
