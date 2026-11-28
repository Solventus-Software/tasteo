'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  usePlatformAdminActions,
  type AdminOrderStatus,
  type AdminPaymentStatus,
  type AdminOrderType,
  usePlatformAdminMutations,
  usePlatformClientOwnerInvites,
  usePlatformRestaurantDetail,
  usePlatformRestaurantOrders,
} from '@/lib/hooks/use-platform-admin';

const ADMIN_ORDER_TYPES: readonly AdminOrderType[] = ['dine_in', 'takeaway', 'delivery'];
const ADMIN_ORDER_STATUSES: readonly AdminOrderStatus[] = [
  'pending',
  'accepted',
  'preparing',
  'ready',
  'delivered',
  'cancelled',
  'completed',
];
const ADMIN_PAYMENT_STATUSES: readonly AdminPaymentStatus[] = [
  'pending',
  'paid',
  'refunded',
  'cancelled',
];

function isAdminOrderType(value: unknown): value is AdminOrderType {
  return typeof value === 'string' && (ADMIN_ORDER_TYPES as readonly string[]).includes(value);
}

function isAdminOrderStatus(value: unknown): value is AdminOrderStatus {
  return typeof value === 'string' && (ADMIN_ORDER_STATUSES as readonly string[]).includes(value);
}

function isAdminPaymentStatus(value: unknown): value is AdminPaymentStatus {
  return typeof value === 'string' && (ADMIN_PAYMENT_STATUSES as readonly string[]).includes(value);
}

