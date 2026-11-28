'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AdminRestaurantStatusFilter,
  AdminSubscriptionStatusFilter,
  buildCsv,
  downloadCsv,
  usePlatformAdminExports,
  usePlatformRestaurants,
} from '@/lib/hooks/use-platform-admin';

export default function AdminRestaurantsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AdminRestaurantStatusFilter>('all');
  const [subscriptionStatus, setSubscriptionStatus] = useState<AdminSubscriptionStatusFilter>('all');

  const { items, totalCount, isLoading } = usePlatformRestaurants({
    search,
    status,
    subscriptionStatus,
    limit: 50,
  });

  const { exportRestaurants } = usePlatformAdminExports();

  const rows = useMemo(() => items, [items]);

  const handleExport = async () => {
    const dataset = await exportRestaurants({
      search,
      status,
      subscriptionStatus,
    });
    const csv = buildCsv(dataset as Record<string, string>[]);
    downloadCsv(csv, `restaurants-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Restaurants</h1>
          <p className="text-sm text-slate-600">Manage lifecycle, ownership, and billing for all restaurants.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void handleExport()}>
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, slug, owner, or email"
        />
        <select
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          value={status}
          onChange={(event) => setStatus(event.target.value as AdminRestaurantStatusFilter)}
        >
          <option value="all">All status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="archived">Archived</option>
        </select>
        <select
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          value={subscriptionStatus}
          onChange={(event) => setSubscriptionStatus(event.target.value as AdminSubscriptionStatusFilter)}
        >
          <option value="all">All subscriptions</option>
          <option value="none">None</option>
          <option value="active">Active</option>
          <option value="trialing">Trialing</option>
          <option value="past_due">Past due</option>
          <option value="canceled">Canceled</option>
          <option value="unpaid">Unpaid</option>
        </select>
      </div>

      <p className="text-sm text-slate-500">{totalCount} results</p>

      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Subscription</TableHead>
              <TableHead>Staff</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-slate-500">
                  Loading restaurants...
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-slate-500">
                  No restaurants found for current filters.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((restaurant: any) => (
                <TableRow key={restaurant._id}>
                  <TableCell>
                    <div className="font-medium">{restaurant.name}</div>
                    <div className="text-xs text-slate-500">/{restaurant.slug}</div>
                  </TableCell>
                  <TableCell>
                    {restaurant.owner
                      ? `${restaurant.owner.first_name ?? ''} ${restaurant.owner.last_name ?? ''}`.trim() ||
                        restaurant.owner.email
                      : '-'}
                  </TableCell>
                  <TableCell>
                    {restaurant.archived_at
                      ? 'Archived'
                      : restaurant.is_active
                        ? 'Active'
                        : 'Suspended'}
                  </TableCell>
                  <TableCell>{restaurant.subscription?.status ?? 'none'}</TableCell>
                  <TableCell>
                    {restaurant.staff.active}/{restaurant.staff.total}
                  </TableCell>
                  <TableCell>{new Date(restaurant.created_at).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/admin/restaurants/${restaurant._id}`}>Open</Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/admin/restaurants/${restaurant._id}/analytics`}>Analytics</Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
