'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useClerk } from '@clerk/nextjs';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePlatformAdminAccess } from '@/lib/hooks/use-platform-admin';

interface PlatformAdminShellProps {
  children: React.ReactNode;
}

const navigation = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/analytics', label: 'Analytics' },
  { href: '/admin/restaurants', label: 'Restaurants' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/support', label: 'Support' },
  { href: '/admin/invites', label: 'Client Invites' },
  { href: '/admin/early-access', label: 'Early Access' },
  { href: '/admin/jobs', label: 'Jobs' },
  { href: '/admin/admins', label: 'Admins' },
] as const;

function normalizePathname(pathname: string | null): string {
  if (!pathname) return '/admin';
  const [pathOnly] = pathname.split('?');
  const trimmed = pathOnly.replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : '/';
}

export function PlatformAdminShell({ children }: PlatformAdminShellProps) {
  const pathname = usePathname();
  const clerk = useClerk();
  const { access } = usePlatformAdminAccess();
  const normalizedPath = normalizePathname(pathname);

  const activeHref = useMemo(() => {
    const matches = navigation.filter((item) => {
      if (item.href === '/admin') {
        return normalizedPath === '/admin';
      }
      return normalizedPath === item.href || normalizedPath.startsWith(`${item.href}/`);
    });

    return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
  }, [normalizedPath]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link href="/admin" className="text-lg font-semibold tracking-tight">
              Tasteo Admin
            </Link>
            <nav className="hidden items-center gap-1 md:flex">
              {navigation.map((item) => {
                const isActive = item.href === activeHref;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await clerk.signOut({ redirectUrl: '/sign-in' });
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {access?.user && (
          <p className="mb-4 text-xs text-slate-500">
            Signed in as {access.user.email}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
