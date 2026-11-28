"use client"

import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import {
  Plus,
  Loader2,
  QrCode,
  Move
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { toast } from "sonner"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useTablesConvex,
  useSectionsConvex,
  useCreateTableConvex,
  useUpdateTableConvex,
  useUpdateTableStatusConvex,
  useUpdateTablePositionConvex,
  useDeleteTableConvex
} from "@/lib/hooks/use-tables"
import { EnhancedFloorPlan } from "@/components/tables/enhanced-floor-plan"
import { CreateTableDialog, EditTableDialog, DeleteTableDialog } from "@/components/tables/table-dialogs"
import { SectionManagementDialog } from "@/components/tables/section-management-dialog"
import { BatchQRDownloadDialog } from "@/components/tables/batch-qr-download-dialog"
import { PreparationZonesManagement } from "@/components/tables/preparation-zones-management"
import type { TableWithOrders } from "@/components/tables/types"
import { useTranslations } from 'next-intl'
import { Doc } from "@/convex/_generated/dataModel"

export default function TablesPage() {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const [selectedTable, setSelectedTable] = useState<TableWithOrders | null>(null)
  const [selectedZone, setSelectedZone] = useState<string | null>(null)
  const [isMoveMode, setIsMoveMode] = useState(false)
  const [floorPlanKey, setFloorPlanKey] = useState(0)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isSectionDialogOpen, setIsSectionDialogOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  // Open modal from URL parameter
  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setIsCreateDialogOpen(true)
    }
  }, [searchParams])

  // Batch update refs for debounced table position saves
  const pendingUpdatesRef = useRef<Map<string, { positionX: number; positionY: number }>>(new Map())
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const isDraggingRef = useRef(false)
  const [localPositions, setLocalPositions] = useState<Map<string, { positionX: number; positionY: number }>>(new Map())

  // Get restaurant ID from context
  const { selectedRestaurant } = useRestaurantStore()

  // Use Convex hooks for data fetching
  const { tables, isLoading: tablesLoading } = useTablesConvex(selectedRestaurant?._id || "")

  // Fetch sections using Convex
  const { sections } = useSectionsConvex(selectedRestaurant?._id || "")

  // Use Convex mutation hooks
  const createTableMutation = useCreateTableConvex()
  const updateTableMutation = useUpdateTableConvex()
  const updateStatusMutation = useUpdateTableStatusConvex()
  const updatePositionMutation = useUpdateTablePositionConvex()
  const deleteTableMutation = useDeleteTableConvex()

  // Handle table creation
  const handleCreateTable = async (data: {
    tableNumber: string
    capacity: number
    shape: string
    sectionId?: string | null
    notes: string
  }) => {
    if (!selectedRestaurant?._id) {
      toast.error(t('common.error'), {
        description: t('tables.errors.noRestaurant'),
      })
      return
    }

    setIsCreating(true)
    try {
      await createTableMutation.mutate({
        restaurantId: selectedRestaurant._id,
        tableNumber: data.tableNumber,
        capacity: data.capacity,
        shape: data.shape,
        sectionId: data.sectionId,
        notes: data.notes
      })
      setIsCreateDialogOpen(false)
    } catch (error) {
      // Error toast is handled by the Convex hook
      console.error('Failed to create table:', error)
    } finally {
      setIsCreating(false)
    }
  }

  // Handle table update
  const handleUpdateTable = async (data: {
    tableNumber: string
    capacity: number
    shape: string
    status: 'available' | 'occupied' | 'reserved' | 'maintenance'
    sectionId?: string | null
    notes: string
  }) => {
    if (!selectedTable) return

    setIsUpdating(true)
    try {
      await updateTableMutation.mutate({
        id: selectedTable._id,
        tableNumber: data.tableNumber,
        capacity: data.capacity,
        shape: data.shape,
        status: data.status,
        sectionId: data.sectionId,
        notes: data.notes
      })
      setIsEditDialogOpen(false)
      setSelectedTable(null)
    } catch (error) {
      // Error toast is handled by the Convex hook
      console.error('Failed to update table:', error)
    } finally {
      setIsUpdating(false)
    }
  }

  // Handle table deletion
  const handleDeleteTable = async () => {
    if (!selectedTable) return
    setIsDeleting(true)
    try {
      await deleteTableMutation.mutate({ id: selectedTable._id })
      setIsDeleteDialogOpen(false)
      setSelectedTable(null)
    } catch (error) {
      // Error toast is handled by the Convex hook
      console.error('Failed to delete table:', error)
    } finally {
      setIsDeleting(false)
    }
  }

  // Handle status update
  const handleStatusUpdate = async (status: 'available' | 'occupied' | 'reserved' | 'maintenance') => {
    if (!selectedTable) return

    try {
      await updateStatusMutation.mutate({
        id: selectedTable._id,
        status
      })
      // Convex reactive updates will handle refreshing the data
    } catch (error) {
      // Error toast is handled by the Convex hook
      console.error('Failed to update table status:', error)
    }
  }

  // Batch save function - saves all pending position updates
  const savePendingUpdates = useCallback(async () => {
    if (pendingUpdatesRef.current.size === 0) return

    // Don't save if currently dragging - reschedule instead
    if (isDraggingRef.current) {
      saveTimeoutRef.current = setTimeout(() => {
        savePendingUpdates()
      }, 500)
      return
    }

    const updates = Array.from(pendingUpdatesRef.current.entries()).map(([id, position]) => ({
      id,
      ...position
    }))

    // Clear pending updates
    pendingUpdatesRef.current.clear()

    // Save all updates in parallel for better performance
    try {
      // Execute all mutations in parallel
      await Promise.all(
        updates.map(update => updatePositionMutation.mutateAsync(update))
      )

      const description = `${updates.length} ${updates.length > 1 ? t('tables.success.positionsSavedMultiple') : t('tables.success.positionsSavedSingle')}`
      toast.success(t('tables.success.positionsSaved'), {
        description,
      })

      // Clear local positions after a delay to allow server data to refetch
      setTimeout(() => {
        setLocalPositions(new Map())
      }, 500)
    } catch (error) {
      toast.error(t('tables.errors.saveFailed'), {
        description: error instanceof Error ? error.message : t('tables.errors.unknownError'),
      })
      // Clear local positions on error too
      setLocalPositions(new Map())
    }
  }, [updatePositionMutation, t])

  // Handle table move with debouncing
  const handleTableMove = useCallback((tableId: string, x: number, y: number) => {
    // Store the update locally in both ref and state
    pendingUpdatesRef.current.set(tableId, { positionX: x, positionY: y })
    setLocalPositions(prev => {
      const newMap = new Map(prev)
      newMap.set(tableId, { positionX: x, positionY: y })
      return newMap
    })

    // Clear existing timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }

    // Set new timeout to save after 2 seconds of no dragging
    saveTimeoutRef.current = setTimeout(() => {
      savePendingUpdates()
    }, 2000)
  }, [savePendingUpdates])

  // Handle move mode toggle
  const handleToggleMoveMode = () => {
    const wasInMoveMode = isMoveMode
    setIsMoveMode(!isMoveMode)

    if (wasInMoveMode) {
      // Exiting move mode - save any pending changes immediately
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
      }
      savePendingUpdates()
      setSelectedTable(null)
    }
  }

  // Update selected table when data changes
  useEffect(() => {
    if (selectedTable && tables) {
      const updatedTable = tables.find(table => table._id === selectedTable._id)
      if (updatedTable) {
        setSelectedTable(updatedTable)
      } else {
        // If the selected table no longer exists (was deleted), clear selection
        setSelectedTable(null)
      }
    }
  }, [tables, selectedTable])

  // Auto-select first zone when sections load
  useEffect(() => {
    if (sections.length > 0 && !selectedZone) {
      setSelectedZone(sections[0]._id)
    }
  }, [sections, selectedZone])

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
      }
    }
  }, [])

  // Filter tables by selected zone (include tables without section_id only in first zone)
  const filteredTables = useMemo(() => {
    if (!selectedZone) return []
    const isFirstZone = sections.length > 0 && selectedZone === sections[0]._id
    return (
      tables?.filter(
        (table) =>
          table.section_id === selectedZone ||
          (isFirstZone && !table.section_id)
      ) || []
    )
  }, [sections, selectedZone, tables])

  // Apply local positions (optimistic updates) to tables
  const tablesWithLocalPositions = useMemo(
    () =>
      filteredTables.map((table) => {
        const localPos = localPositions.get(table._id)
        if (localPos) {
          return {
            ...table,
            position_x: localPos.positionX,
            position_y: localPos.positionY,
          }
        }
        return table
      }),
    [filteredTables, localPositions]
  )

  if (tablesLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('tables.pageTitle')}</h1>
          <p className="text-gray-600 dark:text-muted-foreground">{t('tables.pageDescription')}</p>
        </div>
      </div>

      {/* Tabs for Tables and Preparation Zones */}
      <Tabs defaultValue="tables" className="space-y-6">
        <TabsList>
          <TabsTrigger value="tables">{t('tables.tabs.tables')}</TabsTrigger>
          <TabsTrigger value="preparationZones">{t('tables.tabs.preparationZones')}</TabsTrigger>
        </TabsList>

        {/* Tables Tab */}
        <TabsContent value="tables" className="space-y-6">
          {/* Tables Action Buttons */}
          <div className="flex items-center justify-end gap-2">
            <BatchQRDownloadDialog
              tables={tables || []}
              restaurantName={selectedRestaurant?.name || ""}
              sections={sections.map((s: Doc<"restaurant_sections">) => ({ id: s._id, name: s.name }))}
              trigger={
                <Button variant="outline" size="md" className="flex items-center gap-2">
                  <QrCode className="h-4 w-4" />
                  {t('tables.actions.batchQR')}
                </Button>
              }
            />
            <Button
              size="md"
              onClick={() => setIsCreateDialogOpen(true)}
              disabled={sections.length === 0}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 flex items-center gap-2 text-white disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="h-4 w-4" />
              {t('tables.actions.addTable')}
            </Button>
          </div>

          {/* Tables Management */}
      <div className="grid grid-cols-1 gap-6">
        {/* Floor Plan */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>{t('tables.floorPlan.title')}</CardTitle>
                <CardDescription>{t('tables.floorPlan.description')}</CardDescription>
              </div>
            </div>
            {/* Zone Tabs and Controls */}
            <div className="flex items-center justify-between mt-4 gap-4">
              {sections.length > 0 ? (
                <>
                  <div className="flex items-center gap-2 overflow-x-auto flex-1">
                    {sections.map((section: Doc<"restaurant_sections">) => (
                      <Button
                        key={section._id}
                        variant={selectedZone === section._id ? "default" : "outline"}
                        size="md"
                        onClick={() => {
                          setSelectedZone(section._id)
                          setFloorPlanKey(prev => prev + 1)
                        }}
                        className={selectedZone === section._id ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white" : ""}
                      >
                        {section.name}
                      </Button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant={isMoveMode ? "default" : "outline"}
                      size="md"
                      onClick={handleToggleMoveMode}
                      className={`flex items-center gap-2 ${isMoveMode ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white" : ""}`}
                    >
                      <Move className="h-4 w-4" />
                      {isMoveMode ? t('tables.buttons.save') : t('tables.buttons.moveTables')}
                    </Button>
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => setIsSectionDialogOpen(true)}
                      className="flex items-center gap-2"
                    >
                      <Plus className="h-4 w-4" />
                      {t('tables.dialogs.sections.title')}
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="p-0 bg-card">
            <div className="relative h-full min-h-[800px] bg-card">
              <EnhancedFloorPlan
                key={floorPlanKey}
                tables={tablesWithLocalPositions}
                selectedTable={selectedTable}
                onTableSelect={(table) => {
                  // Find the full table object from the tables array
                  const fullTable = tables?.find((t: TableWithOrders) => t._id === table._id) || null
                  setSelectedTable(fullTable)
                  setIsEditDialogOpen(true)
                }}
                onTableMove={handleTableMove}
                isMoveMode={isMoveMode}
                onToggleMoveMode={handleToggleMoveMode}
                showControls={false}
                sections={[]}
                onDragStart={() => {
                  isDraggingRef.current = true
                  // Clear any pending save timer while dragging
                  if (saveTimeoutRef.current) {
                    clearTimeout(saveTimeoutRef.current)
                    saveTimeoutRef.current = null
                  }
                }}
                onDragEnd={() => {
                  isDraggingRef.current = false
                }}
              />
              {/* Blur overlay and prompt when no zones exist */}
              {sections.length === 0 && (
                <div className="absolute inset-0 bg-white/80 dark:bg-[var(--color-background)]/80 backdrop-blur-sm z-10 flex items-center justify-center">
                  <div className="text-center space-y-2 px-6 max-w-md">
                    <div className="flex flex-col items-center gap-4">
                      <div className="space-y-2">
                        <h3 className="text-xl font-semibold text-gray-900 dark:text-foreground">
                          {t('tables.floorPlan.noZonesTitle')}
                        </h3>
                        <p className="text-gray-600 dark:text-muted-foreground">
                          {t('tables.floorPlan.noZonesDescription')}
                        </p>
                      </div>
                      <Button
                        onClick={() => setIsSectionDialogOpen(true)}
                        className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white flex items-center gap-2"
                        size="md"
                      >
                        <Plus className="h-4 w-4" />
                        {t('tables.buttons.newZone')}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
        </TabsContent>

        {/* Preparation Zones Tab */}
        <TabsContent value="preparationZones" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('tables.preparationZones.title')}</CardTitle>
              <CardDescription>
                {t('tables.preparationZones.description')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {selectedRestaurant?._id ? (
                <PreparationZonesManagement restaurantId={selectedRestaurant._id} />
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <p>{t('tables.errors.noRestaurant')}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <CreateTableDialog
        open={isCreateDialogOpen}
        onOpenChange={setIsCreateDialogOpen}
        onSubmit={handleCreateTable}
        isLoading={isCreating}
        sections={sections.map((s: Doc<"restaurant_sections">) => ({ id: s._id, name: s.name }))}
      />

      <EditTableDialog
        open={isEditDialogOpen}
        onOpenChange={(open) => {
          setIsEditDialogOpen(open)
          if (!open) {
            setSelectedTable(null)
          }
        }}
        table={selectedTable}
        onSubmit={handleUpdateTable}
        onDelete={() => {
          setIsEditDialogOpen(false)
          setIsDeleteDialogOpen(true)
        }}
        onStatusUpdate={handleStatusUpdate}
        isLoading={isUpdating}
        sections={sections.map((s: Doc<"restaurant_sections">) => ({ id: s._id, name: s.name }))}
        restaurantName={selectedRestaurant?.name || ""}
      />

      <DeleteTableDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        table={selectedTable}
        onConfirm={handleDeleteTable}
        isLoading={isDeleting}
      />

      <SectionManagementDialog
        open={isSectionDialogOpen}
        onOpenChange={setIsSectionDialogOpen}
        restaurantId={selectedRestaurant?._id || selectedRestaurant?._id || ""}
        sections={sections}
        onSectionsChange={() => {}} // Convex provides reactive updates, no manual refetch needed
      />
    </div>
  )
} 
