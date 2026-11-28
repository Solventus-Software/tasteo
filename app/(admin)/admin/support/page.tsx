'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  AdminSupportPriority,
  AdminSupportStatus,
  usePlatformAdminMutations,
  usePlatformRestaurantOptions,
  usePlatformSupportRequestDetail,
  usePlatformSupportRequests,
} from '@/lib/hooks/use-platform-admin';

const STATUS_OPTIONS: AdminSupportStatus[] = [
  'open',
  'triaged',
  'planned',
  'in_progress',
  'resolved',
  'closed',
];

const PRIORITY_OPTIONS: AdminSupportPriority[] = ['low', 'normal', 'high', 'urgent'];

export default function AdminSupportPage() {
  const searchParams = useSearchParams();
  const deepLinkedRequestId = searchParams.get('requestId') || undefined;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminSupportStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'bug' | 'question' | 'feature'>('all');
  const [restaurantFilter, setRestaurantFilter] = useState<string>('all');
  const [createdFromDate, setCreatedFromDate] = useState<string>('');
  const [createdToDate, setCreatedToDate] = useState<string>('');
  const [selectedRequestId, setSelectedRequestId] = useState<string | undefined>(deepLinkedRequestId);

  const [nextStatus, setNextStatus] = useState<AdminSupportStatus>('triaged');
  const [statusNote, setStatusNote] = useState('');
  const [statusVisibility, setStatusVisibility] = useState<'restaurant' | 'internal'>('internal');
  const [nextPriority, setNextPriority] = useState<AdminSupportPriority>('normal');
  const [priorityNote, setPriorityNote] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState('');
  const [replyVisibility, setReplyVisibility] = useState<'restaurant' | 'internal'>('restaurant');

  const { options: restaurantOptions } = usePlatformRestaurantOptions({
    includeArchived: true,
    enabled: true,
  });

  const { items, totalCount, isLoading } = usePlatformSupportRequests({
    search,
    status: statusFilter,
    category: categoryFilter,
    restaurantId: restaurantFilter !== 'all' ? restaurantFilter : undefined,
    createdFrom: createdFromDate
      ? new Date(`${createdFromDate}T00:00:00.000Z`).getTime()
      : undefined,
    createdTo: createdToDate
      ? new Date(`${createdToDate}T23:59:59.999Z`).getTime()
      : undefined,
    limit: 80,
    enabled: true,
  });

  const { data: detail, isLoading: detailLoading } = usePlatformSupportRequestDetail(
    selectedRequestId,
    !!selectedRequestId
  );

  const mutations = usePlatformAdminMutations();

  useEffect(() => {
    if (deepLinkedRequestId) {
      setSelectedRequestId(deepLinkedRequestId);
      return;
    }
    if (!selectedRequestId && items.length > 0) {
      setSelectedRequestId(String(items[0]._id));
    }
  }, [deepLinkedRequestId, items, selectedRequestId]);

  useEffect(() => {
    if (!detail?.request) return;
    setNextStatus(detail.request.status);
    setNextPriority(detail.request.priority);
  }, [detail?.request]);

  const selectedRequest = (detail as any)?.request ?? null;
  const selectedRequester = (detail as any)?.requester ?? null;
  const selectedRestaurant = (detail as any)?.restaurant ?? null;
  const technicalSummary = (detail as any)?.technicalSummary ?? null;
  const selectedEvents = ((detail as any)?.events ?? []) as any[];

  const queueRows = useMemo(() => items as any[], [items]);

  const parseAttachmentUrls = (value: string) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((url) => ({ type: 'url', url }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Support Queue</h1>
        <p className="text-sm text-slate-600">
          Triage and respond to restaurant requests. All write actions are audit logged.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search subject/body/category"
          />
          <select
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as 'all' | AdminSupportStatus)}
          >
            <option value="all">All status</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            value={categoryFilter}
            onChange={(event) =>
              setCategoryFilter(event.target.value as 'all' | 'bug' | 'question' | 'feature')
            }
          >
            <option value="all">All categories</option>
            <option value="bug">Bug</option>
            <option value="question">Question</option>
            <option value="feature">Feature</option>
          </select>
          <select
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            value={restaurantFilter}
            onChange={(event) => setRestaurantFilter(event.target.value)}
          >
            <option value="all">All restaurants</option>
            {restaurantOptions.map((restaurant: any) => (
              <option key={restaurant._id} value={restaurant._id}>
                {restaurant.name}
              </option>
            ))}
          </select>
          <Input
            type="date"
            value={createdFromDate}
            onChange={(event) => setCreatedFromDate(event.target.value)}
          />
          <Input
            type="date"
            value={createdToDate}
            onChange={(event) => setCreatedToDate(event.target.value)}
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Queue ({totalCount})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? (
              <p className="text-sm text-slate-500">Loading support queue...</p>
            ) : queueRows.length === 0 ? (
              <p className="text-sm text-slate-500">No support requests for current filters.</p>
            ) : (
              queueRows.map((row) => {
                const isSelected = selectedRequestId === String(row._id);
                return (
                  <button
                    type="button"
                    key={row._id}
                    onClick={() => setSelectedRequestId(String(row._id))}
                    className={`w-full rounded-md border p-3 text-left transition ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900/5'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-medium">{row.subject}</p>
                      <span className="text-xs text-slate-500">{row.priority}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {row.restaurant?.name ?? 'Unknown'} · {row.category} · {row.status}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {new Date(row.created_at).toLocaleString()}
                    </p>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {!selectedRequestId ? (
            <Card>
              <CardContent className="py-8 text-sm text-slate-500">
                Select a request from the queue to view details.
              </CardContent>
            </Card>
          ) : detailLoading || !selectedRequest ? (
            <Card>
              <CardContent className="py-8 text-sm text-slate-500">Loading request details...</CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>{selectedRequest.subject}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p>
                    <span className="font-medium">Restaurant:</span> {selectedRestaurant?.name ?? '-'}
                  </p>
                  <p>
                    <span className="font-medium">Requester:</span>{' '}
                    {selectedRequester
                      ? `${selectedRequester.first_name ?? ''} ${selectedRequester.last_name ?? ''}`.trim() ||
                        selectedRequester.email
                      : '-'}
                  </p>
                  <p>
                    <span className="font-medium">Category:</span> {selectedRequest.category}
                  </p>
                  <p>
                    <span className="font-medium">Status:</span> {selectedRequest.status}
                  </p>
                  <p>
                    <span className="font-medium">Priority:</span> {selectedRequest.priority}
                  </p>
                  {technicalSummary ? (
                    <p>
                      <span className="font-medium">Last hour:</span> {technicalSummary.requestCount} requests ·{' '}
                      {Math.round(technicalSummary.avgCompletionMs ?? 0)}ms avg ·{' '}
                      {(Number(technicalSummary.errorRate ?? 0) * 100).toFixed(1)}% errors
                    </p>
                  ) : null}
                  <p className="whitespace-pre-wrap rounded-md bg-slate-50 p-3">{selectedRequest.body}</p>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle>Status</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1">
                      <Label>Next status</Label>
                      <select
                        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                        value={nextStatus}
                        onChange={(event) => setNextStatus(event.target.value as AdminSupportStatus)}
                      >
                        {STATUS_OPTIONS.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Visibility</Label>
                      <select
                        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                        value={statusVisibility}
                        onChange={(event) =>
                          setStatusVisibility(event.target.value as 'restaurant' | 'internal')
                        }
                      >
                        <option value="internal">Internal</option>
                        <option value="restaurant">Restaurant-visible</option>
                      </select>
                    </div>
                    <Textarea
                      value={statusNote}
                      onChange={(event) => setStatusNote(event.target.value)}
                      placeholder="Optional note"
                      rows={3}
                    />
                    <Button
                      type="button"
                      className="w-full"
                      onClick={async () => {
                        try {
                          await mutations.updateSupportRequestStatus({
                            requestId: selectedRequest._id,
                            status: nextStatus,
                            note: statusNote || undefined,
                            visibility: statusVisibility,
                          });
                          toast.success('Status updated');
                          setStatusNote('');
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : 'Failed to update status');
                        }
                      }}
                    >
                      Update Status
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Priority</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1">
                      <Label>Priority</Label>
                      <select
                        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                        value={nextPriority}
                        onChange={(event) => setNextPriority(event.target.value as AdminSupportPriority)}
                      >
                        {PRIORITY_OPTIONS.map((priority) => (
                          <option key={priority} value={priority}>
                            {priority}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Textarea
                      value={priorityNote}
                      onChange={(event) => setPriorityNote(event.target.value)}
                      placeholder="Optional internal note"
                      rows={3}
                    />
                    <Button
                      type="button"
                      className="w-full"
                      onClick={async () => {
                        try {
                          await mutations.updateSupportRequestPriority({
                            requestId: selectedRequest._id,
                            priority: nextPriority,
                            note: priorityNote || undefined,
                          });
                          toast.success('Priority updated');
                          setPriorityNote('');
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : 'Failed to update priority');
                        }
                      }}
                    >
                      Update Priority
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Reply</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1">
                      <Label>Visibility</Label>
                      <select
                        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                        value={replyVisibility}
                        onChange={(event) =>
                          setReplyVisibility(event.target.value as 'restaurant' | 'internal')
                        }
                      >
                        <option value="restaurant">Restaurant-visible</option>
                        <option value="internal">Internal</option>
                      </select>
                    </div>
                    <Textarea
                      value={replyBody}
                      onChange={(event) => setReplyBody(event.target.value)}
                      placeholder="Reply message"
                      rows={4}
                    />
                    <Button
                      type="button"
                      className="w-full"
                      onClick={async () => {
                        if (!replyBody.trim()) {
                          toast.error('Reply body is required');
                          return;
                        }
                        try {
                          await mutations.addSupportRequestAdminReply({
                            requestId: selectedRequest._id,
                            body: replyBody,
                            attachments: parseAttachmentUrls(replyAttachments),
                            visibility: replyVisibility,
                          });
                          toast.success('Reply added');
                          setReplyBody('');
                          setReplyAttachments('');
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : 'Failed to add reply');
                        }
                      }}
                    >
                      Add Reply
                    </Button>
                    <Input
                      value={replyAttachments}
                      onChange={(event) => setReplyAttachments(event.target.value)}
                      placeholder="Optional attachment URLs (comma-separated)"
                    />
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Timeline</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {selectedEvents.length === 0 ? (
                    <p className="text-sm text-slate-500">No events yet.</p>
                  ) : (
                    selectedEvents.map((event) => (
                      <div key={event._id} className="rounded-md border border-slate-200 p-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{new Date(event.created_at).toLocaleString()}</span>
                          <span>·</span>
                          <span>{event.event_type}</span>
                          <span>·</span>
                          <span>{event.visibility}</span>
                          {event.actor ? (
                            <>
                              <span>·</span>
                              <span>{event.actor.email}</span>
                            </>
                          ) : null}
                        </div>
                        {event.body ? (
                          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{event.body}</p>
                        ) : null}
                        {Array.isArray(event.attachments) && event.attachments.length > 0 ? (
                          <div className="mt-2 space-y-1 text-xs">
                            {event.attachments.map((attachment: any, index: number) => (
                              <a
                                key={`${event._id}-${index}`}
                                href={attachment?.url}
                                target="_blank"
                                rel="noreferrer"
                                className="block text-blue-600 hover:underline"
                              >
                                {attachment?.url}
                              </a>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
