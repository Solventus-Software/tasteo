'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePlatformDashboardMetrics } from '@/lib/hooks/use-platform-admin';

type AuditEntry = {
  _id: string;
  created_at: number;
  action: string;
  target_type: string;
  target_id?: string;
  actor_user_id: string;
  reason?: string;
};

export default function AdminOverviewPage() {
  const { metrics, isLoading } = usePlatformDashboardMetrics(true);

  if (isLoading || !metrics) {
    return <p className="text-sm text-slate-500">Loading admin metrics...</p>;
  }

  const cards = [
    { label: 'Users', value: metrics.totalUsers },
    { label: 'Restaurants', value: metrics.totalRestaurants },
    { label: 'Active Restaurants', value: metrics.activeRestaurants },
    { label: 'Suspended Restaurants', value: metrics.suspendedRestaurants },
    { label: 'Archived Restaurants', value: metrics.archivedRestaurants },
    { label: 'Effective Platform Admins', value: metrics.effectivePlatformAdmins },
    { label: 'Pending Client Invites', value: metrics.pendingClientInvites },
    { label: 'Restaurants With Active Subscription', value: metrics.restaurantsWithActiveSubscription },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Platform Overview</h1>
        <p className="text-sm text-slate-600">Operational KPIs and latest platform admin activity.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-slate-600">{card.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Audit Log</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(metrics.recentAudit ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-slate-500">
                    No audit records yet.
                  </TableCell>
                </TableRow>
              ) : (
                (metrics.recentAudit ?? []).map((entry: AuditEntry) => (
                  <TableRow key={entry._id}>
                    <TableCell>{new Date(entry.created_at).toLocaleString()}</TableCell>
                    <TableCell>{entry.action}</TableCell>
                    <TableCell>
                      {entry.target_type}
                      {entry.target_id ? `:${entry.target_id}` : ''}
                    </TableCell>
                    <TableCell>{entry.actor_user_id}</TableCell>
                    <TableCell>{entry.reason ?? '-'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
