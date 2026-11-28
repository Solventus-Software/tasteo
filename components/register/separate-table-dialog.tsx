"use client"

import { useState } from "react"
import { useMutation } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { toast } from "sonner"
import { Unlink, DoorOpen, Plus } from "lucide-react"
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

interface SeparateTableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  tableId: string
  tableNumber: string
}

type SeparationOption = "release" | "newSession"

export function SeparateTableDialog({
  open,
  onOpenChange,
  sessionId,
  tableId,
  tableNumber,
}: SeparateTableDialogProps) {
  const t = useTranslations("register.separateTable")
  const [selectedOption, setSelectedOption] = useState<SeparationOption>("release")
  const [isSeparating, setIsSeparating] = useState(false)

  // Unjoin table mutation
  const unjoinTable = useMutation(api.sessions.unjoinTable)

  const handleConfirm = async () => {
    setIsSeparating(true)
    try {
      await unjoinTable({
        primarySessionId: sessionId as Id<"table_sessions">,
        tableIdToRemove: tableId as Id<"restaurant_tables">,
        createNewSession: selectedOption === "newSession",
      })

      if (selectedOption === "release") {
        toast.success(t("successRelease", { table: tableNumber }))
      } else {
        toast.success(t("successNewSession", { table: tableNumber }))
      }

      onOpenChange(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : t("error")
      toast.error(message)
    } finally {
      setIsSeparating(false)
    }
  }

  const handleClose = () => {
    setSelectedOption("release")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Unlink className="h-5 w-5" />
            {t("title", { table: tableNumber })}
          </DialogTitle>
          <DialogDescription>
            {t("description")}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-3">
          {/* Release table option */}
          <button
            onClick={() => setSelectedOption("release")}
            className={cn(
              "w-full p-4 rounded-lg border-2 transition text-left",
              "flex items-start gap-3",
              selectedOption === "release"
                ? "border-primary bg-primary/5"
                : "border-gray-200 dark:border-gray-700 hover:border-gray-300"
            )}
          >
            <DoorOpen className={cn(
              "h-5 w-5 mt-0.5",
              selectedOption === "release" ? "text-primary" : "text-gray-500"
            )} />
            <div>
              <div className={cn(
                "font-medium",
                selectedOption === "release" ? "text-primary" : ""
              )}>
                {t("releaseTable")}
              </div>
              <div className="text-sm text-muted-foreground">
                {t("releaseDescription")}
              </div>
            </div>
          </button>

          {/* Create new session option */}
          <button
            onClick={() => setSelectedOption("newSession")}
            className={cn(
              "w-full p-4 rounded-lg border-2 transition text-left",
              "flex items-start gap-3",
              selectedOption === "newSession"
                ? "border-primary bg-primary/5"
                : "border-gray-200 dark:border-gray-700 hover:border-gray-300"
            )}
          >
            <Plus className={cn(
              "h-5 w-5 mt-0.5",
              selectedOption === "newSession" ? "text-primary" : "text-gray-500"
            )} />
            <div>
              <div className={cn(
                "font-medium",
                selectedOption === "newSession" ? "text-primary" : ""
              )}>
                {t("createSession")}
              </div>
              <div className="text-sm text-muted-foreground">
                {t("createDescription")}
              </div>
            </div>
          </button>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={handleClose} disabled={isSeparating}>
            {t("cancel")}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isSeparating}
            variant="destructive"
          >
            {isSeparating ? t("separating") : t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
