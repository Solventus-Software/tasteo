'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AdminMembershipFilter,
  AdminUserActiveFilter,
  AdminUserRoleFilter,
  buildCsv,
  downloadCsv,
  usePlatformAdminExports,
  usePlatformUsers,
} from '@/lib/hooks/use-platform-admin';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default function AdminUsersPage() {
  const [search, setSearch] = useState('');
  const [platformRole, setPlatformRole] = useState<AdminUserRoleFilter>('all');
  const [membership, setMembership] = useState<AdminMembershipFilter>('all');
  const [isActive, setIsActive] = useState<AdminUserActiveFilter>('all');

  const { items, totalCount, isLoading } = usePlatformUsers({
    search,
    platformRole,
    membership,
    isActive,
    limit: 50,
  });

  const { exportUsers } = usePlatformAdminExports();

  const handleExport = async () => {
    const dataset = await exportUsers({
      search,
      platformRole,
      membership,
      isActive,
    });
    const csv = buildCsv(dataset as Record<string, string>[]);
    downloadCsv(csv, `users-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Users</h1>
          <p className="text-sm text-slate-600">Review identities, memberships, and platform role controls.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void handleExport()}>
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by email or name"
        />
        <select
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          value={platformRole}
          onChange={(event) => setPlatformRole(event.target.value as AdminUserRoleFilter)}
        >
          <option value="all">All roles</option>
          <option value="platform_admin">Platform admins</option>
          <option value="member">Members</option>
        </select>
        <select
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          value={membership}
          onChange={(event) => setMembership(event.target.value as AdminMembershipFilter)}
        >
          <option value="all">All memberships</option>
          <option value="with_memberships">With memberships</option>
          <option value="without_memberships">Without memberships</option>
        </select>
        <select
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          value={isActive}
          onChange={(event) => setIsActive(event.target.value as AdminUserActiveFilter)}
        >
          <option value="all">All users</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <p className="text-sm text-slate-500">{totalCount} results</p>

      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Platform Role</TableHead>
              <TableHead>Effective Admin</TableHead>
              <TableHead>Memberships</TableHead>
              <TableHead>Owned Restaurants</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-slate-500">
                  Loading users...
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-slate-500">
                  No users found.
                </TableCell>
              </TableRow>
            ) : (
              items.map((user: any) => (
                <TableRow key={user._id}>
                  <TableCell>
                    <div className="font-medium">{user.email}</div>
                    <div className="text-xs text-slate-500">
                      {`${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || '-'}
                    </div>
                  </TableCell>
                  <TableCell>{user.platform_role}</TableCell>
                  <TableCell>{user.is_effective_platform_admin ? 'yes' : 'no'}</TableCell>
                  <TableCell>
                    {user.memberships.active}/{user.memberships.total}
                  </TableCell>
                  <TableCell>{user.owned_restaurants_count}</TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/admin/users/${user._id}`}>Open</Link>
                    </Button>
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
