"use client"

import { useMemo, useState } from "react"
import { useMutation, useQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { toast } from "sonner"
import { Link2, Users, Check } from "lucide-react"
import { useTranslations } from "next-intl"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface JoinTablesModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  restaurantId: string
}

export function JoinTablesModal({
  open,
  onOpenChange,
  sessionId,
  restaurantId,
}: JoinTablesModalProps) {
  const t = useTranslations("register.joinTables")
  const [selectedTableIds, setSelectedTableIds] = useState<Id<"restaurant_tables">[]>([])
  const [isJoining, setIsJoining] = useState(false)

  // Fetch all tables for the restaurant
  const tablesQueryArgs = useMemo(
    () =>
      open && restaurantId
        ? { restaurantId: restaurantId as Id<"restaurants"> }
        : "skip",
    [open, restaurantId]
  )
  const tables = useQuery(
    api.tables.getAll,
    tablesQueryArgs
  )

  // Join tables mutation
  const joinTables = useMutation(api.sessions.joinTables)

  // Filter for available tables only (not occupied)
  const availableTables = tables?.filter((table) => table.status === "available") ?? []

  const handleToggleTable = (tableId: Id<"restaurant_tables">) => {
    setSelectedTableIds((prev) =>
      prev.includes(tableId)
        ? prev.filter((id) => id !== tableId)
        : [...prev, tableId]
    )
  }

  const handleConfirm = async () => {
    if (selectedTableIds.length === 0) {
      toast.error(t("selectAtLeastOne"))
      return
    }

    setIsJoining(true)
    try {
      await joinTables({
        primarySessionId: sessionId as Id<"table_sessions">,
        tableIdsToJoin: selectedTableIds,
      })

      const tableNumbers = availableTables
        .filter((tbl) => selectedTableIds.includes(tbl._id))
        .map((tbl) => tbl.table_number)
        .join(", ")

      toast.success(t("success", { tables: tableNumbers }))
      setSelectedTableIds([])
      onOpenChange(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : t("error")
      toast.error(message)
    } finally {
      setIsJoining(false)
    }
  }

  const handleClose = () => {
    setSelectedTableIds([])
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            {t("modalTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("selectTables")}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {availableTables.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p>{t("noTablesAvailable")}</p>
              <p className="text-sm mt-1">{t("allOccupied")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              {availableTables.map((table) => {
                const isSelected = selectedTableIds.includes(table._id)
                return (
                  <button
                    key={table._id}
                    onClick={() => handleToggleTable(table._id)}
                    className={cn(
                      "relative p-4 rounded-lg border-2 transition",
                      "flex flex-col items-center justify-center gap-1",
                      "hover:border-primary/50",
                      isSelected
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    )}
                  >
                    {isSelected && (
                      <div className="absolute top-1 right-1">
                        <Check className="h-4 w-4 text-primary" />
                      </div>
                    )}
                    <span className="text-xl font-bold">{table.table_number}</span>
                    <span className="text-xs text-muted-foreground">
                      {t("capacity", { count: table.capacity })}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={handleClose} disabled={isJoining}>
            {t("cancel")}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={selectedTableIds.length === 0 || isJoining}
            className="bg-primary hover:bg-primary/90"
          >
            {isJoining ? t("joining") : `${t("confirm")} ${selectedTableIds.length > 0 ? `(${selectedTableIds.length})` : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
