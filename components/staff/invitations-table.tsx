"use client";

import { dateFnsLocale } from "@/lib/utils/date-fns-locale"
import { useState } from 'react';
import { Mail, Clock, Send, Link2, X, AlertCircle, CheckCircle2, XCircle, UserX } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDistanceToNow } from 'date-fns';
import { toast } from '@/lib/utils/toast';
import { useTranslations, useLocale } from 'next-intl';
import type { StaffInvitation } from './types';

interface InvitationsTableProps {
  invitations: StaffInvitation[];
  /** Absent when this installation sends no email. */
  onResend?: (invitationId: string) => Promise<void>;
  onCopyLink: (invitationId: string) => Promise<void>;
  onCancel: (invitationId: string) => Promise<void>;
  onRevoke?: (invitationId: string) => Promise<void>;
  isLoading?: boolean;
}

export function InvitationsTable({
  invitations,
  onResend,
  onCopyLink,
  onCancel,
  onRevoke,
  isLoading = false,
}: InvitationsTableProps) {
  const t = useTranslations('staff')
  const locale = useLocale()
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const roleConfig: Record<string, string> = {
    admin: t('invitations.roles.admin'),
    restaurant_owner: t('invitations.roles.restaurant_owner'),
    manager: t('invitations.roles.manager'),
    employee: t('invitations.roles.employee'),
    waiter: t('invitations.roles.waiter'),
    kitchen: t('invitations.roles.kitchen'),
    cashier: t('invitations.roles.cashier'),
    host: t('invitations.roles.host'),
  };

  const statusConfig = {
    pending: {
      label: t('invitations.status.pending'),
      color: 'bg-yellow-100 text-yellow-800',
      icon: Clock,
    },
    accepted: {
      label: t('invitations.status.accepted'),
      color: 'bg-green-100 text-green-800',
      icon: CheckCircle2,
    },
    expired: {
      label: t('invitations.status.expired'),
      color: 'bg-gray-100 text-gray-800',
      icon: AlertCircle,
    },
    cancelled: {
      label: t('invitations.status.cancelled'),
      color: 'bg-red-100 text-red-800',
      icon: XCircle,
    },
  };

  const handleResend = async (invitation: StaffInvitation) => {
    if (!onResend) return;
    setResendingId(invitation._id);
    try {
      await onResend(invitation._id);
      toast.success(t('invitations.resendSuccess'), {
        description: t('invitations.resendDescription', { email: invitation.email }),
      });
    } catch (error) {
      toast.error(t('toasts.error'), {
        description: error instanceof Error ? error.message : t('invitations.resendError'),
      });
    } finally {
      setResendingId(null);
    }
  };

  const handleCancel = async (invitation: StaffInvitation) => {
    if (!confirm(t('invitations.cancelConfirm', { email: invitation.email }))) {
      return;
    }

    setCancellingId(invitation._id);
    try {
      await onCancel(invitation._id);
      toast.success(t('invitations.cancelSuccess'), {
        description: t('invitations.cancelDescription', { email: invitation.email }),
      });
    } catch (error) {
      toast.error(t('toasts.error'), {
        description: error instanceof Error ? error.message : t('invitations.cancelError'),
      });
    } finally {
      setCancellingId(null);
    }
  };

  const handleRevoke = async (invitation: StaffInvitation) => {
    if (!onRevoke) return;

    if (!confirm(t('invitations.revokeConfirm', { email: invitation.email }))) {
      return;
    }

    setRevokingId(invitation._id);
    try {
      await onRevoke(invitation._id);
      toast.success(t('invitations.revokeSuccess'), {
        description: t('invitations.revokeDescription', { email: invitation.email }),
      });
    } catch (error) {
      toast.error(t('toasts.error'), {
        description: error instanceof Error ? error.message : t('invitations.revokeError'),
      });
    } finally {
      setRevokingId(null);
    }
  };

  const getTimeLeft = (expiresAt: string | number) => {
    const now = new Date();
    // Handle both string (ISO) and number (Unix ms) timestamps
    const expiry = typeof expiresAt === 'number' ? new Date(expiresAt) : new Date(expiresAt);
    const diff = expiry.getTime() - now.getTime();

    if (diff <= 0) return t('invitations.expired');

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    if (days > 0) return t('invitations.timeLeft', { days, hours });
    return t('invitations.hoursLeft', { hours });
  };

  const pendingInvitations = invitations.filter(inv => inv.status === 'pending');
  const plural = pendingInvitations.length !== 1 ? 's' : '';

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>{t('invitations.title')}</CardTitle>
            <CardDescription>
              {t('invitations.description', { count: pendingInvitations.length, plural })}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {invitations.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <Mail className="h-12 w-12 mx-auto mb-4 text-gray-400" />
            <p>{t('invitations.empty')}</p>
          </div>
        ) : (
          <>
          {/* Mobile card layout */}
          <div className="sm:hidden space-y-3">
            {invitations.map((invitation) => {
              const status = statusConfig[invitation.status];
              const StatusIcon = status.icon;

              return (
                <div key={invitation._id} className="border border-gray-200 dark:border-[var(--color-border)] rounded-lg p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium truncate">
                        <Mail className="h-4 w-4 text-gray-400 shrink-0" />
                        <span className="truncate">{invitation.email}</span>
                      </div>
                    </div>
                    <Badge className={`${status.color} shrink-0`}>
                      <StatusIcon className="mr-1 h-3 w-3" />
                      {status.label}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline">
                      {roleConfig[invitation.role] || invitation.role}
                    </Badge>
                    {invitation.status === 'pending' && (
                      <span className="text-xs text-gray-500">
                        {getTimeLeft(invitation.expires_at)}
                      </span>
                    )}
                  </div>
                  {(invitation.status === 'pending' || (invitation.status === 'accepted' && onRevoke)) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-gray-100 dark:border-[var(--color-border)]">
                      {invitation.status === 'pending' && (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => onCopyLink(invitation._id)} disabled={isLoading}>
                            <Link2 className="h-4 w-4 mr-1" />
                            {t('invitations.copyLink')}
                          </Button>
                          {onResend && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleResend(invitation)}
                              disabled={resendingId === invitation._id || isLoading}
                            >
                              <Send className="h-4 w-4 mr-1" />
                              {resendingId === invitation._id ? t('invitations.sending') : t('invitations.resend')}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCancel(invitation)}
                            disabled={cancellingId === invitation._id || isLoading}
                          >
                            <X className="h-4 w-4 mr-1" />
                            {cancellingId === invitation._id ? t('invitations.cancelling') : t('invitations.cancel')}
                          </Button>
                        </>
                      )}
                      {invitation.status === 'accepted' && onRevoke && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRevoke(invitation)}
                          disabled={revokingId === invitation._id || isLoading}
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                        >
                          <UserX className="h-4 w-4 mr-1" />
                          {revokingId === invitation._id ? t('invitations.revoking') : t('invitations.revoke')}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop table layout */}
          <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('invitations.email')}</TableHead>
                <TableHead>{t('invitations.role')}</TableHead>
                <TableHead>{t('invitations.status.label')}</TableHead>
                <TableHead>{t('invitations.expires')}</TableHead>
                <TableHead>{t('invitations.sentBy')}</TableHead>
                <TableHead>{t('invitations.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.map((invitation) => {
                const status = statusConfig[invitation.status];
                const StatusIcon = status.icon;
                const invitedBy = Array.isArray(invitation.invited_by_user)
                  ? invitation.invited_by_user[0]
                  : invitation.invited_by_user;

                return (
                  <TableRow key={invitation._id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-gray-400" />
                        {invitation.email}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {roleConfig[invitation.role] || invitation.role}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={status.color}>
                        <StatusIcon className="mr-1 h-3 w-3" />
                        {status.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {invitation.status === 'pending' ? (
                        <div className="flex items-center gap-2 text-sm">
                          <Clock className="h-4 w-4 text-gray-400" />
                          <span>{getTimeLeft(invitation.expires_at)}</span>
                        </div>
                      ) : invitation.status === 'accepted' && invitation.accepted_at ? (
                        <span className="text-sm text-gray-600">
                          {t('invitations.accepted', {
                            time: formatDistanceToNow(
                              new Date(invitation.accepted_at),
                              { addSuffix: true, locale: dateFnsLocale(locale) }
                            )
                          })}
                        </span>
                      ) : (
                        <span className="text-sm text-gray-600">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-gray-600">
                        {invitedBy ? `${invitedBy.first_name} ${invitedBy.last_name}` : 'N/A'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {invitation.status === 'pending' && (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => onCopyLink(invitation._id)} disabled={isLoading}>
                              <Link2 className="h-4 w-4 mr-1" />
                              {t('invitations.copyLink')}
                            </Button>
                            {onResend && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleResend(invitation)}
                                disabled={resendingId === invitation._id || isLoading}
                              >
                                <Send className="h-4 w-4 mr-1" />
                                {resendingId === invitation._id ? t('invitations.sending') : t('invitations.resend')}
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCancel(invitation)}
                              disabled={cancellingId === invitation._id || isLoading}
                            >
                              <X className="h-4 w-4 mr-1" />
                              {cancellingId === invitation._id ? t('invitations.cancelling') : t('invitations.cancel')}
                            </Button>
                          </>
                        )}
                        {invitation.status === 'accepted' && onRevoke && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRevoke(invitation)}
                            disabled={revokingId === invitation._id || isLoading}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <UserX className="h-4 w-4 mr-1" />
                            {revokingId === invitation._id ? t('invitations.revoking') : t('invitations.revoke')}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
