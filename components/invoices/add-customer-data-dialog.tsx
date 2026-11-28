"use client"

import { isValidSpanishNif } from "@/convex/lib/spanishNif"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useTranslations } from "next-intl"
import { Loader2 } from "lucide-react"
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
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useAddCustomerDataToInvoice } from "@/lib/hooks/use-invoices"

// Spanish NIF/CIF validation regex
interface AddCustomerDataDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoiceId: string
  invoiceNumber?: string
  onSuccess?: (newInvoiceId: string) => void
}

export function AddCustomerDataDialog({
  open,
  onOpenChange,
  invoiceId,
  onSuccess,
}: AddCustomerDataDialogProps) {
  const t = useTranslations("orders.invoice.dialog")
  const tValidation = useTranslations("orders.invoice.validation")
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Create schema with translated messages
  const formSchema = z.object({
    customerNif: z
      .string()
      .min(1, tValidation("nifRequired"))
      .refine(isValidSpanishNif, tValidation("nifInvalid")),
    customerName: z.string().min(1, tValidation("nameRequired")),
    customerAddress: z.string().min(1, tValidation("addressRequired")),
  })

  type FormValues = z.infer<typeof formSchema>

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      customerNif: "",
      customerName: "",
      customerAddress: "",
    },
  })

  const { mutateAsync: addCustomerData } = useAddCustomerDataToInvoice()

  const onSubmit = async (data: FormValues) => {
    setIsSubmitting(true)
    try {
      const replacement = await addCustomerData({
        invoiceId,
        customerNif: data.customerNif.toUpperCase(),
        customerName: data.customerName,
        customerAddress: data.customerAddress,
      })

      // Reset form and close dialog
      form.reset()
      onOpenChange(false)
      onSuccess?.(replacement.invoiceId)
    } catch (error) {
      // Error toast is handled by the hook
      console.error("Error adding customer data:", error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClose = () => {
    form.reset()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-gray-900 dark:text-foreground">
            {t("title")}
          </DialogTitle>
          <DialogDescription className="text-gray-600 dark:text-muted-foreground pt-2">
            {t("description")}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="customerNif"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("nif")}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t("nifPlaceholder")}
                      {...field}
                      onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    {t("nifHelper")}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="customerName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("name")}</FormLabel>
                  <FormControl>
                    <Input placeholder={t("namePlaceholder")} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="customerAddress"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("address")}</FormLabel>
                  <FormControl>
                    <Input placeholder={t("addressPlaceholder")} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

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
                className="px-6 bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white"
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
