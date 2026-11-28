'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const FEATURE_LABELS: Record<string, string> = {
  ordering: 'Register & orders',
  tables: 'Tables & QR',
  kitchen: 'Kitchen',
  payments: 'Online payments',
  invoicing: 'Invoices',
  staff: 'Staff',
  inventory: 'Inventory',
  analytics: 'Analytics',
};

/** Restaurants on the free menu tier that asked for a locked feature. */
export default function AdminEarlyAccessPage() {
  const entries = useQuery(api.planAccess.listWaitingList, {});
  const grant = useMutation(api.planAccess.grantEarlyAccess);
  const revoke = useMutation(api.planAccess.revokeEarlyAccess);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (restaurantId: string, granted: boolean) => {
    setBusy(restaurantId);
    try {
      const args = { restaurantId: restaurantId as Id<'restaurants'> };
      await (granted ? revoke(args) : grant(args));
      toast.success(granted ? 'Early access removed' : 'Early access granted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update early access');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Early access</h1>
        <p className="text-sm text-slate-500">
          Free-menu restaurants that joined the waiting list. Granting early access turns on every feature for that
          restaurant, without a subscription.
        </p>
      </div>
      <p className="text-sm text-slate-500">{entries === undefined ? 'Loading…' : `${entries.length} restaurants`}</p>
      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Restaurant</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Asked for</TableHead>
              <TableHead>Uses today</TableHead>
              <TableHead>Last asked</TableHead>
              <TableHead className="text-right">Access</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries?.map((entry) => (
              <TableRow key={entry.restaurantId}>
                <TableCell>
                  <div className="font-medium">{entry.restaurantName}</div>
                  <div className="text-xs text-slate-500">/{entry.slug}</div>
                </TableCell>
                <TableCell className="text-sm">{entry.ownerEmail ?? '—'}</TableCell>
                <TableCell className="text-sm">{entry.features.map((feature) => FEATURE_LABELS[feature] ?? feature).join(', ')}</TableCell>
                <TableCell className="max-w-xs text-sm text-slate-600">{entry.currentTool ?? '—'}</TableCell>
                <TableCell className="text-sm">{new Date(entry.lastAskedAt).toLocaleDateString()}</TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    variant={entry.earlyAccess ? 'outline' : 'default'}
                    disabled={busy === entry.restaurantId}
                    onClick={() => toggle(entry.restaurantId, entry.earlyAccess)}
                  >
                    {entry.earlyAccess ? 'Remove access' : 'Grant access'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {entries?.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                  Nobody has joined the waiting list yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
