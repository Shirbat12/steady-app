'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const icon = (d: string) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const tabs = [
  { href: '/', label: 'Today', icon: icon('M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z') },
  { href: '/plan', label: 'Plan', icon: icon('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4') },
  { href: '/coach', label: 'Coach', icon: icon('M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.3A8.4 8.4 0 1 1 21 11.5z') },
  { href: '/progress', label: 'Progress', icon: icon('M4 20h16M7 16v-5M12 16V6M17 16v-8') },
];

/** Bottom tab bar (design: Today, Plan, Coach, Progress). Hidden while unlocking and logging. */
export function TabBar() {
  const path = usePathname();
  if (path.startsWith('/unlock') || path.endsWith('/log')) return null;
  return (
    <nav
      aria-label="Main"
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, height: 'calc(76px + env(safe-area-inset-bottom))',
        background: '#14171B', borderTop: '1px solid #22262D', display: 'flex', justifyContent: 'space-around', paddingTop: 8,
      }}
    >
      {tabs.map((t) => {
        const active = t.href === '/' ? path === '/' : path.startsWith(t.href) || (t.href === '/plan' && path.startsWith('/session'));
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? 'page' : undefined}
            style={{
              color: active ? 'var(--action)' : 'var(--text-2)', fontSize: 12, fontWeight: active ? 600 : 500, textDecoration: 'none',
              minWidth: 72, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
            }}
          >
            {t.icon}
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