export default function AdminRestaurantDetailPage() {
  const params = useParams();
  const router = useRouter();
  const restaurantParam = params.id;
  const restaurantId = typeof restaurantParam === 'string' ? restaurantParam : restaurantParam?.[0];

  const { data, isLoading, isNotFound } = usePlatformRestaurantDetail(restaurantId, Boolean(restaurantId));
  const detailRestaurantId = (data as any)?.restaurant?._id as string | undefined;
  const { items: inviteItems } = usePlatformClientOwnerInvites({
    status: 'all',
    limit: 100,
    enabled: true,
  });
  const mutations = usePlatformAdminMutations();
  const actions = usePlatformAdminActions();

  const [reason, setReason] = useState('');

  /** Lifecycle actions can be refused by the server; say why instead of failing silently. */
  const runLifecycle = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  const [targetUserId, setTargetUserId] = useState('');
  const [priceId, setPriceId] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [orderCustomerName, setOrderCustomerName] = useState('');
  const [orderCustomerPhone, setOrderCustomerPhone] = useState('');
  const [orderCustomerEmail, setOrderCustomerEmail] = useState('');
  const [orderType, setOrderType] = useState<AdminOrderType>('dine_in');
  const [orderStatus, setOrderStatus] = useState<AdminOrderStatus>('pending');
  const [orderPaymentStatus, setOrderPaymentStatus] = useState<AdminPaymentStatus>('pending');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [isUpdatingDbTransactionLogging, setIsUpdatingDbTransactionLogging] = useState(false);
  const { items: restaurantOrders, isLoading: ordersLoading } = usePlatformRestaurantOrders({
    restaurantId: detailRestaurantId,
    limit: 50,
    enabled: Boolean(detailRestaurantId),
  });

  const relatedInvites = useMemo(
    () => (restaurantId ? inviteItems.filter((invite: any) => invite.created_restaurant_id === restaurantId) : []),
    [inviteItems, restaurantId]
  );
  const selectedOrder = useMemo(
    () => restaurantOrders.find((order: any) => String(order._id) === selectedOrderId) ?? null,
    [restaurantOrders, selectedOrderId]
  );

  useEffect(() => {
    if (!restaurantOrders.length) {
      setSelectedOrderId('');
      return;
    }

    setSelectedOrderId((current) => {
      if (current && restaurantOrders.some((order: any) => String(order._id) === current)) {
        return current;
      }
      return String(restaurantOrders[0]._id);
    });
  }, [restaurantOrders]);

  useEffect(() => {
    if (!selectedOrder) {
      setOrderCustomerName('');
      setOrderCustomerPhone('');
      setOrderCustomerEmail('');
      setOrderType('dine_in');
      setOrderStatus('pending');
      setOrderPaymentStatus('pending');
      setOrderNotes('');
      return;
    }

    setOrderCustomerName(selectedOrder.customer_name ?? '');
    setOrderCustomerPhone(selectedOrder.customer_phone ?? '');
    setOrderCustomerEmail(selectedOrder.customer_email ?? '');
    setOrderType(isAdminOrderType(selectedOrder.order_type) ? selectedOrder.order_type : 'dine_in');
    setOrderStatus(isAdminOrderStatus(selectedOrder.status) ? selectedOrder.status : 'pending');
    setOrderPaymentStatus(
      isAdminPaymentStatus(selectedOrder.payment_status) ? selectedOrder.payment_status : 'pending'
    );
    setOrderNotes(selectedOrder.notes ?? '');
  }, [selectedOrder]);

  if (!restaurantId) {
    return <p className="text-sm text-slate-500">Invalid restaurant id.</p>;
  }

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading restaurant details...</p>;
  }

  if (isNotFound || !data) {
    return <p className="text-sm text-slate-500">Restaurant not found.</p>;
  }

  const { restaurant, owner, staff, subscriptions, recentAudit } = data as any;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{restaurant.name}</h1>
          <p className="text-sm text-slate-600">/{restaurant.slug}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href={`/admin/restaurants/${restaurant._id}/analytics`}>Analytics</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/restaurants">Back to Restaurants</Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Lifecycle Controls</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Reason (optional, logged in audit)"
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  runLifecycle(async () => {
                    const outcome = await mutations.suspendRestaurant({ restaurantId: restaurant._id, reason: reason || undefined });
                    toast.success(
                      outcome?.sessionsLeftOpen
                        ? `Restaurant suspended. ${outcome.sessionsLeftOpen} table(s) with served, unpaid orders were left open.`
                        : 'Restaurant suspended'
                    );
                  })
                }
              >
                Suspend
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  runLifecycle(async () => {
                    await mutations.reactivateRestaurant({ restaurantId: restaurant._id, reason: reason || undefined });
                    toast.success('Restaurant reactivated');
                  })
                }
              >
                Reactivate
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  runLifecycle(async () => {
                    await mutations.archiveRestaurant({ restaurantId: restaurant._id, reason: reason || undefined });
                    toast.success('Restaurant archived');
                  })
                }
              >
                Archive
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  runLifecycle(async () => {
                    await mutations.unarchiveRestaurant({ restaurantId: restaurant._id, reason: reason || undefined });
                    toast.success('Restaurant unarchived');
                  })
                }
              >
                Unarchive
              </Button>
            </div>
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                try {
                  await mutations.hardDeleteRestaurantGuarded({
                    restaurantId: restaurant._id,
                    reason: reason || undefined,
                  });
                  toast.success('Restaurant deleted');
                  router.replace('/admin/restaurants');
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : 'Hard delete blocked');
                }
              }}
            >
              Guarded Hard Delete
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Owner Transfer</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-600">
              Current owner: {owner ? `${owner.first_name ?? ''} ${owner.last_name ?? ''}`.trim() || owner.email : 'None'}
            </p>
            <Input
              value={targetUserId}
              onChange={(event) => setTargetUserId(event.target.value)}
              placeholder="Target user id"
            />
            <Button
              type="button"
              className="w-full"
              onClick={async () => {
                await mutations.transferRestaurantOwnership({
                  restaurantId: restaurant._id,
                  targetUserId: targetUserId as any,
                  reason: reason || undefined,
                });
                toast.success('Ownership transferred');
                setTargetUserId('');
              }}
              disabled={!targetUserId.trim()}
            >
              Transfer Ownership
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Billing Controls</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              value={priceId}
              onChange={(event) => setPriceId(event.target.value)}
              placeholder="Stripe price id (for plan update)"
            />
            <Button
              type="button"
              className="w-full"
              variant="outline"
              onClick={async () => {
                await actions.updateRestaurantSubscriptionPlan({
                  restaurantId: restaurant._id,
                  newPriceId: priceId,
                });
                toast.success('Subscription update requested');
              }}
              disabled={!priceId.trim()}
            >
              Change Plan
            </Button>
            <Button
              type="button"
              className="w-full"
              variant="outline"
              onClick={async () => {
                await actions.cancelRestaurantSubscription({
                  restaurantId: restaurant._id,
                  atPeriodEnd: true,
                });
                toast.success('Cancellation set for period end');
              }}
            >
              Cancel at Period End
            </Button>
            <Button
              type="button"
              className="w-full"
              variant="outline"
              onClick={async () => {
                await actions.resumeRestaurantSubscription({ restaurantId: restaurant._id });
                toast.success('Subscription resumed');
              }}
            >
              Resume Subscription
            </Button>
            <Button
              type="button"
              className="w-full"
              variant="outline"
              onClick={async () => {
                const result = await actions.createRestaurantPortalSession({
                  restaurantId: restaurant._id,
                  returnUrl: window.location.href,
                });
                if (result?.url) {
                  window.open(result.url, '_blank', 'noopener,noreferrer');
                }
              }}
            >
              Open Stripe Portal
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Technical Controls</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4">
            <div className="space-y-1">
              <div className="font-medium">Restaurant DB transaction logging</div>
              <p className="text-sm text-slate-600">
                Enable only for targeted debugging. When disabled, POS mutations skip the extra
                audit-log wrapping, reads, and writes for this restaurant.
              </p>
            </div>
            <Switch
              checked={restaurant.db_transaction_logging_enabled ?? false}
              disabled={isUpdatingDbTransactionLogging}
              onCheckedChange={async (checked) => {
                try {
                  setIsUpdatingDbTransactionLogging(true);
                  await mutations.setRestaurantDbTransactionLogging({
                    restaurantId: restaurant._id,
                    enabled: checked,
                    reason: reason || undefined,
                  });
                  toast.success(
                    checked
                      ? 'DB transaction logging enabled'
                      : 'DB transaction logging disabled'
                  );
                } catch (error) {
                  toast.error(
                    error instanceof Error ? error.message : 'Failed to update logging setting'
                  );
                } finally {
                  setIsUpdatingDbTransactionLogging(false);
                }
              }}
            />
          </div>
          <p className="text-xs text-slate-500">
            Recommendation: keep this off for normal restaurant operation and enable it only while
            investigating a specific issue.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Staff</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((member: any) => (
                <TableRow key={member._id}>
                  <TableCell>
                    {member.user
                      ? `${member.user.first_name ?? ''} ${member.user.last_name ?? ''}`.trim() || member.user.email
                      : member.user_id}
                  </TableCell>
                  <TableCell>{member.role}</TableCell>
                  <TableCell>{member.is_active ? 'yes' : 'no'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Subscriptions</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead>Stripe ID</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Current Period End</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(subscriptions ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-sm text-slate-500">
                    No subscription records.
                  </TableCell>
                </TableRow>
              ) : (
                (subscriptions ?? []).map((subscription: any) => (
                  <TableRow key={subscription._id}>
                    <TableCell>{subscription.status}</TableCell>
                    <TableCell>{subscription.stripe_subscription_id}</TableCell>
                    <TableCell>{subscription.subscription_plan?.name ?? '-'}</TableCell>
                    <TableCell>
                      {subscription.current_period_end
                        ? new Date(subscription.current_period_end).toLocaleDateString()
                        : '-'}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Order Data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {ordersLoading ? (
            <p className="text-sm text-slate-500">Loading orders...</p>
          ) : restaurantOrders.length === 0 ? (
            <p className="text-sm text-slate-500">No recent orders found for this restaurant.</p>
          ) : (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500">Select Order</label>
                <select
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                  value={selectedOrderId}
                  onChange={(event) => setSelectedOrderId(event.target.value)}
                >
                  {restaurantOrders.map((order: any) => (
                    <option key={order._id} value={String(order._id)}>
                      {(order.code ? `#${order.code}` : String(order._id).slice(0, 8))} · {order.status} · €
                      {(order.total_amount / 100).toFixed(2)}
                    </option>
                  ))}
                </select>
              </div>

              {selectedOrder && (
                <>
                  <div className="rounded-md border border-slate-200 p-3 text-xs text-slate-600">
                    <p>
                      Status: {selectedOrder.status} · Payment: {selectedOrder.payment_status}
                    </p>
                    <p>
                      Created: {new Date(selectedOrder.created_at).toLocaleString()}
                      {selectedOrder.table_number ? ` · Table ${selectedOrder.table_number}` : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <Input
                      value={orderCustomerName}
                      onChange={(event) => setOrderCustomerName(event.target.value)}
                      placeholder="Customer name"
                    />
                    <Input
                      value={orderCustomerPhone}
                      onChange={(event) => setOrderCustomerPhone(event.target.value)}
                      placeholder="Customer phone"
                    />
                    <Input
                      value={orderCustomerEmail}
                      onChange={(event) => setOrderCustomerEmail(event.target.value)}
                      placeholder="Customer email"
                    />
                    <select
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                      value={orderStatus}
                      onChange={(event) => {
                        if (isAdminOrderStatus(event.target.value)) {
                          setOrderStatus(event.target.value);
                        }
                      }}
                    >
                      <option value="pending">Pending</option>
                      <option value="accepted">Accepted</option>
                      <option value="preparing">Preparing</option>
                      <option value="ready">Ready</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="completed">Completed</option>
                    </select>
                    <select
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                      value={orderPaymentStatus}
                      onChange={(event) => {
                        if (isAdminPaymentStatus(event.target.value)) {
                          setOrderPaymentStatus(event.target.value);
                        }
                      }}
                    >
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                      <option value="refunded">Refunded</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <select
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                      value={orderType}
                      onChange={(event) => {
                        if (isAdminOrderType(event.target.value)) {
                          setOrderType(event.target.value);
                        }
                      }}
                    >
                      <option value="dine_in">Dine in</option>
                      <option value="takeaway">Takeaway</option>
                      <option value="delivery">Delivery</option>
                    </select>
                  </div>

                  <Textarea
                    value={orderNotes}
                    onChange={(event) => setOrderNotes(event.target.value)}
                    placeholder="Order notes"
                    rows={4}
                  />

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSavingOrder}
                    onClick={async () => {
                      if (!selectedOrder) return;
                      try {
                        setIsSavingOrder(true);
                        await mutations.updateRestaurantOrderData({
                          restaurantId: restaurant._id,
                          orderId: selectedOrder._id,
                          customerName: orderCustomerName,
                          customerPhone: orderCustomerPhone,
                          customerEmail: orderCustomerEmail,
                          status: orderStatus,
                          paymentStatus: orderPaymentStatus,
                          orderType,
                          notes: orderNotes,
                          reason: reason || undefined,
                        });
                        toast.success('Order data updated');
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : 'Failed to update order');
                      } finally {
                        setIsSavingOrder(false);
                      }
                    }}
                  >
                    Save Order Changes
                  </Button>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Client Invite History</CardTitle>
        </CardHeader>
        <CardContent>
          {relatedInvites.length === 0 ? (
            <p className="text-sm text-slate-500">No client invites linked to this restaurant.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {relatedInvites.map((invite: any) => (
                <li key={invite._id} className="rounded-md border border-slate-200 p-3">
                  <div className="font-medium">{invite.email}</div>
                  <div className="text-slate-600">
                    {invite.status} · created {new Date(invite.created_at).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          )}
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
                  {entry.reason ? <div className="text-slate-600">Reason: {entry.reason}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
