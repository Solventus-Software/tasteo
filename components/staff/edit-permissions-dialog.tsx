"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Settings2, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
} from "@/components/ui/form"
import { Checkbox } from "@/components/ui/checkbox"
import { StaffMember } from "./types"
import { PermissionSet } from "@/lib/rbac/permissions"
import { usePermissions } from "@/lib/hooks/use-permissions"
import { useTranslations } from 'next-intl'

const editPermissionsSchema = z.object({
  permissions: z.record(z.string(), z.boolean()),
})

type EditPermissionsFormData = z.infer<typeof editPermissionsSchema>

interface EditPermissionsDialogProps {
  staffMember: StaffMember
  onSave: (permissions: PermissionSet) => Promise<void>
  isLoading?: boolean
}

export function EditPermissionsDialog({
  staffMember,
  onSave,
  isLoading = false
}: EditPermissionsDialogProps) {
  const t = useTranslations('staff')
  const [open, setOpen] = useState(false)
  const { can } = usePermissions()

  const permissionLabels: Record<string, string> = {
    dashboard: t('dialogs.add.permissions.dashboard'),
    register: t('dialogs.add.permissions.register'),
    orders: t('dialogs.add.permissions.orders'),
    menu: t('dialogs.add.permissions.menu'),
    tables: t('dialogs.add.permissions.tables'),
    analytics: t('dialogs.add.permissions.analytics'),
    staff: t('dialogs.add.permissions.staff'),
    settings: t('dialogs.add.permissions.settings'),
    inventory: t('dialogs.add.permissions.inventory'),
  }

  // IMPORTANT: All hooks must be called before any conditional returns
  const form = useForm<EditPermissionsFormData>({
    resolver: zodResolver(editPermissionsSchema),
    defaultValues: {
      permissions: staffMember.permissions || {
        dashboard: false,
        register: false,
        orders: false,
        menu: false,
        tables: false,
        analytics: false,
        staff: false,
        settings: false,
        inventory: false,
      },
    },
  })

  // Only users with 'staff' permission can edit permissions
  if (!can.staff) {
    return null
  }

  const onSubmit = async (data: EditPermissionsFormData) => {
    try {
      await onSave(data.permissions as PermissionSet)
      setOpen(false)
    } catch (error) {
      console.error("Error updating permissions:", error)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" title={t('dialogs.editPermissions.editPermissionsTooltip')}>
          <Settings2 className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{t('dialogs.editPermissions.title')}</DialogTitle>
          <DialogDescription>
            {t('dialogs.editPermissions.description', { 
              name: `${staffMember.user?.first_name || ''} ${staffMember.user?.last_name || ''}`.trim() 
            })}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-3">
              <FormLabel className="dark:text-foreground">{t('dialogs.editPermissions.accessPermissions')}</FormLabel>
              <div className="grid grid-cols-2 gap-3">
                {Object.keys(permissionLabels).map((permission) => (
                  <FormField
                    key={permission}
                    control={form.control}
                    name={`permissions.${permission}`}
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            className="h-6 w-6"
                          />
                        </FormControl>
                        <FormLabel className="text-base font-normal dark:text-foreground">
                          {permissionLabels[permission]}
                        </FormLabel>
                      </FormItem>
                    )}
                  />
                ))}
              </div>
              <FormDescription className="dark:text-muted-foreground">
                {t('dialogs.editPermissions.selectPermissions')}
              </FormDescription>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setOpen(false)}
                disabled={isLoading}
                className="px-8"
              >
                {t('dialogs.editPermissions.cancel')}
              </Button>
              <Button 
                type="submit" 
                size="md"
                disabled={isLoading}
                className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8"
              >
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('dialogs.editPermissions.saveChanges')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
