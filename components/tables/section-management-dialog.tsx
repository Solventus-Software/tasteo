"use client"

import { useState } from "react"
import { Plus, Trash2, Edit2, X, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InsetInput } from "@/components/ui/inset-input"
import { toast } from "sonner"
import { useCreateSectionConvex, useUpdateSectionConvex, useDeleteSectionConvex } from "@/lib/hooks/use-tables"
import { useTranslations } from 'next-intl'
import type { Section } from "./types"

interface SectionManagementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  sections: Section[]
  onSectionsChange: () => void
}

export function SectionManagementDialog({
  open,
  onOpenChange,
  restaurantId,
  sections,
  onSectionsChange,
}: SectionManagementDialogProps) {
  const t = useTranslations()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [newSectionName, setNewSectionName] = useState("")
  const [isCreating, setIsCreating] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const createSectionMutation = useCreateSectionConvex()
  const updateSectionMutation = useUpdateSectionConvex()
  const deleteSectionMutation = useDeleteSectionConvex()

  const handleCreate = async () => {
    if (!newSectionName.trim()) {
      toast.error(t('common.error'), {
        description: t('tables.dialogs.sections.nameRequired'),
      })
      return
    }

    setIsCreating(true)
    try {
      await createSectionMutation.mutateAsync({
        restaurantId,
        name: newSectionName.trim(),
        sortOrder: sections.length,
      })
      toast.success(t('tables.dialogs.sections.created'), {
        description: t('tables.dialogs.sections.createdDescription'),
      })
      setNewSectionName("")
      onSectionsChange()
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('tables.dialogs.sections.createError')
      toast.error(t('common.error'), {
        description: errorMessage,
      })
    } finally {
      setIsCreating(false)
    }
  }

  const handleStartEdit = (section: Section) => {
    setEditingId(section._id)
    setEditName(section.name)
  }

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) {
      toast.error(t('common.error'), {
        description: t('tables.dialogs.sections.nameRequired'),
      })
      return
    }

    setIsUpdating(true)
    try {
      await updateSectionMutation.mutateAsync({
        id,
        name: editName.trim(),
      })
      toast.success(t('tables.dialogs.sections.updated'), {
        description: t('tables.dialogs.sections.updatedDescription'),
      })
      setEditingId(null)
      setEditName("")
      onSectionsChange()
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('tables.dialogs.sections.updateError')
      toast.error(t('common.error'), {
        description: errorMessage,
      })
    } finally {
      setIsUpdating(false)
    }
  }

  const handleCancelEdit = () => {
    setEditingId(null)
    setEditName("")
  }

  const handleDelete = async (id: string) => {
    if (!confirm(t('tables.dialogs.sections.deleteConfirm'))) {
      return
    }

    setIsDeleting(true)
    try {
      await deleteSectionMutation.mutateAsync({ id })
      toast.success(t('tables.dialogs.sections.deleted'), {
        description: t('tables.dialogs.sections.deletedDescription'),
      })
      onSectionsChange()
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('tables.dialogs.sections.deleteError')
      toast.error(t('common.error'), {
        description: errorMessage,
      })
    } finally {
      setIsDeleting(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 bg-neutral-100 dark:bg-[var(--color-background)]">
      {/* Minimalistic Header */}
      <div className="border-b border-neutral-200 dark:border-[var(--color-border)] bg-neutral-100 dark:bg-[var(--color-background)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={() => onOpenChange(false)} className="text-neutral-700 dark:text-neutral-200">
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-foreground">
                {t('tables.dialogs.sections.title')}
              </h1>
              <p className="text-neutral-600 dark:text-muted-foreground mt-1">
                {t('tables.dialogs.sections.description')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => onOpenChange(false)}
              className="px-8 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-[var(--color-border)]"
            >
              {t('common.close')}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto bg-neutral-100 dark:bg-[var(--color-background)]">
        <div className="max-w-4xl mx-auto p-6 pb-12">
          <div className="space-y-6">
            {/* Create New Section */}
            <div>
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-foreground mb-4">{t('tables.dialogs.sections.addSection')}</h2>
              <div className="flex gap-4 items-end">
                <div className="flex-1">
                  <InsetInput
                    label={t('tables.dialogs.sections.sectionName')}
                    value={newSectionName}
                    onChange={(e) => setNewSectionName(e.target.value)}
                    placeholder={t('tables.dialogs.sections.sectionNamePlaceholder')}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleCreate()
                      }
                    }}
                  />
                </div>
                <Button
                  onClick={handleCreate}
                  disabled={isCreating || !newSectionName.trim()}
                  size="md"
                  className="bg-tasteo-gradient-primary text-white h-[66px] px-8 shrink-0"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {t('common.saving')}
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 mr-2" />
                      {t('common.add')}
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Sections List */}
            <div className="border-t border-neutral-200 dark:border-[var(--color-border)] pt-6">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-foreground mb-4">{t('common.existingSections')}</h2>
              {sections.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-neutral-500 dark:text-muted-foreground">
                    {t('tables.dialogs.sections.noSections')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sections.map((section) => (
                    <div
                      key={section._id}
                      className="flex items-center gap-3 p-4 border border-neutral-200 dark:border-[var(--color-border)] rounded-lg hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] transition-colors bg-white dark:bg-[var(--color-card)]"
                    >
                      {editingId === section._id ? (
                        <>
                          <div className="flex-1">
                            <InsetInput
                              label={t('tables.dialogs.sections.sectionName')}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  handleSaveEdit(section._id)
                                } else if (e.key === "Escape") {
                                  handleCancelEdit()
                                }
                              }}
                              autoFocus
                            />
                          </div>
                          <Button
                            size="md"
                            variant="outline"
                            onClick={() => handleSaveEdit(section._id)}
                            disabled={isUpdating}
                            className="px-6 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-[var(--color-border)]"
                          >
                            {isUpdating ? t('common.saving') : t('common.save')}
                          </Button>
                          <Button
                            size="md"
                            variant="outline"
                            onClick={handleCancelEdit}
                            className="px-6 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-[var(--color-border)]"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <>
                          <span className="flex-1 text-base font-medium text-neutral-900 dark:text-foreground">{section.name}</span>
                          <Button
                            size="md"
                            variant="ghost"
                            onClick={() => handleStartEdit(section)}
                            className="px-4 text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)]"
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            size="md"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              handleDelete(section._id);
                            }}
                            disabled={isDeleting}
                            className="px-4 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 dark:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

