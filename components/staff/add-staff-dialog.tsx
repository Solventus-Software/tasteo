"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Plus, Loader2, Mail, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { StaffRole } from "./types"
import { PERMISSION_TEMPLATES, PermissionSet, PermissionKey } from "@/lib/rbac/permissions"
import { useTranslations } from 'next-intl'
import { useServices } from "@/lib/hooks/use-services"

type AddStaffFormData = {
  email: string;
  role: 'admin' | 'restaurant_owner' | 'manager' | 'employee';
  permissions: Record<string, boolean>;
}

interface AddStaffDialogProps {
  onAddStaff: (data: AddStaffFormData) => Promise<void>
  onSendInvitation?: (data: AddStaffFormData) => Promise<void>
  isLoading?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

const defaultPermissions: PermissionSet = PERMISSION_TEMPLATES.employee

export function AddStaffDialog({ onAddStaff, onSendInvitation, isLoading = false, open: controlledOpen, onOpenChange }: AddStaffDialogProps) {
  const t = useTranslations('staff')
  const { email: emailEnabled } = useServices()
  const [internalOpen, setInternalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'existing' | 'invite'>('invite')

  // Use controlled state if provided, otherwise use internal state
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen
  const setOpen = onOpenChange !== undefined ? onOpenChange : setInternalOpen

  const addStaffSchema = z.object({
    email: z.string().email(t('dialogs.add.invalidEmail')),
    role: z.enum(['admin', 'restaurant_owner', 'manager', 'employee']),
    permissions: z.record(z.string(), z.boolean()),
  })

  const roleConfig = {
    admin: t('filters.admin'),
    restaurant_owner: t('filters.owner'),
    manager: t('filters.manager'),
    employee: t('filters.employee')
  }

  const form = useForm<AddStaffFormData>({
    resolver: zodResolver(addStaffSchema),
    defaultValues: {
      email: "",
      role: "employee",
      permissions: defaultPermissions,
    },
  })


  const handleRoleChange = (role: StaffRole) => {
    form.setValue("role", role)
    // Use permission templates from the centralized permissions system
    form.setValue("permissions", PERMISSION_TEMPLATES[role])
  }

  const onSubmit = async (data: AddStaffFormData) => {
    try {
      if (activeTab === 'invite' && onSendInvitation) {
        await onSendInvitation(data)
      } else {
        await onAddStaff(data)
      }
      form.reset()
      setOpen(false)
    } catch (error) {
      console.error("Error adding staff member:", error)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="md" className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8">
          <Plus className="mr-2 h-4 w-4" />
          {t('dialogs.add.button')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[525px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('dialogs.add.title')}</DialogTitle>
          <DialogDescription>
            {emailEnabled ? t('dialogs.add.description') : t('dialogs.add.descriptionLink')}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'existing' | 'invite')}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="invite" className="flex items-center gap-2">
              <Mail className="h-4 w-4" />
              {t('dialogs.add.sendInvitation')}
            </TabsTrigger>
            <TabsTrigger value="existing" className="flex items-center gap-2">
              <UserPlus className="h-4 w-4" />
              {t('dialogs.add.existingUser')}
            </TabsTrigger>
          </TabsList>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-4">
              <TabsContent value="invite" className="space-y-4 mt-0">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4">
                  <p className="text-sm text-blue-800">
                    {emailEnabled ? t('dialogs.add.inviteInfo') : t('dialogs.add.inviteInfoLink')}
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('dialogs.add.emailLabel')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('dialogs.add.emailPlaceholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {emailEnabled ? t('dialogs.add.inviteDescription') : t('dialogs.add.inviteDescriptionLink')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent value="existing" className="space-y-4 mt-0">
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                  <p className="text-sm text-amber-800">
                    {t('dialogs.add.existingInfo')}
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('dialogs.add.emailLabel')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('dialogs.add.emailPlaceholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {t('dialogs.add.existingDescription')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('dialogs.add.roleLabel')}</FormLabel>
                  <Select onValueChange={handleRoleChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={t('dialogs.add.selectRole')} />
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

            <div className="space-y-3">
              <FormLabel>{t('dialogs.add.permissionsLabel')}</FormLabel>
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(defaultPermissions).map(([permission]) => (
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
                        <FormLabel className="text-base font-normal">
                          {t(`dialogs.add.permissions.${permission as PermissionKey}`)}
                        </FormLabel>
                      </FormItem>
                    )}
                  />
                ))}
              </div>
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
                  {t('dialogs.add.cancel')}
                </Button>
                <Button 
                  type="submit" 
                  size="md"
                  disabled={isLoading}
                  className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8"
                >
                  {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {activeTab === 'invite' ? t('dialogs.add.sendInvitationButton') : t('dialogs.add.addStaffButton')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
