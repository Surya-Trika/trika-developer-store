import Link from 'next/link';

export function BackButton({ href, label = 'Back' }: { href: string; label?: string }) {
  return (
    <Link href={href} className="st-back-btn">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5" />
        <path d="m12 19-7-7 7-7" />
      </svg>
      <span>{label}</span>
    </Link>
  );
}
