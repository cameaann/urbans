'use client';
// PROTOTYPE (branch prototype/place-card-style) — the floating bar that switches Place card variants.
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

type Variant = { key: string; name: string };

export function PrototypeSwitcher({ variants, current, photo }: { variants: readonly Variant[]; current: string; photo: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const index = Math.max(0, variants.findIndex((v) => v.key === current));

  function go(next: { variant?: string; photo?: boolean }) {
    const q = new URLSearchParams(params.toString());
    if (next.variant) q.set('variant', next.variant);
    if (next.photo !== undefined) q.set('photo', next.photo ? '1' : '0');
    router.replace(`${pathname}?${q}`, { scroll: false });
  }
  const step = (by: number) => go({ variant: variants[(index + by + variants.length) % variants.length].key });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (process.env.NODE_ENV === 'production') return null;
  const v = variants[index];
  return (
    <div className="proto-switcher" role="toolbar" aria-label="Prototype variants">
      <button type="button" onClick={() => step(-1)} aria-label="Previous variant">
        ←
      </button>
      <span className="proto-label">
        {v.key} ({v.name})
      </span>
      <button type="button" onClick={() => step(1)} aria-label="Next variant">
        →
      </button>
      <button type="button" className="proto-photo" onClick={() => go({ photo: !photo })}>
        image: {photo ? 'on' : 'off'}
      </button>
    </div>
  );
}
