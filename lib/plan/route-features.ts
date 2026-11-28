import type { Feature } from '@/convex/lib/planLimits';

/** The plan feature behind each dashboard area; the longest prefix wins. */
const ROUTE_FEATURES: Array<[string, Feature]> = [
  ['/dashboard/facturas', 'invoicing'],
  ['/dashboard/register', 'ordering'],
  ['/dashboard/pos', 'ordering'],
  ['/dashboard/orders', 'ordering'],
  ['/dashboard/tables', 'tables'],
  ['/dashboard/inventory', 'inventory'],
  ['/dashboard/analytics', 'analytics'],
  ['/dashboard/staff', 'staff'],
];

export function routeFeature(pathname: string): Feature {
  if (pathname === '/dashboard') return 'analytics';
  const match = ROUTE_FEATURES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return match?.[1] ?? 'menu';
}
