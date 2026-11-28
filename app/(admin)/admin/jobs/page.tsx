'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { usePlatformRestaurantOptions } from '@/lib/hooks/use-platform-admin';

export default function AdminJobsPage() {
  const failures = useQuery(api.domain.listPolicyFailures, {});
  const retry = useMutation(api.domain.retryPolicyFailure);
  const rebuild = useMutation(api.domain.rebuildInventoryUsage);
  const { options } = usePlatformRestaurantOptions({ includeArchived: false, enabled: true });
  const [restaurantId, setRestaurantId] = useState('');

  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      toast.success(done);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Background Jobs</h1>
        <p className="text-sm text-slate-600">
          Emails, refunds and aggregates that failed. Dead jobs stopped retrying and need attention.
        </p>
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Status</TableHead>
              <TableHead>Job</TableHead>
              <TableHead>Restaurant</TableHead>
              <TableHead>Error</TableHead>
              <TableHead>Last failure</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {failures === undefined || failures.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                  {failures === undefined ? 'Loading…' : 'No failed jobs.'}
                </TableCell>
              </TableRow>
            ) : (
              failures.map((failure) => (
                <TableRow key={failure._id}>
                  <TableCell className={failure.status === 'dead' ? 'font-semibold text-red-700' : 'text-amber-700'}>
                    {failure.status}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{failure.policy}</div>
                    <div className="text-xs text-slate-500">
                      {failure.fact} · {failure.attempts} attempt(s)
                    </div>
                  </TableCell>
                  <TableCell>{failure.restaurantName ?? '—'}</TableCell>
                  <TableCell className="max-w-md break-words text-xs">{failure.lastError}</TableCell>
                  <TableCell className="text-xs">{new Date(failure.lastFailedAt).toLocaleString()}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => run(() => retry({ failureId: failure._id }), 'Retry scheduled')}
                    >
                      Retry
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700">Rebuild inventory analytics</h2>
        <p className="mb-3 text-sm text-slate-600">Recomputes a restaurant&apos;s daily usage from its stock ledger.</p>
        <div className="flex gap-2">
          <select
            aria-label="Restaurant"
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            value={restaurantId}
            onChange={(event) => setRestaurantId(event.target.value)}
          >
            <option value="">Select a restaurant</option>
            {options.map((option) => (
              <option key={option._id} value={option._id}>
                {option.name}
              </option>
            ))}
          </select>
          <Button
            disabled={!restaurantId}
            onClick={() =>
              run(() => rebuild({ restaurantId: restaurantId as Id<'restaurants'> }), 'Rebuild started')
            }
          >
            Rebuild
          </Button>
        </div>
      </div>
    </div>
  );
}
