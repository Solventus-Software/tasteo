"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { AlertTriangle, Loader2 } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useCreateRectificativeInvoice } from "@/lib/hooks/use-invoices"

/**
 * Reason suggestion keys for quick selection
 */
const REASON_SUGGESTIONS = [
  "error",
  "returned",
  "duplicate",
  "customerRequest",
] as const

interface RectificationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoiceId: string
  invoiceNumber: string
}

/**
 * Dialog for creating a rectificative invoice to cancel an existing invoice.
 *
 * Per Spanish law (RD 1619/2012), invoices cannot be deleted or modified.
 * To cancel an invoice, a rectificative invoice must be issued that references
 * the original. The rectificative has negative amounts that offset the original.
 *
 * This dialog:
 * 1. Shows a warning about the action
 * 2. Requires the user to provide a reason
 * 3. Offers common reason suggestions for quick selection
 * 4. Creates a rectificative invoice (FR series) on confirmation
 * 5. Navigates to the new rectificative invoice on success
 */
export function RectificationDialog({
  open,
  onOpenChange,
  invoiceId,
  invoiceNumber,
}: RectificationDialogProps) {
  const t = useTranslations("invoices.rectification")
  const tValidation = useTranslations("invoices.rectification.validation")
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Create schema with translated messages
  const formSchema = z.object({
    reason: z
      .string()
      .min(1, tValidation("reasonRequired"))
      .min(3, tValidation("reasonTooShort")),
  })

  type FormValues = z.infer<typeof formSchema>

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      reason: "",
    },
  })

  const { mutateAsync: createRectificative } = useCreateRectificativeInvoice()

  const onSubmit = async (data: FormValues) => {
    setIsSubmitting(true)
    try {
      const result = await createRectificative({
        invoiceId,
        reason: data.reason,
        rectificationType: "full_cancellation",
      })

      // Reset form and close dialog
      form.reset()
      onOpenChange(false)

      // Navigate to the new rectificative invoice
      router.push(`/dashboard/facturas/${result.invoiceId}`)
    } catch (error) {
      // Error toast is handled by the hook
      console.error("Error creating rectificative invoice:", error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClose = () => {
    form.reset()
    onOpenChange(false)
  }

  const handleSuggestionClick = (suggestionKey: (typeof REASON_SUGGESTIONS)[number]) => {
    form.setValue("reason", t(`suggestions.${suggestionKey}`), {
      shouldValidate: true,
    })
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-gray-900 dark:text-foreground flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            {t("title")}
          </DialogTitle>
          <DialogDescription className="text-gray-600 dark:text-muted-foreground pt-2">
            {t("invoiceToCancel")}: <span className="font-semibold">{invoiceNumber}</span>
          </DialogDescription>
        </DialogHeader>

        {/* Warning alert */}
        <Alert variant="destructive" className="bg-destructive/10 border-destructive/20">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="text-sm">
            {t("warning")}
          </AlertDescription>
        </Alert>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("reason")}</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("reasonPlaceholder")}
                      className="min-h-[80px] resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Reason suggestions */}
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("suggestionsLabel")}</p>
              <div className="flex flex-wrap gap-2">
                {REASON_SUGGESTIONS.map((suggestionKey) => (
                  <Button
                    key={suggestionKey}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => handleSuggestionClick(suggestionKey)}
                  >
                    {t(`suggestions.${suggestionKey}`)}
                  </Button>
                ))}
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-6"
              >
                {t("cancel")}
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                variant="destructive"
                className="px-6"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {t("processing")}
                  </>
                ) : (
                  t("confirm")
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
