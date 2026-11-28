'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState } from 'react';
import { toast } from 'sonner';
import type { Id } from '@/convex/_generated/dataModel';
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
import { InviteLinkDialog } from '@/components/staff/invite-link-dialog';
import { useServices } from '@/lib/hooks/use-services';
import { usePlatformAdminMutations, usePlatformClientOwnerInvites } from '@/lib/hooks/use-platform-admin';

export default function AdminInvitesPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'pending' | 'accepted' | 'expired' | 'cancelled'>('all');
  const [email, setEmail] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [notes, setNotes] = useState('');
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const { email: emailEnabled } = useServices();

  const { items, totalCount, isLoading } = usePlatformClientOwnerInvites({
    search,
    status,
    limit: 100,
  });

  const mutations = usePlatformAdminMutations();

  const handleCreate = async () => {
    if (!email.trim() || !restaurantName.trim()) {
      toast.error('Email and restaurant name are required');
      return;
    }

    try {
      const invite = await mutations.createClientOwnerInvite({
        email,
        restaurantName,
        notes: notes || undefined,
        locale: 'en',
      });
      if (invite.emailed) {
        toast.success('Invite created; the email is on its way');
      } else {
        toast.success('Invite created');
        await handleLink(String(invite._id));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create invite');
    }

    setEmail('');
    setRestaurantName('');
    setNotes('');
  };

  const handleLink = async (inviteId: string) => {
    try {
      const { url } = await mutations.getClientOwnerInviteLink({ inviteId: inviteId as Id<'client_owner_invites'> });
      setInviteUrl(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to get the link');
    }
  };

  const handleResend = async (inviteId: string) => {
    try {
      await mutations.resendClientOwnerInvite({ inviteId });
      toast.success('Invite resent');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to resend invite');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Client Owner Invites</h1>
        <p className="text-sm text-slate-600">Create, resend, and cancel onboarding invites for new restaurants.</p>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Create Invite</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="owner@restaurant.com"
          />
          <Input
            value={restaurantName}
            onChange={(event) => setRestaurantName(event.target.value)}
            placeholder="Restaurant name"
          />
          <Input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Notes (optional)"
          />
          <Button type="button" onClick={() => void handleCreate()}>
            Create Invite
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by email or restaurant"
        />
        <select
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          value={status}
          onChange={(event) => setStatus(event.target.value as typeof status)}
        >
          <option value="all">All status</option>
          <option value="pending">Pending</option>
          <option value="accepted">Accepted</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <p className="text-sm text-slate-500">{totalCount} invites</p>

      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead>Restaurant</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Expires</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-slate-500">
                  Loading invites...
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-slate-500">
                  No invites found.
                </TableCell>
              </TableRow>
            ) : (
              items.map((invite: any) => (
                <TableRow key={invite._id}>
                  <TableCell>{invite.email}</TableCell>
                  <TableCell>{invite.restaurant_name}</TableCell>
                  <TableCell>{invite.status}</TableCell>
                  <TableCell>{new Date(invite.created_at).toLocaleString()}</TableCell>
                  <TableCell>{new Date(invite.expires_at).toLocaleString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleLink(invite._id)}
                        disabled={invite.status !== 'pending' && invite.status !== 'expired'}
                      >
                        Copy link
                      </Button>
                      {emailEnabled && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleResend(invite._id)}
                          disabled={invite.status !== 'pending'}
                        >
                          Resend
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await mutations.cancelClientOwnerInvite({
                            inviteId: invite._id,
                            reason: 'Cancelled from admin UI',
                          });
                          toast.success('Invite cancelled');
                        }}
                        disabled={invite.status !== 'pending'}
                      >
                        Cancel
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <InviteLinkDialog
        url={inviteUrl}
        onClose={() => setInviteUrl(null)}
        labels={{
          title: 'Invitation link',
          description: 'Send this link to the owner. They must sign up with the invited email address.',
          copy: 'Copy link',
          copied: 'Copied',
        }}
      />
    </div>
  );
}
