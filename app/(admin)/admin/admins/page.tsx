'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState } from 'react';
import { toast } from 'sonner';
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
import { usePlatformAdmins, usePlatformAdminMutations, usePlatformUsers } from '@/lib/hooks/use-platform-admin';

export default function AdminAdminsPage() {
  const [search, setSearch] = useState('');

  const { admins, isLoading } = usePlatformAdmins(true);
  const { items: searchResults } = usePlatformUsers({
    search,
    limit: 25,
    enabled: search.trim().length > 1,
  });
  const mutations = usePlatformAdminMutations();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Platform Admin Management</h1>
        <p className="text-sm text-slate-600">Grant or revoke platform admin role with safeguards enforced in backend.</p>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Grant Admin</h2>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search user by email"
        />
        {search.trim().length > 1 ? (
          <ul className="mt-3 space-y-2">
            {searchResults.length === 0 ? (
              <li className="text-sm text-slate-500">No matching users.</li>
            ) : (
              searchResults.map((user: any) => (
                <li
                  key={user._id}
                  className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium">{user.email}</p>
                    <p className="text-xs text-slate-500">
                      {`${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || 'No display name'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={async () => {
                      await mutations.setUserPlatformRole({
                        userId: user._id,
                        role: 'platform_admin',
                        reason: 'Granted from admin management page',
                      });
                      toast.success('Platform admin granted');
                    }}
                  >
                    Grant
                  </Button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Stored Role</TableHead>
              <TableHead>Allowlisted</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-sm text-slate-500">
                  Loading admins...
                </TableCell>
              </TableRow>
            ) : admins.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-sm text-slate-500">
                  No platform admins found.
                </TableCell>
              </TableRow>
            ) : (
              admins.map((admin: any) => (
                <TableRow key={admin._id}>
                  <TableCell>{admin.email}</TableCell>
                  <TableCell>{`${admin.first_name ?? ''} ${admin.last_name ?? ''}`.trim() || '-'}</TableCell>
                  <TableCell>{admin.platform_role}</TableCell>
                  <TableCell>{admin.is_allowlisted_admin ? 'yes' : 'no'}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await mutations.setUserPlatformRole({
                            userId: admin._id,
                            role: 'member',
                            reason: 'Revoked from admin management page',
                          });
                          toast.success('Platform admin revoked');
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : 'Revoke blocked');
                        }
                      }}
                    >
                      Revoke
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
