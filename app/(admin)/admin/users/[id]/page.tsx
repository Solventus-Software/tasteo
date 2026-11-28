'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePlatformAdminMutations, usePlatformUserDetail } from '@/lib/hooks/use-platform-admin';

export default function AdminUserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const userParam = params.id;
  const userId = typeof userParam === 'string' ? userParam : userParam?.[0];
  const [reason, setReason] = useState('');

  const { data, isLoading, isNotFound, hasInvalidId } = usePlatformUserDetail(userId, Boolean(userId));
  const mutations = usePlatformAdminMutations();

  if (!userId || hasInvalidId) {
    return <p className="text-sm text-slate-500">Invalid user id.</p>;
  }

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading user details...</p>;
  }

  if (isNotFound || !data) {
    return <p className="text-sm text-slate-500">User not found.</p>;
  }

  const { user, memberships, ownedRestaurants, recentAudit, isAllowlistedAdmin, isEffectivePlatformAdmin } =
    data as any;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{user.email}</h1>
          <p className="text-sm text-slate-600">
            {`${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || 'No display name'}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/admin/users">Back to Users</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Platform Role Controls</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-slate-600">
            Stored role: {user.platform_role ?? 'member'} · Effective admin: {isEffectivePlatformAdmin ? 'yes' : 'no'} ·
            Allowlisted: {isAllowlistedAdmin ? 'yes' : 'no'}
          </p>
          <input
            className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Reason (optional)"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                await mutations.setUserPlatformRole({
                  userId: user._id,
                  role: 'platform_admin',
                  reason: reason || undefined,
                });
                toast.success('User promoted to platform admin');
              }}
            >
              Grant Admin
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                try {
                  await mutations.setUserPlatformRole({
                    userId: user._id,
                    role: 'member',
                    reason: reason || undefined,
                  });
                  toast.success('User role updated to member');
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : 'Role change blocked');
                }
              }}
            >
              Revoke Admin
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                try {
                  await mutations.hardDeleteUserGuarded({ userId: user._id, reason: reason || undefined });
                  toast.success('User hard deleted');
                  router.replace('/admin/users');
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : 'Delete blocked');
                }
              }}
            >
              Guarded Hard Delete
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Owned Restaurants</CardTitle>
        </CardHeader>
        <CardContent>
          {(ownedRestaurants ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No owned restaurants.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {(ownedRestaurants ?? []).map((restaurant: any) => (
                <li key={restaurant._id} className="rounded-md border border-slate-200 p-3">
                  <Link href={`/admin/restaurants/${restaurant._id}`} className="font-medium hover:underline">
                    {restaurant.name}
                  </Link>
                  <p className="text-slate-600">/{restaurant.slug}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Memberships</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Restaurant</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(memberships ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-sm text-slate-500">
                    No staff memberships.
                  </TableCell>
                </TableRow>
              ) : (
                (memberships ?? []).map((membership: any) => (
                  <TableRow key={membership._id}>
                    <TableCell>
                      {membership.restaurant ? (
                        <Link href={`/admin/restaurants/${membership.restaurant._id}`} className="hover:underline">
                          {membership.restaurant.name}
                        </Link>
                      ) : (
                        membership.restaurant_id
                      )}
                    </TableCell>
                    <TableCell>{membership.role}</TableCell>
                    <TableCell>{membership.is_active ? 'yes' : 'no'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Audit</CardTitle>
        </CardHeader>
        <CardContent>
          {(recentAudit ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No audit entries.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {(recentAudit ?? []).map((entry: any) => (
                <li key={entry._id} className="rounded-md border border-slate-200 p-3">
                  <div className="font-medium">{entry.action}</div>
                  <div className="text-slate-600">{new Date(entry.created_at).toLocaleString()}</div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
