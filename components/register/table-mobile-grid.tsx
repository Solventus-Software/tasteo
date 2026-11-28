"use client"

import { msg } from "@/lib/i18n/msg"
import { useTranslations } from "next-intl"
import { memo, useEffect, useMemo, useRef, useState } from "react"
import { Users, Clock, Link2 } from "lucide-react"
import type { RestaurantTable } from "@/components/pos/types"
import type { RegisterGridTableStats } from "@/lib/hooks/use-tables"
import { formatCurrency } from "@/lib/utils/currency"
import { formatSessionDuration } from "@/lib/utils/format-duration"

// Linked table info from session
interface LinkedTableData {
  _id: string
  tableNumber: string
}

// Duplicate interface from table-grid.tsx since it wasn't exported
export interface ConvexSessionData {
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

interface RegisterTableMobileGridProps {
  tables: RestaurantTable[]
  tableStats: RegisterGridTableStats
  sections?: Array<{ id: string; name: string }>
  activeSessions?: ConvexSessionData[]
  onTableClick: (tableId: string, tableNumber: string) => void
}

const EMPTY_SECTIONS: Array<{ id: string; name: string }> = []
const EMPTY_ACTIVE_SESSIONS: ConvexSessionData[] = []

export function RegisterTableMobileGrid({
  tables,
  tableStats,
  sections = EMPTY_SECTIONS,
  activeSessions = EMPTY_ACTIVE_SESSIONS,
  onTableClick
}: RegisterTableMobileGridProps) {
  const [activeSectionId, setActiveSectionId] = useState<string>("all")

  // Group tables by section
  const tablesBySection = useMemo(() => {
    // Initialize map with all sections
    const map = new Map<string, RestaurantTable[]>()
    sections.forEach(s => map.set(s.id, []))
    map.set('uncategorized', [])

    // Distribute tables
    tables.forEach(table => {
      const sectionId = table.section_id && map.has(table.section_id)
        ? table.section_id
        : (sections.length > 0 ? sections[0].id : 'uncategorized')

      const group = map.get(sectionId)
      if (group) group.push(table)
      else map.get('uncategorized')?.push(table)
    })

    return map
  }, [tables, sections])

  // Precompute session lookup by table (O(1) per table card instead of O(n) find).
  const sessionsByTableId = useMemo(() => {
    const map = new Map<string, ConvexSessionData>()
    for (const session of activeSessions) {
      const tableId = session.table?._id
      if (!tableId) continue
      map.set(tableId, session)
    }
    return map
  }, [activeSessions])

  // Create a map of linked table IDs to their primary table number
  const linkedTableToPrimaryMap = useMemo(() => {
    const map = new Map<string, string>() // tableId -> primaryTableNumber
    activeSessions.forEach((session) => {
      if (session.isPrimary && session.linkedTables && session.linkedTables.length > 0) {
        const primaryTable = session.table
        if (primaryTable) {
          session.linkedTables.forEach((lt) => {
            map.set(lt._id, primaryTable.tableNumber)
          })
        }
      }
    })
    return map
  }, [activeSessions])

  return (
    <div className="flex flex-col h-full bg-gray-50 dark:bg-zinc-950">
      {/* Scrollable Tabs */}
      <div className="flex-none overflow-x-auto border-b border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 sticky top-0 z-10">
        <div className="flex items-center gap-2 p-2 px-4 min-w-max">
          <button
            onClick={() => setActiveSectionId("all")}
            className={`
              px-4 py-2 rounded-full text-sm font-medium transition-colors
              ${activeSectionId === "all"
                ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                : "bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-zinc-700"
              }
            `}
          >
            {msg("Todas las mesas")}
          </button>
          {sections.map(section => (
            <button
              key={section.id}
              onClick={() => setActiveSectionId(section.id)}
              className={`
                px-4 py-2 rounded-full text-sm font-medium transition-colors
                ${activeSectionId === section.id
                  ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                  : "bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-zinc-700"
                }
              `}
            >
              {section.name}
            </button>
          ))}
          {(tablesBySection.get('uncategorized')?.length || 0) > 0 && sections.length > 0 && (
            <button
              onClick={() => setActiveSectionId("uncategorized")}
              className={`
               px-4 py-2 rounded-full text-sm font-medium transition-colors
               ${activeSectionId === "uncategorized"
                  ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                  : "bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-zinc-700"
                }
             `}
            >
              {msg("Otras")}
            </button>
          )}
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-4 pb-20">
        {activeSectionId === "all" ? (
          <div className="flex flex-col gap-6">
            {sections.map(section => {
              const sectionTables = tablesBySection.get(section.id) || []
              if (sectionTables.length === 0) return null
              return (
                <SectionGrid
                  key={section.id}
                title={section.name}
                tables={sectionTables}
                onTableClick={onTableClick}
                sessionsByTableId={sessionsByTableId}
                tableStatsById={tableStats}
                linkedTableToPrimaryMap={linkedTableToPrimaryMap}
              />
            )
          })}
          {(tablesBySection.get('uncategorized')?.length || 0) > 0 && (
            <SectionGrid
              title={sections.length > 0 ? msg("Otras") : msg("Todas las mesas")}
              tables={tablesBySection.get('uncategorized') || []}
              onTableClick={onTableClick}
              sessionsByTableId={sessionsByTableId}
              tableStatsById={tableStats}
              linkedTableToPrimaryMap={linkedTableToPrimaryMap}
            />
          )}
        </div>
      ) : (
          <div className="mt-2">
            <SectionGrid
              title={
                activeSectionId === 'uncategorized'
                  ? msg("Otras")
                  : sections.find(s => s.id === activeSectionId)?.name || ''
              }
              tables={tablesBySection.get(activeSectionId) || []}
              onTableClick={onTableClick}
              sessionsByTableId={sessionsByTableId}
              tableStatsById={tableStats}
              linkedTableToPrimaryMap={linkedTableToPrimaryMap}
            />
          </div>
        )}
      </div>
    </div>
  )
}

interface SectionGridProps {
  title: string
  tables: RestaurantTable[]
  onTableClick: (id: string, number: string) => void
  sessionsByTableId: Map<string, ConvexSessionData>
  tableStatsById: RegisterGridTableStats
  linkedTableToPrimaryMap: Map<string, string>
}

const SectionGrid = memo(function SectionGrid({
  title,
  tables,
  onTableClick,
  sessionsByTableId,
  tableStatsById,
  linkedTableToPrimaryMap
}: SectionGridProps) {
  const t = useTranslations("register")
  const [pressedTableId, setPressedTableId] = useState<string | null>(null)
  const pressedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const now = Date.now()

  useEffect(() => {
    return () => {
      if (pressedResetTimerRef.current) {
        clearTimeout(pressedResetTimerRef.current)
      }
    }
  }, [])

  const handleTablePress = (tableId: string, tableNumber: string) => {
    setPressedTableId(tableId)
    if (pressedResetTimerRef.current) {
      clearTimeout(pressedResetTimerRef.current)
    }
    pressedResetTimerRef.current = setTimeout(() => {
      setPressedTableId((prev) => (prev === tableId ? null : prev))
    }, 260)
    onTableClick(tableId, tableNumber)
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider ml-1">
        {title}
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {tables.map(table => {
          const session = sessionsByTableId.get(table._id)
          const stats = tableStatsById[table._id]
          const activeOrdersCount = stats?.activeOrdersCount ?? 0
          const unpaidTotal = stats?.unpaidTotal ?? 0
          const isOccupied = !!session || activeOrdersCount > 0

          // Check if this table is linked to a primary table
          const linkedToPrimaryTable = linkedTableToPrimaryMap.get(table._id)
          const isLinkedTable = !!linkedToPrimaryTable

          // Check if this is a primary session with linked tables
          const hasLinkedTables = session?.isPrimary && (session?.linkedTableCount ?? 0) > 0
          const sessionUnpaidAmount = session
            ? Math.max(0, (session.totalAmount ?? 0) - (session.paidAmount ?? 0))
            : null
          const displayAmount = sessionUnpaidAmount ?? unpaidTotal

          return (
            <button
              key={table._id}
              onClick={() => handleTablePress(table._id, table.table_number)}
              aria-pressed={pressedTableId === table._id}
              className={`
                relative flex flex-col items-start p-3 rounded-xl border-2 transition duration-150
                ${isOccupied
                  ? 'bg-gray-100 dark:bg-zinc-800 border-gray-300 dark:border-zinc-600 shadow-sm'
                  : 'bg-white dark:bg-zinc-900 border-transparent shadow-sm hover:border-gray-200 dark:hover:border-zinc-800'
                }
                ${pressedTableId === table._id
                  ? 'ring-2 ring-orange-400/70 dark:ring-orange-500/60 scale-[0.99] shadow-md'
                  : ''
                }
              `}
            >
              {/* Linked tables badge - top right for primary sessions */}
              {hasLinkedTables && (
                <div className="absolute -top-1 -right-1 bg-purple-500 text-white rounded-full w-5 h-5 flex items-center justify-center shadow-md z-10" title={t("linkedTables.count", { count: session?.linkedTableCount ?? 0 })}>
                  <Link2 className="h-3 w-3" />
                </div>
              )}

              {/* Header: Number & Status Indicator */}
              <div className="flex items-center justify-between w-full mb-2">
                <span className="text-lg font-bold text-gray-900 dark:text-white">
                  {table.table_number}
                </span>
                <div className={`w-2 h-2 rounded-full ${isOccupied ? 'bg-blue-500' : 'bg-green-500'}`} />
              </div>

              {/* Content: Session Info or Empty State */}
              {isOccupied ? (
                <div className="w-full space-y-2">
                  {/* Amount / Unpaid */}
                  {displayAmount > 0 && (
                    <div className="text-md font-semibold text-gray-900 dark:text-white">
                      {formatCurrency(displayAmount)}
                    </div>
                  )}

                  {/* Linked to primary table indicator */}
                  {isLinkedTable && (
                    <div className="text-xs text-purple-600 dark:text-purple-400 font-medium flex items-center gap-1">
                      <Link2 className="w-3 h-3" />
                      <span>→ {t("table.label", { number: linkedToPrimaryTable })}</span>
                    </div>
                  )}

                  {/* Meta Row: Guests & Time */}
                  <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                    <div className="flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      <span>{session?.memberCount || table.capacity || '-'}</span>
                    </div>
                    {session && !isLinkedTable && (
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{formatSessionDuration(Math.floor((now - session.startedAt) / 60000))}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="w-full mt-1">
                  <span className="text-xs text-gray-400 dark:text-zinc-600 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    {t("table.capacity", { count: table.capacity })}
                  </span>
                </div>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
})
