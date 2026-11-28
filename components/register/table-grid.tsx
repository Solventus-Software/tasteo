"use client"

import { memo, useEffect, useMemo, useRef, useState } from "react"
import { EnhancedFloorPlan } from "@/components/tables/enhanced-floor-plan"
import { RegisterTableMobileGrid } from "@/components/register/table-mobile-grid"
import type { RestaurantTable } from "@/components/pos/types"
import type { RegisterGridTableStats } from "@/lib/hooks/use-tables"

// Table type that matches EnhancedFloorPlan's expectations (with optional _id for compatibility)
interface TableLike {
  _id?: string
  table_number: string
}

// Linked table info from session
interface LinkedTableData {
  _id: string
  tableNumber: string
}

// Session data from Convex queries
interface ConvexSessionData {
  _id: string
  table?: { _id: string; tableNumber: string } | null
  sessionCode: string
  status: string
  startedAt: number
  lastActivityAt: number
  memberCount?: number
  orderCount?: number
  totalAmount?: number
  paidAmount?: number
  totalDiscount?: number
  hasUnpaidOrders: boolean
  // Linked table fields
  isPrimary?: boolean
  primarySessionId?: string | null
  linkedTables?: LinkedTableData[]
  linkedTableCount?: number
}

// Session data format expected by EnhancedFloorPlan
interface EnhancedFloorPlanSessionData {
  id: string
  tableId: string
  sessionCode: string
  status: string
  duration: number
  minutesSinceActivity: number
  activeMemberCount: number
  totalMemberCount: number
  ordersSummary: {
    total: number
    paid: number
    unpaid: number
    totalAmount: number
    paidAmount: number
    unpaidAmount: number
  }
  // Linked table fields
  isPrimary?: boolean
  primarySessionId?: string | null
  linkedTables?: LinkedTableData[]
  linkedTableCount?: number
}

interface RegisterTableGridProps {
  tables: RestaurantTable[]
  tableStats: RegisterGridTableStats
  sections?: Array<{ id: string; name: string }>
  activeSessions?: ConvexSessionData[]
  onTableClick: (tableId: string, tableNumber: string) => void
}

export const RegisterTableGrid = memo(function RegisterTableGrid({
  tables,
  tableStats,
  sections,
  activeSessions = [],
  onTableClick
}: RegisterTableGridProps) {
  const [selectedTableFeedbackId, setSelectedTableFeedbackId] = useState<string | null>(null)
  const selectionFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (selectionFeedbackTimerRef.current) {
        clearTimeout(selectionFeedbackTimerRef.current)
      }
    }
  }, [])

  const handleTableSelect = (table: TableLike) => {
    if (table._id) {
      setSelectedTableFeedbackId(table._id)
      if (selectionFeedbackTimerRef.current) {
        clearTimeout(selectionFeedbackTimerRef.current)
      }
      selectionFeedbackTimerRef.current = setTimeout(() => {
        setSelectedTableFeedbackId((prev) => (prev === table._id ? null : prev))
      }, 260)
      onTableClick(table._id, table.table_number)
    }
  }

  const handleTableMove = () => {
    // Move mode not available in register view
  }

  // Transform Convex session data to format expected by EnhancedFloorPlan
  const transformedSessions = useMemo((): EnhancedFloorPlanSessionData[] => {
    const now = Date.now()
    return activeSessions
      .filter(session => session.table?._id) // Only sessions with valid tables
      .map(session => {
        const totalAmount = session.totalAmount ?? 0
        const paidAmount = session.paidAmount ?? 0
        const unpaidAmount = Math.max(0, totalAmount - paidAmount)
        const hasUnpaid = unpaidAmount > 0

        return {
          id: session._id,
          tableId: session.table!._id,
          sessionCode: session.sessionCode,
          status: session.status,
          duration: Math.floor((now - session.startedAt) / 60000), // minutes
          minutesSinceActivity: Math.floor((now - session.lastActivityAt) / 60000), // minutes
          activeMemberCount: session.memberCount ?? 0,
          totalMemberCount: session.memberCount ?? 0,
          ordersSummary: {
            total: session.orderCount ?? 0,
            paid: hasUnpaid ? 0 : (session.orderCount ?? 0),
            unpaid: hasUnpaid ? (session.orderCount ?? 0) : 0,
            totalAmount,
            paidAmount,
            unpaidAmount,
          },
          // Linked table info
          isPrimary: session.isPrimary,
          primarySessionId: session.primarySessionId,
          linkedTables: session.linkedTables,
          linkedTableCount: session.linkedTableCount,
        }
      })
  }, [activeSessions])

  const selectedTableFeedback = useMemo(
    () => tables.find((table) => table._id === selectedTableFeedbackId) || null,
    [tables, selectedTableFeedbackId]
  )

  return (
    <div className="h-full relative">
      {/* Mobile View - Grid System */}
      <div className="xl:hidden h-full">
        <RegisterTableMobileGrid
          tables={tables}
          tableStats={tableStats}
          sections={sections}
          activeSessions={activeSessions}
          onTableClick={onTableClick}
        />
      </div>

      {/* Desktop View - Floor Plan */}
      <div className="hidden xl:block h-full">
        <EnhancedFloorPlan
          tables={tables}
          selectedTable={selectedTableFeedback}
          onTableSelect={handleTableSelect}
          onTableMove={handleTableMove}
          tableStatsById={tableStats}
          showControls={false}
          sections={sections}
          activeSessions={transformedSessions}
        />
      </div>
    </div>
  )
})
