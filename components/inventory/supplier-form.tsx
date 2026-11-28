"use client"

import { msg } from "@/lib/i18n/msg"
import { useEffect, useState } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form"
import { InsetInput } from "@/components/ui/inset-input"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { toast } from "sonner"
import { useTranslations } from "next-intl"
import { Doc } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCreateSupplier,
  useUpdateSupplier,
} from "@/lib/hooks/use-suppliers"

type Supplier = Doc<"suppliers">

// Schema factory function to use translations
const createSupplierSchema = (t: (key: string) => string) =>
  z.object({
    name: z.string().min(1, t("validation.nameRequired")),
    contactName: z.string().optional(),
    email: z.string().email(t("validation.emailInvalid")).optional().or(z.literal("")),
    phone: z.string().optional(),
    address: z.string().optional(),
    taxId: z.string().optional(),
    paymentTerms: z.string().optional(),
    accountNumber: z.string().optional(),
    website: z.string().url(t("validation.websiteInvalid")).optional().or(z.literal("")),
    notes: z.string().optional(),
  })

type SupplierFormData = z.infer<ReturnType<typeof createSupplierSchema>>

interface SupplierFormProps {
  onClose: () => void
  editingSupplier: Supplier | null
}

export function SupplierForm({
  onClose,
  editingSupplier,
}: SupplierFormProps) {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("inventory.supplierForm")

  // Mutation hooks
  const { mutateAsync: createSupplier } = useCreateSupplier()
  const { mutateAsync: updateSupplier } = useUpdateSupplier()

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Create schema with translations
  const supplierSchema = createSupplierSchema((key: string) => t(key))

  const form = useForm<SupplierFormData>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: "",
      contactName: "",
      email: "",
      phone: "",
      address: "",
      taxId: "",
      paymentTerms: "",
      accountNumber: "",
      website: "",
      notes: "",
    },
  })

  // Prevent body scroll when form is open
  useEffect(() => {
    document.body.style.overflow = "hidden"
    document.body.style.position = "fixed"
    document.body.style.width = "100%"
    document.body.style.top = "0"

    return () => {
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }
  }, [])

  // Handle editing supplier changes
  useEffect(() => {
    if (editingSupplier) {
      // Edit mode - populate with existing data
      form.reset({
        name: editingSupplier.name,
        contactName: editingSupplier.contact_name || "",
        email: editingSupplier.email || "",
        phone: editingSupplier.phone || "",
        address: editingSupplier.address || "",
        taxId: editingSupplier.tax_id || "",
        paymentTerms: editingSupplier.payment_terms || "",
        accountNumber: editingSupplier.account_number || "",
        website: editingSupplier.website || "",
        notes: editingSupplier.notes || "",
      })
    } else {
      // Create mode - reset to default values
      form.reset({
        name: "",
        contactName: "",
        email: "",
        phone: "",
        address: "",
        taxId: "",
        paymentTerms: "",
        accountNumber: "",
        website: "",
        notes: "",
      })
    }
  }, [editingSupplier, form])

  // Check if form has changes
  const { isDirty } = form.formState
  const hasChanges = Boolean(isDirty)

  const handleSubmit = async (data: SupplierFormData) => {
    if (!selectedRestaurant?._id) {
      toast.error(msg("No hay restaurante seleccionado"))
      return
    }

    setIsSubmitting(true)

    try {
      if (editingSupplier) {
        // Update existing supplier
        await updateSupplier({
          supplierId: editingSupplier._id,
          restaurantId: selectedRestaurant._id,
          name: data.name,
          contactName: data.contactName || undefined,
          email: data.email || undefined,
          phone: data.phone || undefined,
          address: data.address || undefined,
          taxId: data.taxId || undefined,
          paymentTerms: data.paymentTerms || undefined,
          accountNumber: data.accountNumber || undefined,
          website: data.website || undefined,
          notes: data.notes || undefined,
        })

        toast.success(t("toast.updateSuccess"))
      } else {
        // Create new supplier
        await createSupplier({
          restaurantId: selectedRestaurant._id,
          name: data.name,
          contactName: data.contactName || undefined,
          email: data.email || undefined,
          phone: data.phone || undefined,
          address: data.address || undefined,
          taxId: data.taxId || undefined,
          paymentTerms: data.paymentTerms || undefined,
          accountNumber: data.accountNumber || undefined,
          website: data.website || undefined,
          notes: data.notes || undefined,
        })

        toast.success(t("toast.createSuccess"))
      }

      onClose()
    } catch (error) {
      console.error("Error saving supplier:", error)
      toast.error(
        editingSupplier ? t("toast.updateError") : t("toast.createError")
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)]">
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {editingSupplier
                  ? t("header.editTitle")
                  : t("header.createTitle")}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {editingSupplier
                  ? t("header.editDescription")
                  : t("header.createDescription")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              className="px-8"
            >
              {t("header.cancel")}
            </Button>
            <Button
              type="submit"
              form="supplier-form"
              size="md"
              disabled={isSubmitting || Boolean(editingSupplier && !hasChanges)}
              className={cn(
                "px-8",
                editingSupplier && !hasChanges
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
              )}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  {t("header.saving")}
                </span>
              ) : editingSupplier ? (
                t("header.saveChanges")
              ) : (
                t("header.createSupplier")
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-4xl mx-auto p-6 pb-32">
          <Form {...form}>
            <form
              id="supplier-form"
              onSubmit={form.handleSubmit(handleSubmit)}
            >
              {/* Two Column Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* LEFT COLUMN - Basic Info */}
                <div className="space-y-6">
                  {/* Name */}
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.name.label")}
                            placeholder={t("fields.name.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Contact Name */}
                  <FormField
                    control={form.control}
                    name="contactName"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.contactName.label")}
                            placeholder={t("fields.contactName.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Email */}
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.email.label")}
                            placeholder={t("fields.email.placeholder")}
                            type="email"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Phone */}
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.phone.label")}
                            placeholder={t("fields.phone.placeholder")}
                            type="tel"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Address */}
                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.address.label")}
                            placeholder={t("fields.address.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* RIGHT COLUMN - Business Info */}
                <div className="space-y-6">
                  {/* Tax ID */}
                  <FormField
                    control={form.control}
                    name="taxId"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.taxId.label")}
                            placeholder={t("fields.taxId.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Payment Terms */}
                  <FormField
                    control={form.control}
                    name="paymentTerms"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.paymentTerms.label")}
                            placeholder={t("fields.paymentTerms.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Account Number */}
                  <FormField
                    control={form.control}
                    name="accountNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.accountNumber.label")}
                            placeholder={t("fields.accountNumber.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Website */}
                  <FormField
                    control={form.control}
                    name="website"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.website.label")}
                            placeholder={t("fields.website.placeholder")}
                            type="url"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Notes */}
                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.notes.label")}
                            placeholder={t("fields.notes.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            </form>
          </Form>
        </div>
      </div>
    </div>
  )
}
