"use client"

import {
  Edit,
  Trash2,
  MoreHorizontal,
  Phone,
  Mail,
  Clock,
  Shield,
  Settings,
  UserCheck,
  Loader2
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { StaffMember, StaffRole } from "./types"
import { PermissionSet } from "@/lib/rbac/permissions"
import { EditPermissionsDialog } from "./edit-permissions-dialog"
import { useLocale, useTranslations } from 'next-intl'
import { dateLocale } from '@/lib/utils/date-fns-locale'

interface StaffTableProps {
  staffMembers: StaffMember[]
  restaurantOwnerId?: string
  isLoading?: boolean
  onEdit: (member: StaffMember) => void
  onToggleStatus: (member: StaffMember) => void
  onRemove: (member: StaffMember) => void
  onUpdatePermissions?: (memberId: string, permissions: PermissionSet) => Promise<void>
}

// Role and status configs will be created inside component to use translations

export function StaffTable({
  staffMembers = [],
  restaurantOwnerId,
  isLoading = false,
  onEdit,
  onToggleStatus,
  onRemove,
  onUpdatePermissions
}: StaffTableProps) {
  const t = useTranslations('staff')
  const locale = useLocale()
  const activeStaff = staffMembers.filter(m => m.is_active)

  const roleConfig = {
    admin: {
      label: t('filters.admin'),
      color: "bg-red-100 text-red-800 hover:bg-red-100 hover:text-red-800",
      icon: Shield
    },
    restaurant_owner: {
      label: t('filters.owner'),
      color: "bg-yellow-100 text-yellow-800 hover:bg-yellow-100 hover:text-yellow-800",
      icon: Shield
    },
    manager: {
      label: t('filters.manager'),
      color: "bg-blue-100 text-blue-800 hover:bg-blue-100 hover:text-blue-800",
      icon: Settings
    },
    employee: {
      label: t('filters.employee'),
      color: "bg-green-100 text-green-800 hover:bg-green-100 hover:text-green-800",
      icon: UserCheck
    },
    // Add fallback for unknown roles
    default: {
      label: t('table.unknown'),
      color: "bg-gray-100 text-gray-800 hover:bg-gray-100 hover:text-gray-800",
      icon: Shield
    }
  }

  const statusConfig = {
    active: {
      label: t('status.active'),
      color: "bg-green-100 text-green-800 hover:bg-green-100 hover:text-green-800"
    },
    inactive: {
      label: t('status.inactive'),
      color: "bg-gray-100 text-gray-800 hover:bg-gray-100 hover:text-gray-800"
    }
  }

  // Debug: Log the staff members data
  if (process.env.NODE_ENV === 'development') {
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>{t('table.title')}</CardTitle>
            <CardDescription>
              {t('table.membersFound', { count: staffMembers.length })}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">
              {activeStaff.length} {t('table.active')}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* Mobile card layout */}
        <div className="sm:hidden space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8">
              <Loader2 className="h-4 w-4 animate-spin text-gray-500" />
              <span className="text-gray-500">{t('table.loading')}</span>
            </div>
          ) : staffMembers.length === 0 ? (
            <div className="text-center py-8 text-gray-500">{t('table.empty')}</div>
          ) : (
            staffMembers.map((member) => {
              const memberRole = member.role || 'default'
              const role = roleConfig[memberRole as StaffRole] || roleConfig.default
              const status = statusConfig[member.is_active ? 'active' : 'inactive']
              const RoleIcon = role.icon
              const targetIsActualOwner = restaurantOwnerId && member.user_id === restaurantOwnerId
              const targetHasOwnerRole = member.role === 'restaurant_owner'
              const isOwner = targetIsActualOwner || targetHasOwnerRole

              return (
                <div key={member._id} className="border border-gray-200 dark:border-[var(--color-border)] rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="h-10 w-10 shrink-0">
                        <AvatarImage src={member.user?.avatar_url || ""} />
                        <AvatarFallback>
                          {member.user?.first_name?.[0] || 'U'}{member.user?.last_name?.[0] || 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="font-medium truncate">
                          {member.user?.first_name || t('table.unknown')} {member.user?.last_name || t('table.unknown')}
                        </div>
                        <div className="text-sm text-gray-500 truncate">{member.user?.email || t('table.noEmail')}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onUpdatePermissions && !isOwner && (
                        <EditPermissionsDialog
                          staffMember={member}
                          onSave={(permissions) => onUpdatePermissions(member._id, permissions)}
                        />
                      )}
                      {!isOwner && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>{t('table.actions')}</DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => onEdit(member)}>
                              <Edit className="mr-2 h-4 w-4" />
                              {t('table.changeRole')}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onToggleStatus(member)}>
                              <Shield className="mr-2 h-4 w-4" />
                              {member.is_active ? t('table.deactivate') : t('table.activate')}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive" onClick={() => onRemove(member)}>
                              <Trash2 className="mr-2 h-4 w-4" />
                              {t('table.delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge className={role.color}>
                      <RoleIcon className="mr-1 h-3 w-3" />
                      {role.label}
                    </Badge>
                    <Badge className={status.color}>
                      {status.label}
                    </Badge>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Desktop table layout */}
        <div className="hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.member')}</TableHead>
              <TableHead>{t('table.role')}</TableHead>
              <TableHead>{t('table.status')}</TableHead>
              <TableHead>{t('table.lastActivity')}</TableHead>
              <TableHead>{t('table.contact')}</TableHead>
              <TableHead>{t('table.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  <div className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-gray-500" />
                    <span className="text-gray-500">{t('table.loading')}</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : staffMembers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                  {t('table.empty')}
                </TableCell>
              </TableRow>
            ) : (
              staffMembers.map((member) => {
                const memberRole = member.role || 'default'
                const role = roleConfig[memberRole as StaffRole] || roleConfig.default
                const status = statusConfig[member.is_active ? 'active' : 'inactive']
                const RoleIcon = role.icon
                const targetIsActualOwner = restaurantOwnerId && member.user_id === restaurantOwnerId;
                const targetHasOwnerRole = member.role === 'restaurant_owner';
                const isOwner = targetIsActualOwner || targetHasOwnerRole;

              return (
                <TableRow key={member._id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={member.user?.avatar_url || ""} />
                        <AvatarFallback>
                          {member.user?.first_name?.[0] || 'U'}{member.user?.last_name?.[0] || 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="font-medium">
                          {member.user?.first_name || t('table.unknown')} {member.user?.last_name || t('table.unknown')}
                        </div>
                        <div className="text-sm text-gray-500">{member.user?.email || t('table.noEmail')}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge className={role.color}>
                      <RoleIcon className="mr-1 h-3 w-3" />
                      {role.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge className={status.color}>
                      {status.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-gray-400" />
                        <span className="text-sm">
                          {new Date(member.updated_at).toLocaleDateString(dateLocale(locale), {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric'
                          })}
                        </span>
                      </div>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      {member.user?.phone && (
                        <div className="flex items-center gap-2 text-sm">
                          <Phone className="h-3 w-3 text-gray-400" />
                          {member.user.phone}
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-sm">
                        <Mail className="h-3 w-3 text-gray-400" />
                        {member.user?.email || t('table.noEmail')}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <TooltipProvider>
                      <div className="flex items-center gap-2">
                        {onUpdatePermissions && !isOwner && (
                          <EditPermissionsDialog
                            staffMember={member}
                            onSave={(permissions) => onUpdatePermissions(member._id, permissions)}
                          />
                        )}
                        {onUpdatePermissions && isOwner && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-block">
                                <Button variant="outline" size="sm" disabled className="cursor-not-allowed">
                                  <Settings className="h-4 w-4" />
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>{t('table.cannotEditOwnerPermissions')}</p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {isOwner ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-block">
                                <Button variant="ghost" size="sm" disabled className="cursor-not-allowed">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>{t('table.cannotEditOrDeleteOwner')}</p>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>{t('table.actions')}</DropdownMenuLabel>
                              <DropdownMenuItem onClick={() => onEdit(member)}>
                                <Edit className="mr-2 h-4 w-4" />
                                {t('table.changeRole')}
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => onToggleStatus(member)}>
                                <Shield className="mr-2 h-4 w-4" />
                                {member.is_active ? t('table.deactivate') : t('table.activate')}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => onRemove(member)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                {t('table.delete')}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </TooltipProvider>
                  </TableCell>
                </TableRow>
              )
              })
            )}
          </TableBody>
        </Table>
        </div>
      </CardContent>
    </Card>
  )
}
