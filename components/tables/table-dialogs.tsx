"use client"

import { useEffect, useState } from "react"
import { X, Loader2, QrCode, Download, Copy, Check } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form"
import { InsetInput } from "@/components/ui/inset-input"
import { InsetTextarea } from "@/components/ui/inset-textarea"
import { InsetSelectNative } from "@/components/ui/inset-select-native"
import { CustomSelectOption } from "@/components/ui/custom-select"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import type { Table } from "./types"
import { QRCode } from "@/components/kibo-ui/qr-code"
import { generateQRCodeURL, downloadQRCode, LABEL_FORMATS, type LabelFormat, type QRSize } from "@/lib/utils/qr-code"
import { toast } from "sonner"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { useTranslations } from 'next-intl'
import { cn } from "@/lib/utils"

type TableShape = "rectangle" | "diamond" | "circle"

const createTableSchema = (t: (key: string) => string) => z.object({
  tableNumber: z.string().min(1, t('tables.dialogs.create.tableNumberRequired')),
  capacity: z.number().min(1, t('tables.dialogs.create.capacityRequired')),
  shape: z.enum(['rectangle', 'diamond', 'circle']),
  sectionId: z.string().nullable().optional(),
  notes: z.string().optional(),
})

const editTableSchema = (t: (key: string) => string) => z.object({
  tableNumber: z.string().min(1, t('tables.dialogs.edit.tableNumberRequired')),
  capacity: z.number().min(1, t('tables.dialogs.edit.capacityRequired')),
  shape: z.enum(['rectangle', 'diamond', 'circle']),
  status: z.enum(['available', 'occupied', 'reserved', 'maintenance']),
  sectionId: z.string().nullable().optional(),
  notes: z.string().optional(),
})

type CreateTableFormData = {
  tableNumber: string
  capacity: number
  shape: TableShape
  sectionId?: string | null
  notes?: string
}

type EditTableFormData = {
  tableNumber: string
  capacity: number
  shape: TableShape
  status: 'available' | 'occupied' | 'reserved' | 'maintenance'
  sectionId?: string | null
  notes?: string
}

interface CreateTableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (data: {
    tableNumber: string
    capacity: number
    shape: TableShape
    sectionId?: string | null
    notes: string
  }) => void
  isLoading: boolean
  sections?: Array<{ id: string; name: string }>
}

interface EditTableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  table: Table | null
  onSubmit: (data: {
    tableNumber: string
    capacity: number
    shape: TableShape
    status: 'available' | 'occupied' | 'reserved' | 'maintenance'
    sectionId?: string | null
    notes: string
  }) => void
  onDelete: () => void
  onStatusUpdate?: (status: 'available' | 'occupied' | 'reserved' | 'maintenance') => void
  isLoading: boolean
  sections?: Array<{ id: string; name: string }>
  restaurantName?: string
}

interface DeleteTableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  table: Table | null
  onConfirm: () => void
  isLoading: boolean
}

