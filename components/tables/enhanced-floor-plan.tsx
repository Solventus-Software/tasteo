"use client"

import { msg } from "@/lib/i18n/msg"
import { useTranslations } from "next-intl"
import React, { useState, useRef, useCallback, useEffect, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Move, ChevronLeft, ChevronRight, Link2, Clock } from "lucide-react"
import type { Order, LightweightOrder } from "@/components/pos/types"
import type { RegisterGridTableStats } from "@/lib/hooks/use-tables"
import { formatCurrency } from "@/lib/utils/currency"
import { formatSessionDuration } from "@/lib/utils/format-duration"
import type { Table } from "./types"

interface FloorPlanSection {
  id: string
  name: string
}

interface LinkedTableInfo {
  _id: string
  tableNumber: string
}

interface SessionData {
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
  linkedTables?: LinkedTableInfo[]
  linkedTableCount?: number
}

type TableLayout = {
  x: number
  y: number
  shape: "rectangle" | "diamond" | "circle"
}

interface EnhancedFloorPlanProps {
  tables: Table[]
  selectedTable: Table | null
  onTableSelect: (table: Table) => void
  onTableMove: (tableId: string, x: number, y: number) => void
  isMoveMode?: boolean
  onToggleMoveMode?: () => void
  ordersData?: (Order | LightweightOrder)[]
  showControls?: boolean
  sections?: FloorPlanSection[] // Optional sections prop
  activeSessions?: SessionData[] // Optional active sessions data
  tableStatsById?: RegisterGridTableStats
  onDragStart?: () => void // Called when drag starts
  onDragEnd?: () => void // Called when drag ends
}

const EMPTY_ORDERS_DATA: (Order | LightweightOrder)[] = []
const EMPTY_SECTIONS: FloorPlanSection[] = []
const EMPTY_ACTIVE_SESSIONS: SessionData[] = []

// Grid configuration
const GRID_SIZE = 50 // pixels

// Snap position to grid
const snapToGrid = (value: number): number => {
  return Math.round(value / GRID_SIZE) * GRID_SIZE
}

// Determine table shape based on table number pattern (legacy fallback)
const getTableShapeFallback = (tableNumber: string): "rectangle" | "diamond" | "circle" => {
  if (tableNumber.startsWith("B")) return "circle"
  if (tableNumber.match(/^2\d$/)) return "diamond"
  return "rectangle"
}

// Get table shape from explicit field, falling back to regex heuristic for legacy tables
const getTableShape = (table: Table): "rectangle" | "diamond" | "circle" => {
  const shape = table.shape as "rectangle" | "diamond" | "circle" | undefined
  if (shape === "rectangle" || shape === "diamond" || shape === "circle") return shape
  return getTableShapeFallback(table.table_number)
}

// Get table dimensions based on shape (in pixels)
const getTableDimensions = (shape: "rectangle" | "diamond" | "circle"): { width: number; height: number } => {
  switch (shape) {
    case "rectangle":
      return { width: 96, height: 96 } // w-24 h-24
    case "diamond":
      return { width: 88, height: 88 } // w-22 h-22
    case "circle":
      return { width: 88, height: 88 } // w-22 h-22
  }
}

// Check if two tables would collide with minimum spacing
const checkCollision = (
  x1: number,
  y1: number,
  shape1: "rectangle" | "diamond" | "circle",
  x2: number,
  y2: number,
  shape2: "rectangle" | "diamond" | "circle"
): boolean => {
  const dims1 = getTableDimensions(shape1)
  const dims2 = getTableDimensions(shape2)

  // Minimum spacing: quarter table size (average of both tables' larger dimension, divided by 8 for each side)
  const avgMaxDim = (Math.max(dims1.width, dims1.height) + Math.max(dims2.width, dims2.height)) / 2
  const spacingPerSide = avgMaxDim / 8 // Eighth of average table size on each side = quarter table size gap total

  // Calculate bounding boxes with minimum spacing buffer
  const halfWidth1 = dims1.width / 2 + spacingPerSide
  const halfHeight1 = dims1.height / 2 + spacingPerSide
  const halfWidth2 = dims2.width / 2 + spacingPerSide
  const halfHeight2 = dims2.height / 2 + spacingPerSide

  // Check if bounding boxes overlap
  return !(
    x1 + halfWidth1 < x2 - halfWidth2 ||
    x1 - halfWidth1 > x2 + halfWidth2 ||
    y1 + halfHeight1 < y2 - halfHeight2 ||
    y1 - halfHeight1 > y2 + halfHeight2
  )
}

