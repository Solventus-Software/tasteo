"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface DeleteCategoryDialogProps {
  name: string
  itemCount: number
  /** Categories the items can move to. */
  destinations: Array<{ id: string; name: string }>
  onCancel: () => void
  onConfirm: (destinationId: string) => Promise<void>
}

/** A category with products can only go if its products go somewhere else. */
export function DeleteCategoryDialog({
  name,
  itemCount,
  destinations,
  onCancel,
  onConfirm,
}: DeleteCategoryDialogProps) {
  const t = useTranslations("menu.categories.deleteDialog")
  const [destinationId, setDestinationId] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)

  const handleConfirm = async () => {
    setIsDeleting(true)
    try {
      await onConfirm(destinationId)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isDeleting && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title", { name })}</DialogTitle>
          <DialogDescription>
            {destinations.length > 0 ? t("description", { count: itemCount }) : t("noDestination")}
          </DialogDescription>
        </DialogHeader>
        {destinations.length > 0 && (
          <Select value={destinationId} onValueChange={setDestinationId}>
            <SelectTrigger aria-label={t("destination")}>
              <SelectValue placeholder={t("destination")} />
            </SelectTrigger>
            <SelectContent>
              {destinations.map((destination) => (
                <SelectItem key={destination.id} value={destination.id}>
                  {destination.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={isDeleting}>
            {t("cancel")}
          </Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={!destinationId || isDeleting}>
            {t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
