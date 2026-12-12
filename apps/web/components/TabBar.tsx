'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const tabs = [
  { href: '/', label: 'Today' },
  { href: '/nutrition', label: 'Nutrition' },
  { href: '/coach', label: 'Coach' },
  { href: '/progress', label: 'Progress' },
];

/** Bottom tab bar. TODO(claude-code): add the stroke icons from the design canvas. */
export function TabBar() {
  const path = usePathname();
  if (path.startsWith('/onboarding') || path.startsWith('/session') || path.startsWith('/console')) return null;
  return (
    <nav
      aria-label="Main"
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, height: 'calc(84px + env(safe-area-inset-bottom))',
        background: '#14171B', borderTop: '1px solid #22262D', display: 'flex', justifyContent: 'space-around', paddingTop: 10,
      }}
    >
      {tabs.map((t) => {
        const active = t.href === '/' ? path === '/' : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? 'page' : undefined}
            style={{ color: active ? 'var(--action)' : 'var(--text-2)', fontSize: 12, fontWeight: active ? 600 : 500, textDecoration: 'none', minWidth: 72, textAlign: 'center' }}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