function calculateOrderRemainingAmount(order: Order | LightweightOrder): number {
  if (order.payment_status === "paid") return 0

  const orderTotal = Math.max(0, order.total_amount ?? 0)
  const rawDiscount =
    "discount_amount" in order && typeof order.discount_amount === "number"
      ? order.discount_amount
      : 0
  const discountAmount = Math.max(0, Math.min(rawDiscount, orderTotal))
  const effectiveOrderTotal = Math.max(0, orderTotal - discountAmount)

  if (orderTotal <= 0) {
    return effectiveOrderTotal
  }

  const paidBaseAmount =
    "paid_amount" in order && typeof order.paid_amount === "number"
      ? Math.max(0, order.paid_amount)
      : 0
  const effectivePaidAmount = Math.round(
    (Math.min(orderTotal, paidBaseAmount) / orderTotal) * effectiveOrderTotal
  )

  return Math.max(0, effectiveOrderTotal - effectivePaidAmount)
}

export function EnhancedFloorPlan({
  tables,
  selectedTable,
  onTableSelect,
  onTableMove,
  isMoveMode = false,
  onToggleMoveMode,
  ordersData = EMPTY_ORDERS_DATA,
  showControls = true,
  sections = EMPTY_SECTIONS,
  activeSessions = EMPTY_ACTIVE_SESSIONS,
  tableStatsById,
  onDragStart,
  onDragEnd,
}: EnhancedFloorPlanProps) {
  const t = useTranslations('tables.floorPlan')
  const [isDragging, setIsDragging] = useState(false)
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0)
  const [touchStart, setTouchStart] = useState<number | null>(null)
  const [touchEnd, setTouchEnd] = useState<number | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const sectionContainerRef = useRef<HTMLDivElement>(null)
  const draggedElementRef = useRef<HTMLDivElement | null>(null)
  const shakeResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dragDataRef = useRef<{
    tableId: string
    startX: number
    startY: number
    offsetX: number
    offsetY: number
    originalX: number
    originalY: number
  } | null>(null)

  // Real-time timer updates

  // Use provided sections or default sections (memoized to prevent dependency issues)
  const availableSections = useMemo(() => {
    return sections && sections.length > 0
      ? sections
      : [{ id: "default", name: t('defaultSection') }]
  }, [sections, t])

  // Create session lookup map for quick access
  const sessionsByTableId = useMemo(() => {
    const map = new Map<string, SessionData>()
    activeSessions.forEach((session) => {
      map.set(session.tableId, session)
    })
    return map
  }, [activeSessions])

  const tableNumberById = useMemo(() => {
    const map = new Map<string, string>()
    for (const table of tables) {
      map.set(table._id, table.table_number)
    }
    return map
  }, [tables])

  // Create a map of linked table IDs to their primary table number
  // This helps display "Linked to Table X" on placeholder sessions
  const linkedTableToPrimaryMap = useMemo(() => {
    const map = new Map<string, string>() // tableId -> primaryTableNumber
    activeSessions.forEach((session) => {
      if (session.isPrimary && session.linkedTables && session.linkedTables.length > 0) {
        const primaryTableNumber = tableNumberById.get(session.tableId)
        if (primaryTableNumber) {
          session.linkedTables.forEach((lt) => {
            map.set(lt._id, primaryTableNumber)
          })
        }
      }
    })
    return map
  }, [activeSessions, tableNumberById])

  // Get current section
  const currentSection = availableSections[currentSectionIndex] || availableSections[0]

  // Precompute table stats in one pass so each rendered table reads O(1) data.
  const derivedTableStatsById = useMemo(() => {
    if (tableStatsById) return tableStatsById

    const map = new Map<string, { activeOrdersCount: number; unpaidTotal: number }>()
    for (const order of ordersData) {
      const tableId = order.table_id
      if (!tableId) continue
      if (order.status === "cancelled" || order.status === "pending") continue

      const prev = map.get(tableId) ?? { activeOrdersCount: 0, unpaidTotal: 0 }
      prev.activeOrdersCount += 1
      prev.unpaidTotal += calculateOrderRemainingAmount(order)
      map.set(tableId, prev)
    }
    return Object.fromEntries(map) as RegisterGridTableStats
  }, [ordersData, tableStatsById])

  // Group tables by section
  const tablesBySection = useMemo(() => {
    const sectionsMap: { [key: string]: Table[] } = {}
    availableSections.forEach((section) => {
      sectionsMap[section.id] = []
    })
    sectionsMap["other"] = []

    tables.forEach((table) => {
      // First try to use section_id if available
      if (table.section_id && sectionsMap[table.section_id]) {
        sectionsMap[table.section_id].push(table)
        return
      }

      // Fallback: assign to first section or "other"
      if (availableSections.length > 0) {
        sectionsMap[availableSections[0].id].push(table)
      } else {
        sectionsMap["other"].push(table)
      }
    })

    return sectionsMap
  }, [tables, availableSections])

  // Get tables for current section
  const currentSectionTables = useMemo(() => {
    return tablesBySection[currentSection.id] || []
  }, [tablesBySection, currentSection.id])

  // Precompute section table geometry once to avoid repeated O(n) lookups during drag.
  const tableLayoutById = useMemo(() => {
    const map = new Map<string, TableLayout>()
    currentSectionTables.forEach((table, index) => {
      const defaultX = index % 10 * 100 + 50
      const defaultY = Math.floor(index / 10) * 100 + 50
      map.set(table._id, {
        x: table.position_x ?? defaultX,
        y: table.position_y ?? defaultY,
        shape: getTableShape(table),
      })
    })
    return map
  }, [currentSectionTables])

  // Swipe handlers
  const minSwipeDistance = 50

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null)
    setTouchStart(e.targetTouches[0].clientX)
  }

  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX)
  }

  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return
    const distance = touchStart - touchEnd
    const isLeftSwipe = distance > minSwipeDistance
    const isRightSwipe = distance < -minSwipeDistance

    if (isLeftSwipe && currentSectionIndex < availableSections.length - 1) {
      setCurrentSectionIndex((prev) => prev + 1)
    }
    if (isRightSwipe && currentSectionIndex > 0) {
      setCurrentSectionIndex((prev) => prev - 1)
    }
  }

  // Keyboard navigation — use refs so the listener is registered once
  const sectionIndexRef = useRef(currentSectionIndex)
  const sectionCountRef = useRef(availableSections.length)
  sectionIndexRef.current = currentSectionIndex
  sectionCountRef.current = availableSections.length

  useEffect(() => {
    return () => {
      if (shakeResetTimerRef.current) {
        clearTimeout(shakeResetTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && sectionIndexRef.current > 0) {
        setCurrentSectionIndex((prev) => prev - 1)
      } else if (e.key === "ArrowRight" && sectionIndexRef.current < sectionCountRef.current - 1) {
        setCurrentSectionIndex((prev) => prev + 1)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  const handleMouseDown = useCallback(
    (e: React.MouseEvent, table: Table) => {
      if (!isMoveMode) {
        onTableSelect(table)
        return
      }

      e.preventDefault()
      e.stopPropagation()

      const containerRect = sectionContainerRef.current?.getBoundingClientRect()
      if (!containerRect) return

      const target = e.currentTarget as HTMLDivElement
      draggedElementRef.current = target

      const tableLayout = tableLayoutById.get(table._id)
      const tableX = tableLayout?.x ?? 50
      const tableY = tableLayout?.y ?? 50

      dragDataRef.current = {
        tableId: table._id,
        startX: e.clientX,
        startY: e.clientY,
        offsetX: e.clientX - containerRect.left - tableX,
        offsetY: e.clientY - containerRect.top - tableY,
        originalX: tableX,
        originalY: tableY,
      }

      setIsDragging(true)
      onDragStart?.() // Notify parent that drag started

      target.style.zIndex = "9999"
      target.style.transform = "translate(-50%, -50%) scale(1.1)"
      target.style.filter = "drop-shadow(0 10px 20px rgba(0,0,0,0.3))"
    },
    [isMoveMode, onTableSelect, onDragStart, tableLayoutById]
  )

  const handleMouseMove = useCallback(
    (clientX: number, clientY: number) => {
      if (!isDragging || !dragDataRef.current || !sectionContainerRef.current || !draggedElementRef.current) return

      const containerRect = sectionContainerRef.current.getBoundingClientRect()
      const dragData = dragDataRef.current

      const newX = clientX - containerRect.left - dragData.offsetX
      const newY = clientY - containerRect.top - dragData.offsetY

      // Allow movement within section bounds
      const clampedX = Math.max(0, Math.min(newX, containerRect.width - 64))
      const clampedY = Math.max(0, Math.min(newY, containerRect.height - 64))

      // Show preview of snapped position
      const snappedX = snapToGrid(clampedX)
      const snappedY = snapToGrid(clampedY)

      // Check for collision at snapped position
      const movingTable = tableLayoutById.get(dragData.tableId)
      let wouldCollide = false

      if (movingTable) {
        const movingShape = movingTable.shape

        for (const [tableId, tableLayout] of tableLayoutById) {
          if (tableId === dragData.tableId) continue

          if (checkCollision(snappedX, snappedY, movingShape, tableLayout.x, tableLayout.y, tableLayout.shape)) {
            wouldCollide = true
            break
          }
        }
      }

      // Use actual position while dragging for smooth movement
      draggedElementRef.current.style.left = `${clampedX}px`
      draggedElementRef.current.style.top = `${clampedY}px`

      // Visual feedback based on collision and snap position
      const offsetX = snappedX - clampedX
      const offsetY = snappedY - clampedY

      if (wouldCollide) {
        // Red shadow to indicate collision
        draggedElementRef.current.style.filter = "drop-shadow(0 0 20px rgba(239, 68, 68, 0.6)) drop-shadow(0 10px 20px rgba(0,0,0,0.3))"
      } else if (Math.abs(offsetX) > 1 || Math.abs(offsetY) > 1) {
        // Blue shadow to show snap direction
        draggedElementRef.current.style.filter = `drop-shadow(${offsetX}px ${offsetY}px 10px rgba(59, 130, 246, 0.5)) drop-shadow(0 10px 20px rgba(0,0,0,0.3))`
      } else {
        // Normal shadow
        draggedElementRef.current.style.filter = "drop-shadow(0 10px 20px rgba(0,0,0,0.3))"
      }
    },
    [isDragging, tableLayoutById]
  )

  const handleMouseUp = useCallback(() => {
    if (!isDragging || !dragDataRef.current || !draggedElementRef.current) {
      // Force cleanup even if state is inconsistent
      setIsDragging(false)
      draggedElementRef.current = null
      dragDataRef.current = null
      return
    }

    try {
      const dragData = dragDataRef.current
      const element = draggedElementRef.current

      const rawX = parseFloat(element.style.left) || dragData.originalX
      const rawY = parseFloat(element.style.top) || dragData.originalY

      // Snap to grid
      const finalX = snapToGrid(rawX)
      const finalY = snapToGrid(rawY)

      // Get the table being moved
      const movingTable = tableLayoutById.get(dragData.tableId)
      if (!movingTable) {
        throw new Error("Moving table not found")
      }

      const movingShape = movingTable.shape

      // Check for collisions with other tables
      let hasCollision = false
      for (const [tableId, tableLayout] of tableLayoutById) {
        if (tableId === dragData.tableId) continue // Skip self

        if (checkCollision(finalX, finalY, movingShape, tableLayout.x, tableLayout.y, tableLayout.shape)) {
          hasCollision = true
          break
        }
      }

      // Reset to original position if collision detected
      if (hasCollision) {
        element.style.left = `${dragData.originalX}px`
        element.style.top = `${dragData.originalY}px`
        element.style.zIndex = ""
        element.style.transform = "translate(-50%, -50%)"
        element.style.filter = ""

        // Visual feedback for collision
        element.style.animation = "shake 0.3s"
        if (shakeResetTimerRef.current) {
          clearTimeout(shakeResetTimerRef.current)
        }
        shakeResetTimerRef.current = setTimeout(() => {
          if (element) element.style.animation = ""
        }, 300)
      } else {
        // No collision, update position
        element.style.left = `${finalX}px`
        element.style.top = `${finalY}px`
        element.style.zIndex = ""
        element.style.transform = "translate(-50%, -50%)"
        element.style.filter = ""

        onTableMove(dragData.tableId, finalX, finalY)
      }
    } catch (error) {
      console.error("Error during mouseup:", error)
      // Reset to original position on error
      if (dragDataRef.current && draggedElementRef.current) {
        const element = draggedElementRef.current
        const dragData = dragDataRef.current
        element.style.left = `${dragData.originalX}px`
        element.style.top = `${dragData.originalY}px`
        element.style.zIndex = ""
        element.style.transform = "translate(-50%, -50%)"
        element.style.filter = ""
      }
    } finally {
      // Always cleanup
      setIsDragging(false)
      onDragEnd?.() // Notify parent that drag ended
      draggedElementRef.current = null
      dragDataRef.current = null
    }
  }, [isDragging, onTableMove, onDragEnd, tableLayoutById])

  useEffect(() => {
    if (isDragging) {
      let rafId: number | null = null
      let pendingClientX = 0
      let pendingClientY = 0

      const handleMove = (e: MouseEvent) => {
        e.preventDefault()
        pendingClientX = e.clientX
        pendingClientY = e.clientY

        if (rafId !== null) return
        rafId = requestAnimationFrame(() => {
          rafId = null
          handleMouseMove(pendingClientX, pendingClientY)
        })
      }

      const handleUp = () => {
        handleMouseUp()
      }

      const handleEscape = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          // Cancel drag and reset to original position
          if (dragDataRef.current && draggedElementRef.current) {
            const element = draggedElementRef.current
            element.style.left = `${dragDataRef.current.originalX}px`
            element.style.top = `${dragDataRef.current.originalY}px`
            element.style.zIndex = ""
            element.style.transform = "translate(-50%, -50%)"
            element.style.filter = ""
          }
          setIsDragging(false)
          onDragEnd?.() // Notify parent that drag ended
          draggedElementRef.current = null
          dragDataRef.current = null
        }
      }

      document.addEventListener("mousemove", handleMove, { passive: false })
      document.addEventListener("mouseup", handleUp, { passive: false })
      document.addEventListener("keydown", handleEscape)
      // Add touchend and touchcancel for touch devices
      document.addEventListener("touchend", handleUp, { passive: true })
      document.addEventListener("touchcancel", handleUp, { passive: true })
      document.body.style.cursor = "grabbing"
      document.body.style.userSelect = "none"

      return () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId)
        }
        document.removeEventListener("mousemove", handleMove)
        document.removeEventListener("mouseup", handleUp)
        document.removeEventListener("keydown", handleEscape)
        document.removeEventListener("touchend", handleUp)
        document.removeEventListener("touchcancel", handleUp)
        document.body.style.cursor = ""
        document.body.style.userSelect = ""
      }
    }
  }, [isDragging, handleMouseMove, handleMouseUp, onDragEnd])

  useEffect(() => {
    if (!isMoveMode) {
      setIsDragging(false)
      draggedElementRef.current = null
      dragDataRef.current = null
    }
  }, [isMoveMode])

  const goToPreviousSection = () => {
    if (currentSectionIndex > 0) {
      setCurrentSectionIndex((prev) => prev - 1)
    }
  }

  const goToNextSection = () => {
    if (currentSectionIndex < availableSections.length - 1) {
      setCurrentSectionIndex((prev) => prev + 1)
    }
  }

  return (
    <div className="relative h-full flex flex-col bg-gray-50 dark:bg-card">
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translate(-50%, -50%) translateX(0); }
          25% { transform: translate(-50%, -50%) translateX(-10px); }
          75% { transform: translate(-50%, -50%) translateX(10px); }
        }
      `}</style>

      {/* Move Mode Control - Top Right */}
      {showControls && onToggleMoveMode && (
        <div className="absolute top-4 right-4 z-20">
          <Button
            variant={isMoveMode ? "default" : "outline"}
            size="md"
            onClick={onToggleMoveMode}
            className={`flex items-center gap-2 ${isMoveMode ? "bg-tasteo-gradient-primary text-white" : ""}`}
          >
            <Move className="h-4 w-4" />
            {isMoveMode ? t('exitMove') : t('moveTables')}
          </Button>
        </div>
      )}

      {/* Section Tabs */}
      {availableSections.length > 1 && (
        <div className="flex-none overflow-x-auto border-b border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center gap-2 p-2 px-4 min-w-max">
            {availableSections.map((section, index) => (
              <button
                key={section.id}
                onClick={() => setCurrentSectionIndex(index)}
                className={`
                  px-4 py-2 rounded-full text-sm font-medium transition-colors
                  ${index === currentSectionIndex
                    ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                    : "bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-zinc-700"
                  }
                `}
              >
                {section.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Floor Plan Container - One Section at a Time */}
      <div
        ref={containerRef}
        className="flex-1 relative overflow-auto bg-gray-50 dark:bg-card"
        style={{
          cursor: isMoveMode ? "crosshair" : "default",
          userSelect: "none",
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div
          ref={sectionContainerRef}
          className="relative w-full h-full origin-top-left transition-transform duration-200"
          style={{
            minHeight: "600px",
          }}
        >
          {/* Grid background - full width and height of container */}
          <div
            className={`absolute inset-0 transition-opacity duration-200 text-gray-400 dark:text-gray-600 z-0 ${
              isMoveMode 
                ? 'opacity-30 dark:opacity-50' 
                : 'opacity-5 dark:opacity-20'
            }`}
            style={{
              backgroundImage: `
                linear-gradient(to right, currentColor 1px, transparent 1px),
                linear-gradient(to bottom, currentColor 1px, transparent 1px)
              `,
              backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
            }}
          />

          {/* Left Arrow - Desktop only */}
          {showControls && currentSectionIndex > 0 && (
            <button
              onClick={goToPreviousSection}
              className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-10 h-10 bg-white/90 dark:bg-[hsl(var(--color-card))]/90 hover:bg-white dark:hover:bg-[hsl(var(--color-card))] rounded-full shadow-lg border border-gray-200 dark:border-[hsl(var(--color-border))] transition hover:scale-110"
              aria-label={msg("Sección anterior")}
            >
              <ChevronLeft className="h-5 w-5 text-gray-700 dark:text-foreground" />
            </button>
          )}

          {/* Right Arrow - Desktop only */}
          {showControls && currentSectionIndex < availableSections.length - 1 && (
            <button
              onClick={goToNextSection}
              className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-10 h-10 bg-white/90 dark:bg-[hsl(var(--color-card))]/90 hover:bg-white dark:hover:bg-[hsl(var(--color-card))] rounded-full shadow-lg border border-gray-200 dark:border-[hsl(var(--color-border))] transition hover:scale-110"
              aria-label={msg("Sección siguiente")}
            >
              <ChevronRight className="h-5 w-5 text-gray-700 dark:text-foreground" />
            </button>
          )}

          {/* Tables for Current Section */}
          {currentSectionTables.map((table) => {
            const tableStats = derivedTableStatsById[table._id]
            const activeOrdersCount = tableStats?.activeOrdersCount ?? 0
            const unpaidTotal = tableStats?.unpaidTotal ?? 0
            // Table is occupied if there are active (non-completed) orders
            const isOccupied = activeOrdersCount > 0
            const isSelected = selectedTable && selectedTable._id === table._id
            const shape = getTableShape(table)

            // Get session data for this table
            const activeSession = sessionsByTableId.get(table._id)

            // Check if this table is linked to a primary table
            const linkedToPrimaryTable = linkedTableToPrimaryMap.get(table._id)
            const isLinkedTable = !!linkedToPrimaryTable

            // Check if this is a primary session with linked tables
            const hasLinkedTables = activeSession?.isPrimary && (activeSession?.linkedTableCount ?? 0) > 0
            const summary = activeSession?.ordersSummary
            const sessionUnpaidAmount = summary
              ? Math.max(0, summary.unpaidAmount ?? (summary.totalAmount ?? 0) - (summary.paidAmount ?? 0))
              : null
            const displayAmount = sessionUnpaidAmount ?? unpaidTotal

            const tableLayout = tableLayoutById.get(table._id)
            const posX = tableLayout?.x ?? 50
            const posY = tableLayout?.y ?? 50

            return (
              <div
                key={table._id}
                className={`absolute z-20 ${
                  isSelected ? "ring-2 ring-primary ring-offset-2" : ""
                } ${isMoveMode ? "cursor-move" : "cursor-pointer"}`}
                style={{
                  left: `${posX}px`,
                  top: `${posY}px`,
                  transform: "translate(-50%, -50%)",
                  pointerEvents: isDragging ? "none" : "auto",
                  transition: isDragging ? "none" : "all 0.2s ease",
                }}
                onMouseDown={(e) => handleMouseDown(e, table)}
              >
                {/* Rectangle Tables */}
                {shape === "rectangle" && (
                  <div className="relative">
                    {/* Member count badge - top right */}
                    {activeSession && activeSession.activeMemberCount > 0 && (
                      <div className="absolute -top-1 -right-1 bg-blue-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-md z-10">
                        {activeSession.activeMemberCount}
                      </div>
                    )}

                    {/* Linked tables badge - top left for primary sessions */}
                    {hasLinkedTables && (
                      <div className="absolute -top-1 -left-1 bg-purple-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-md z-10" title={t('linkedTables', { count: activeSession?.linkedTableCount ?? 0 })}>
                        <Link2 className="h-3.5 w-3.5" />
                      </div>
                    )}

                    <div
                      className={`
                        w-24 h-24 rounded-lg border-2 flex flex-col items-center justify-center
                        transition shadow-sm relative bg-white
                        ${
                          isOccupied
                            ? "bg-gray-200 dark:bg-[hsl(0_2%_16%)] border-gray-400 dark:border-[hsl(var(--color-border))]"
                            : "dark:bg-[hsl(0_2%_13%)] border-gray-300 dark:border-[hsl(var(--color-border))] hover:border-gray-400 dark:hover:border-[hsl(var(--color-border))]"
                        }
                      `}
                    >
                      <div className="text-xl font-bold text-gray-900 dark:text-foreground">{table.table_number}</div>
                      {displayAmount > 0 ? (
                        <div className="text-xs font-semibold text-red-600 mt-1">
                          {formatCurrency(displayAmount)}
                        </div>
                      ) : null}

                      {/* Session code - minimal display */}
                      {activeSession && !isLinkedTable && (
                        <div className="text-[9px] text-gray-500 dark:text-muted-foreground mt-1 font-mono">
                          #{activeSession.sessionCode}
                        </div>
                      )}

                      {/* Session duration */}
                      {activeSession && !isLinkedTable && (
                        <div className="flex items-center gap-0.5 text-[9px] text-gray-500 dark:text-muted-foreground mt-0.5">
                          <Clock className="h-2.5 w-2.5" />
                          <span>{formatSessionDuration(activeSession.duration)}</span>
                        </div>
                      )}

                      {/* Linked to primary table indicator */}
                      {isLinkedTable && (
                        <div className="text-[9px] text-purple-600 dark:text-purple-400 mt-1 font-medium flex items-center gap-0.5">
                          <Link2 className="h-2.5 w-2.5" />
                          →{linkedToPrimaryTable}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Diamond Tables */}
                {shape === "diamond" && (
                  <div className="relative">
                    {/* Member count badge - top right */}
                    {activeSession && activeSession.activeMemberCount > 0 && (
                      <div className="absolute -top-1 -right-1 bg-blue-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-md z-10">
                        {activeSession.activeMemberCount}
                      </div>
                    )}

                    {/* Linked tables badge - top left for primary sessions */}
                    {hasLinkedTables && (
                      <div className="absolute -top-1 -left-1 bg-purple-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-md z-10" title={t('linkedTables', { count: activeSession?.linkedTableCount ?? 0 })}>
                        <Link2 className="h-3.5 w-3.5" />
                      </div>
                    )}

                    <div
                      className={`
                        w-22 h-22 rounded-lg border-2 rotate-45
                        transition shadow-sm relative z-10 bg-white
                        ${
                          isOccupied
                            ? "bg-gray-200 dark:bg-[hsl(0_2%_16%)] border-gray-400 dark:border-[hsl(var(--color-border))]"
                            : "dark:bg-[hsl(0_2%_13%)] border-gray-300 dark:border-[hsl(var(--color-border))] hover:border-gray-400 dark:hover:border-[hsl(var(--color-border))]"
                        }
                      `}
                    >
                      <div className="-rotate-45 flex flex-col items-center justify-center w-full h-full">
                        <div className="text-base font-bold text-gray-900 dark:text-foreground">{table.table_number}</div>
                        {displayAmount > 0 ? (
                          <div className="text-xs font-semibold text-red-600 mt-0.5">
                            {formatCurrency(displayAmount)}
                          </div>
                        ) : null}

                        {/* Session code - minimal display */}
                        {activeSession && !isLinkedTable && (
                          <div className="text-[9px] text-gray-500 dark:text-muted-foreground mt-0.5 font-mono">
                            #{activeSession.sessionCode}
                          </div>
                        )}

                        {/* Session duration */}
                        {activeSession && !isLinkedTable && (
                          <div className="flex items-center gap-0.5 text-[8px] text-gray-500 dark:text-muted-foreground mt-0.5">
                            <Clock className="h-2 w-2" />
                            <span>{formatSessionDuration(activeSession.duration)}</span>
                          </div>
                        )}

                        {/* Linked to primary table indicator */}
                        {isLinkedTable && (
                          <div className="text-[8px] text-purple-600 dark:text-purple-400 mt-0.5 font-medium flex items-center gap-0.5">
                            <Link2 className="h-2 w-2" />
                            →{linkedToPrimaryTable}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Circular Tables */}
                {shape === "circle" && (
                  <div className="relative">
                    {/* Member count badge - top right */}
                    {activeSession && activeSession.activeMemberCount > 0 && (
                      <div className="absolute -top-1 -right-1 bg-blue-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px] font-bold shadow-md z-10">
                        {activeSession.activeMemberCount}
                      </div>
                    )}

                    {/* Linked tables badge - top left for primary sessions */}
                    {hasLinkedTables && (
                      <div className="absolute -top-1 -left-1 bg-purple-500 text-white rounded-full w-5 h-5 flex items-center justify-center shadow-md z-10" title={t('linkedTables', { count: activeSession?.linkedTableCount ?? 0 })}>
                        <Link2 className="h-3 w-3" />
                      </div>
                    )}

                    <div
                      className={`
                        w-22 h-22 rounded-full border-2 flex flex-col items-center justify-center
                        transition shadow-sm relative z-10 bg-white
                        ${
                          isOccupied
                            ? "bg-gray-200 dark:bg-[hsl(0_2%_16%)] border-gray-400 dark:border-[hsl(var(--color-border))]"
                            : "dark:bg-[hsl(0_2%_13%)] border-gray-300 dark:border-[hsl(var(--color-border))] hover:border-gray-400 dark:hover:border-[hsl(var(--color-border))]"
                        }
                      `}
                    >
                      <div className="text-lg font-bold text-gray-900 dark:text-foreground">{table.table_number}</div>
                      {displayAmount > 0 ? (
                        <div className="text-[10px] font-semibold text-red-600 mt-0.5">
                          {formatCurrency(displayAmount)}
                        </div>
                      ) : null}

                      {/* Session code - minimal display */}
                      {activeSession && !isLinkedTable && (
                        <div className="text-[8px] text-gray-500 dark:text-muted-foreground mt-0.5 font-mono">
                          #{activeSession.sessionCode}
                        </div>
                      )}

                      {/* Session duration */}
                      {activeSession && !isLinkedTable && (
                        <div className="flex items-center gap-0.5 text-[8px] text-gray-500 dark:text-muted-foreground mt-0.5">
                          <Clock className="h-2 w-2" />
                          <span>{formatSessionDuration(activeSession.duration)}</span>
                        </div>
                      )}

                      {/* Linked to primary table indicator */}
                      {isLinkedTable && (
                        <div className="text-[8px] text-purple-600 dark:text-purple-400 mt-0.5 font-medium flex items-center gap-0.5">
                          <Link2 className="h-2 w-2" />
                          →{linkedToPrimaryTable}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

      </div>
    </div>
  )
}