export function CreateTableDialog({ open, onOpenChange, onSubmit, isLoading, sections = [] }: CreateTableDialogProps) {
  const t = useTranslations()
  const tableForm = useForm<CreateTableFormData>({
    resolver: zodResolver(createTableSchema(t)),
    defaultValues: {
      tableNumber: "",
      capacity: 4,
      shape: "rectangle",
      sectionId: null,
      notes: "",
    },
  })

  // Prevent body scroll when dialog is open
  useEffect(() => {
    if (open) {
      // Disable background scroll
      document.body.style.overflow = "hidden"
      document.body.style.position = "fixed"
      document.body.style.width = "100%"
      document.body.style.top = "0"
    } else {
      // Re-enable background scroll
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }

    return () => {
      // Cleanup on unmount
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }
  }, [open])

  const handleSubmit = async (data: CreateTableFormData) => {
    onSubmit({
      tableNumber: data.tableNumber,
      capacity: data.capacity,
      shape: data.shape,
      sectionId: data.sectionId || null,
      notes: data.notes || "",
    })
  }

  const handleClose = () => {
    tableForm.reset()
    onOpenChange(false)
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)]">
      {/* Minimalistic Header */}
      <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={handleClose}>
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {t('tables.dialogs.create.title')}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {t('tables.dialogs.create.description')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={handleClose}
              className="px-8"
            >
              {t('tables.dialogs.create.cancel')}
            </Button>
            <Button
              type="submit"
              form="table-form"
              size="md"
              disabled={isLoading}
              className="bg-tasteo-gradient-primary px-8"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('common.saving')}
                </>
              ) : (
                t('tables.dialogs.create.submit')
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-4xl mx-auto p-6 pb-12">
          <Form {...tableForm}>
            <form id="table-form" onSubmit={tableForm.handleSubmit(handleSubmit)} className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <FormField
                  control={tableForm.control}
                  name="tableNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <InsetInput
                          label={t('tables.dialogs.create.tableNumber')}
                          placeholder={t('tables.dialogs.create.tableNumberPlaceholder')}
                          {...field}
                          required
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={tableForm.control}
                  name="capacity"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <InsetSelectNative
                          label={t('tables.dialogs.create.capacity')}
                          value={field.value.toString()}
                          onChange={(e) => field.onChange(parseInt(e.target.value))}
                          placeholder={t('tables.dialogs.create.capacityPlaceholder')}
                        >
                          {[1, 2, 4, 6, 8, 10, 12].map((cap) => (
                            <CustomSelectOption key={cap} value={cap.toString()}>
                              {t('tables.people', { count: cap })}
                            </CustomSelectOption>
                          ))}
                        </InsetSelectNative>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={tableForm.control}
                name="shape"
                render={({ field }) => (
                  <FormItem>
                    <Label className="text-sm font-medium">{t('tables.dialogs.create.shape')}</Label>
                    <FormControl>
                      <div className="flex gap-3">
                        {([
                          { value: "rectangle" as const, label: t('tables.shapes.rectangle') },
                          { value: "diamond" as const, label: t('tables.shapes.diamond') },
                          { value: "circle" as const, label: t('tables.shapes.circle') },
                        ]).map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => field.onChange(option.value)}
                            className={cn(
                              "flex flex-col items-center gap-2 rounded-lg border-2 p-4 transition-colors flex-1",
                              field.value === option.value
                                ? "border-primary bg-primary/5"
                                : "border-gray-200 dark:border-[var(--color-border)] hover:border-gray-300 dark:hover:border-gray-600"
                            )}
                          >
                            <ShapeIcon shape={option.value} selected={field.value === option.value} />
                            <span className="text-xs font-medium">{option.label}</span>
                          </button>
                        ))}
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {sections.length > 0 && (
                <FormField
                  control={tableForm.control}
                  name="sectionId"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <InsetSelectNative
                          label={t('tables.dialogs.create.section')}
                          value={field.value || ""}
                          onChange={(e) => field.onChange(e.target.value || null)}
                          placeholder={t('tables.dialogs.create.sectionPlaceholder')}
                        >
                          <CustomSelectOption value="">{t('tables.dialogs.create.noSection')}</CustomSelectOption>
                          {sections.map((section) => (
                            <CustomSelectOption key={section.id} value={section.id}>
                              {section.name}
                            </CustomSelectOption>
                          ))}
                        </InsetSelectNative>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <FormField
                control={tableForm.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <InsetTextarea
                        label={t('tables.dialogs.create.notes')}
                        placeholder={t('tables.dialogs.create.notesPlaceholder')}
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </form>
          </Form>
        </div>
      </div>
    </div>
  )
}

export function EditTableDialog({
  open,
  onOpenChange,
  table,
  onSubmit,
  onDelete,
  isLoading,
  sections = [],
  restaurantName = ''
}: EditTableDialogProps) {
  const t = useTranslations()
  const tableForm = useForm<EditTableFormData>({
    resolver: zodResolver(editTableSchema(t)),
    defaultValues: {
      tableNumber: "",
      capacity: 4,
      shape: "rectangle",
      status: "available",
      sectionId: null,
      notes: "",
    },
  })

  // Prevent body scroll when dialog is open
  useEffect(() => {
    if (open) {
      // Disable background scroll
      document.body.style.overflow = "hidden"
      document.body.style.position = "fixed"
      document.body.style.width = "100%"
      document.body.style.top = "0"
    } else {
      // Re-enable background scroll
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }

    return () => {
      // Cleanup on unmount
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }
  }, [open])

  useEffect(() => {
    if (table) {
      tableForm.reset({
        tableNumber: table.table_number,
        capacity: table.capacity,
        shape: (table.shape as TableShape) || "rectangle",
        status: table.status,
        sectionId: table.section_id || null,
        notes: table.notes || "",
      })
    }
  }, [table, tableForm])

  const handleSubmit = async (data: EditTableFormData) => {
    onSubmit({
      tableNumber: data.tableNumber,
      capacity: data.capacity,
      shape: data.shape,
      status: data.status,
      sectionId: data.sectionId || null,
      notes: data.notes || "",
    })
  }

  const handleClose = () => {
    tableForm.reset()
    onOpenChange(false)
  }

  if (!open || !table) return null

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)]">
      {/* Minimalistic Header */}
      <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={handleClose}>
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {t('tables.dialogs.edit.title')} {table.table_number}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {t('tables.dialogs.edit.description')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onDelete}
              className="px-8 text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              {t('common.buttons.delete')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={handleClose}
              className="px-8"
            >
              {t('common.buttons.cancel')}
            </Button>
            <Button
              type="submit"
              form="edit-table-form"
              size="md"
              disabled={isLoading}
              className="bg-tasteo-gradient-primary px-8"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('common.saving')}
                </>
              ) : (
                t('tables.dialogs.edit.submit')
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-6xl mx-auto p-6 pb-12">
          <Form {...tableForm}>
            <form id="edit-table-form" onSubmit={tableForm.handleSubmit(handleSubmit)}>
              <div className="grid grid-cols-2 gap-8">
                {/* Left Column - QR Code */}
                <div>
                  <QRCodeSection
                    table={table}
                    restaurantName={restaurantName}
                  />
                </div>

                {/* Right Column - Form Fields */}
                <div className="space-y-6">
                  <FormField
                    control={tableForm.control}
                    name="tableNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t('tables.dialogs.create.tableNumber')}
                            placeholder={t('tables.dialogs.create.tableNumberPlaceholder')}
                            {...field}
                            required
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={tableForm.control}
                    name="capacity"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetSelectNative
                            label={t('tables.dialogs.create.capacity')}
                            value={field.value.toString()}
                            onChange={(e) => field.onChange(parseInt(e.target.value))}
                            placeholder={t('tables.dialogs.create.capacityPlaceholder')}
                          >
                            {[1, 2, 4, 6, 8, 10, 12].map((cap) => (
                              <CustomSelectOption key={cap} value={cap.toString()}>
                                {t('tables.people', { count: cap })}
                              </CustomSelectOption>
                            ))}
                          </InsetSelectNative>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={tableForm.control}
                    name="shape"
                    render={({ field }) => (
                      <FormItem>
                        <Label className="text-sm font-medium">{t('tables.dialogs.create.shape')}</Label>
                        <FormControl>
                          <div className="flex gap-3">
                            {([
                              { value: "rectangle" as const, label: t('tables.shapes.rectangle') },
                              { value: "diamond" as const, label: t('tables.shapes.diamond') },
                              { value: "circle" as const, label: t('tables.shapes.circle') },
                            ]).map((option) => (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() => field.onChange(option.value)}
                                className={cn(
                                  "flex flex-col items-center gap-2 rounded-lg border-2 p-4 transition-colors flex-1",
                                  field.value === option.value
                                    ? "border-primary bg-primary/5"
                                    : "border-gray-200 dark:border-[var(--color-border)] hover:border-gray-300 dark:hover:border-gray-600"
                                )}
                              >
                                <ShapeIcon shape={option.value} selected={field.value === option.value} />
                                <span className="text-xs font-medium">{option.label}</span>
                              </button>
                            ))}
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={tableForm.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetSelectNative
                            label={t('tables.dialogs.edit.status')}
                            value={field.value}
                            onChange={(e) => field.onChange(e.target.value as 'available' | 'occupied' | 'reserved' | 'maintenance')}
                            placeholder={t('tables.dialogs.edit.statusPlaceholder')}
                          >
                            <CustomSelectOption value="available">{t('tables.status.available')}</CustomSelectOption>
                            <CustomSelectOption value="occupied">{t('tables.status.occupied')}</CustomSelectOption>
                            <CustomSelectOption value="reserved">{t('tables.status.reserved')}</CustomSelectOption>
                            <CustomSelectOption value="maintenance">{t('tables.status.maintenance')}</CustomSelectOption>
                          </InsetSelectNative>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {sections.length > 0 && (
                    <FormField
                      control={tableForm.control}
                      name="sectionId"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <InsetSelectNative
                              label={t('tables.dialogs.create.section')}
                              value={field.value || ""}
                              onChange={(e) => field.onChange(e.target.value || null)}
                              placeholder={t('tables.dialogs.create.sectionPlaceholder')}
                            >
                              <CustomSelectOption value="">{t('tables.dialogs.create.noSection')}</CustomSelectOption>
                              {sections.map((section) => (
                                <CustomSelectOption key={section.id} value={section.id}>
                                  {section.name}
                                </CustomSelectOption>
                              ))}
                            </InsetSelectNative>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  <FormField
                    control={tableForm.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetTextarea
                            label={t('tables.dialogs.create.notes')}
                            placeholder={t('tables.dialogs.create.notesPlaceholder')}
                            rows={4}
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

function ShapeIcon({ shape, selected }: { shape: TableShape; selected: boolean }) {
  const color = selected ? "var(--color-primary)" : "currentColor"
  const size = 32

  switch (shape) {
    case "rectangle":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <rect x="4" y="4" width="24" height="24" rx="4" stroke={color} strokeWidth="2" />
        </svg>
      )
    case "diamond":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <rect x="16" y="2" width="20" height="20" rx="3" stroke={color} strokeWidth="2" transform="rotate(45 16 2)" />
        </svg>
      )
    case "circle":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="13" stroke={color} strokeWidth="2" />
        </svg>
      )
  }
}

function QRCodeSection({
  table,
  restaurantName,
}: {
  table: Table
  restaurantName: string
}) {
  const t = useTranslations()
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [labelFormat, setLabelFormat] = useState<LabelFormat>('standard')
  const [qrSize, setQrSize] = useState<QRSize>('md')
  const [includeInstructions, setIncludeInstructions] = useState(true)

  if (!table.qr_token_uuid) {
    return (
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-foreground mb-4 flex items-center gap-2">
          <QrCode className="h-5 w-5" />
          {t('tables.table.qrCode')}
        </h2>
        <div className="bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg p-6 text-center">
          <p className="text-sm text-gray-600 dark:text-muted-foreground">
            {t('tables.qr.noQRAssigned')}
          </p>
        </div>
      </div>
    )
  }

  const qrUrl = generateQRCodeURL(table.qr_token_uuid)

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl)
      setCopied(true)
      toast.success(t('tables.qr.linkCopied'), {
        description: t('tables.qr.linkCopiedDescription'),
      })
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(t('tables.qr.copyError'), {
        description: t('tables.qr.copyErrorDescription'),
      })
    }
  }

  const handleDownload = async () => {
    try {
      setDownloading(true)
      const filename = `mesa-${table.table_number}`

      await downloadQRCode(qrUrl, filename, labelFormat, {
        tableNumber: table.table_number,
        tableName: `Mesa ${table.table_number}`,
        restaurantName,
        instructions: includeInstructions ? t('tables.qr.instructions') : undefined,
        qrSize,
      })

      toast.success(t('tables.qr.downloaded'), {
        description: t('tables.qr.fileDownloaded', { file: `${filename}.png` }),
      })
    } catch (error) {
      console.error('Error downloading QR code:', error)
      toast.error(t('tables.qr.downloadError'), {
        description: t('tables.qr.downloadErrorDescription'),
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-foreground flex items-center gap-2">
          <QrCode className="h-5 w-5" />
          {t('tables.table.qrCode')}
        </h2>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyLink}
            title={t('tables.qr.copyLink')}
          >
            {copied ? (
              <Check className="h-4 w-4 text-green-600" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {/* QR Code Display */}
      <div className="flex justify-center items-start mb-4">
        <div className="rounded-lg border-2 border-border border-gray-200 dark:border-[var(--color-border)] bg-white p-4 w-64 h-64">
          <QRCode data={qrUrl} robustness="H" />
        </div>
      </div>

      {/* Download Options */}
      <div className="space-y-4 bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg p-4">
        <div className="space-y-2">
          <Label htmlFor="label-format" className="text-sm font-medium">
            {t('tables.qr.labelFormat')}
          </Label>
          <Select value={labelFormat} onValueChange={(value) => setLabelFormat(value as LabelFormat)}>
            <SelectTrigger id="label-format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.keys(LABEL_FORMATS).map((key) => (
                <SelectItem key={key} value={key}>
                  {t(`tables.qr.formats.${key}.name`)} - {t(`tables.qr.formats.${key}.description`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="qr-size" className="text-sm font-medium">
            {t('tables.qr.qrSize')}
          </Label>
          <Select value={qrSize} onValueChange={(value) => setQrSize(value as QRSize)}>
            <SelectTrigger id="qr-size">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="xs">{t('tables.qr.sizeXS')}</SelectItem>
              <SelectItem value="sm">{t('tables.qr.sizeSM')}</SelectItem>
              <SelectItem value="md">{t('tables.qr.sizeMD')}</SelectItem>
              <SelectItem value="lg">{t('tables.qr.sizeLG')}</SelectItem>
              <SelectItem value="xl">{t('tables.qr.sizeXL')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center space-x-2">
          <Checkbox
            id="include-instructions"
            checked={includeInstructions}
            onCheckedChange={(checked) => setIncludeInstructions(checked as boolean)}
          />
          <Label
            htmlFor="include-instructions"
            className="text-sm font-normal cursor-pointer"
          >
            {t('tables.qr.includeInstructions')}
          </Label>
        </div>
      </div>

      {/* Download Button */}
      <div className="space-y-2">
        <Button
          type="button"
          variant="default"
          size="md"
          className="w-full bg-tasteo-gradient-primary"
          onClick={handleDownload}
          disabled={downloading}
        >
          <Download className="mr-2 h-4 w-4" />
          {downloading ? t('tables.qr.downloading') : t('tables.qr.download')}
        </Button>

        <p className="text-xs text-gray-500 dark:text-muted-foreground text-center">
          {t('tables.qr.downloadInfo')}
        </p>
      </div>
    </div>
  )
}

export function DeleteTableDialog({ open, onOpenChange, table, onConfirm, isLoading }: DeleteTableDialogProps) {
  const t = useTranslations()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('tables.actions.deleteTable')}</DialogTitle>
          <DialogDescription>
            {t('tables.dialogs.delete.message', { number: table?.table_number ?? '' })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.buttons.cancel')}
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isLoading}
          >
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('tables.actions.deleteTable')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
} 