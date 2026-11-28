"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2, UserCog } from "lucide-react"
import { Button } from "@/components/ui/button"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { StaffMember, StaffRole } from "./types"
import { useTranslations } from 'next-intl'

type EditRoleFormData = {
  role: 'admin' | 'restaurant_owner' | 'manager' | 'employee';
}

interface EditRoleDialogProps {
  staffMember: StaffMember | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (role: StaffRole) => Promise<void>
  isLoading?: boolean
}

export function EditRoleDialog({
  staffMember,
  open,
  onOpenChange,
  onSave,
  isLoading = false,
}: EditRoleDialogProps) {
  const t = useTranslations('staff')
  
  const editRoleSchema = z.object({
    role: z.enum(['admin', 'restaurant_owner', 'manager', 'employee']),
  })

  const roleConfig = {
    admin: t('filters.admin'),
    restaurant_owner: t('filters.owner'),
    manager: t('filters.manager'),
    employee: t('filters.employee')
  }

  const form = useForm<EditRoleFormData>({
    resolver: zodResolver(editRoleSchema),
    defaultValues: {
      role: "employee",
    },
  })

  // Update form when staff member changes
  useEffect(() => {
    if (staffMember) {
      form.reset({
        role: staffMember.role,
      })
    }
  }, [staffMember, form])

  const onSubmit = async (data: EditRoleFormData) => {
    if (!staffMember) return
    
    try {
      await onSave(data.role)
      form.reset()
      onOpenChange(false)
    } catch (error) {
      console.error("Error updating staff role:", error)
    }
  }

  const currentRoleLabel = staffMember 
    ? roleConfig[staffMember.role as StaffRole] || staffMember.role
    : ""
  
  const memberName = staffMember 
    ? `${staffMember.user?.first_name || ''} ${staffMember.user?.last_name || ''}`.trim()
    : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCog className="h-5 w-5" />
            {t('dialogs.editRole.title')}
          </DialogTitle>
          <DialogDescription>
            {staffMember && (
              <>
                {t('dialogs.editRole.description', { name: memberName, currentRole: currentRoleLabel })}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('dialogs.editRole.newRole')}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={t('dialogs.editRole.selectRole')} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {Object.entries(roleConfig).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
              >
                {t('dialogs.editRole.cancel')}
              </Button>
              <Button 
                type="submit" 
                size="md" 
                disabled={isLoading}
                className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white"
              >
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('dialogs.editRole.saveChanges')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

