"use client"

import { SessionDetail } from "./session-detail"

interface SessionDetailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string | null
  restaurantName?: string
  taxRate?: number
  restaurantPaymentSettings?: {
    skip_delivered_step?: boolean
    can_order?: boolean
    table_session_bill_mode?: "separate_orders" | "combined_bill"
  } | null
  prefetchedTables?: Array<{
    _id: string
    table_number: string
    status?: string
    capacity?: number
  }>
  prefetchedActiveSessions?: Array<{
    _id: string
    table?: { _id: string } | null
  }>
  onNewSale?: (tableId?: string, sessionId?: string, guests?: number) => void
  onOrderClick?: (orderId: string, openPayment?: boolean) => void
}

export function SessionDetailModal({
  open,
  onOpenChange,
  sessionId,
  restaurantName,
  taxRate,
  restaurantPaymentSettings,
  prefetchedTables,
  prefetchedActiveSessions,
  onNewSale,
  onOrderClick,
}: SessionDetailModalProps) {
  if (!open || !sessionId) return null

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)] flex flex-col">
      {/* Content - Scrollable */}
      <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-[var(--color-background)]">
        <SessionDetail
          sessionId={sessionId}
          restaurantName={restaurantName}
          taxRate={taxRate}
          restaurantPaymentSettings={restaurantPaymentSettings}
          prefetchedTables={prefetchedTables}
          prefetchedActiveSessions={prefetchedActiveSessions}
          onClose={() => onOpenChange(false)}
          onNewSale={onNewSale}
          onOrderClick={onOrderClick}
        />
      </div>
    </div>
  )
}
