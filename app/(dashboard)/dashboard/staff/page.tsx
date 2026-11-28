"use client"

import { msg } from "@/lib/i18n/msg"
import { useState, useRef, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { toast } from "@/lib/utils/toast"
import {
  StaffStatisticsCards,
  StaffTable,
  StaffFilters,
  AddStaffDialog,
  EditRoleDialog,
  StaffMember,
  StaffRole,
  AddStaffMemberFormData
} from "@/components/staff"
import { InvitationsTable } from "@/components/staff/invitations-table"
import { InviteLinkDialog } from "@/components/staff/invite-link-dialog"
import { useServices } from "@/lib/hooks/use-services"
import { PermissionSet } from "@/lib/rbac/permissions"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Users, Mail } from "lucide-react"
import {
  useStaffPageData,
  useAddStaffMember,
  useUpdateStaffMember,
  useRemoveStaffMember,
  useInvitations,
  useCreateInvitation,
  useResendInvitation,
  useInvitationLink,
  useCancelInvitation,
  useRevokeInvitation,
} from "@/lib/hooks/use-staff"
import { useQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useUser } from "@/lib/hooks/use-user"
import { useTranslations } from 'next-intl'


export default function StaffPage() {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedRole, setSelectedRole] = useState<StaffRole | 'all'>("all")
  const [editRoleDialogOpen, setEditRoleDialogOpen] = useState(false)
  const [selectedStaffMember, setSelectedStaffMember] = useState<StaffMember | null>(null)
  const [addStaffDialogOpen, setAddStaffDialogOpen] = useState(false)
  const { selectedRestaurant } = useRestaurantStore()
  const { user } = useUser()

  // Open modal from URL parameter
  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setAddStaffDialogOpen(true)
    }
  }, [searchParams])

  // Fetch full restaurant data to get owner_id (persisted store only has id, name, slug)
  const restaurantId = selectedRestaurant?._id as Id<"restaurants"> | undefined
  const restaurantData = useQuery(
    api.restaurants.getById,
    restaurantId ? { restaurantId } : "skip"
  )

  // Get restaurant owner ID for protecting owner from editing/removal
  // Use restaurantData first (has owner_id), fallback to selectedRestaurant
  const restaurantOwnerId = restaurantData?.owner_id || selectedRestaurant?.owner_id
  // Check if current user is the actual restaurant owner
  const currentUserIsActualOwner = restaurantOwnerId && user?.id === restaurantOwnerId

  // Track if we've ever successfully loaded data
  const hasLoadedDataRef = useRef(false)

  // Use optimized staff page data hook
  const {
    staffMembers = [],
    statistics,
    staffLoading,
    staffError,
    refetch: refetchStaff
  } = useStaffPageData({
    search: searchQuery || undefined,
    role: selectedRole !== 'all' ? selectedRole : undefined,
  })

  // Mark that we've loaded data once we have staff members
  useEffect(() => {
    if (staffMembers.length > 0 || statistics) {
      hasLoadedDataRef.current = true
    }
  }, [staffMembers.length, statistics])

  // Track if this is the initial load (no data yet) vs filter change (has data, just refetching)
  // Only show fullscreen loader if we've never loaded data before
  const isInitialLoad = staffLoading && !hasLoadedDataRef.current && !staffError
  const isFilterLoading = staffLoading && hasLoadedDataRef.current

  // Fetch invitations via Convex
  const { invitations } = useInvitations()

  // Invitation mutations via Convex
  const { createInvitation, isLoading: createInvitationLoading } = useCreateInvitation()
  const { resendInvitation, isLoading: resendInvitationLoading } = useResendInvitation()
  const getInvitationLink = useInvitationLink()
  const { email: emailEnabled } = useServices()
  const [invitationUrl, setInvitationUrl] = useState<string | null>(null)
  const { cancelInvitation, isLoading: cancelInvitationLoading } = useCancelInvitation()
  const { revokeInvitation, isLoading: revokeInvitationLoading } = useRevokeInvitation()

  // Debug: Log staff data
  if (process.env.NODE_ENV === 'development') {
  }

  const {
    addStaffMember,
    isLoading: addLoading
  } = useAddStaffMember()

  const {
    updateStaffMember,
    isLoading: updateLoading
  } = useUpdateStaffMember()

  const {
    removeStaffMember
  } = useRemoveStaffMember()

  // Handlers
  const handleAddStaff = async (data: AddStaffMemberFormData) => {
    try {
      await addStaffMember(data)
      toast.success(t('staff.toasts.staffAdded'), {
        description: t('staff.toasts.staffAddedDescription'),
      })
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.toasts.addError'),
      })
    }
  }

  const handleSendInvitation = async (data: AddStaffMemberFormData) => {
    if (!selectedRestaurant?._id) return

    try {
      const invitation = await createInvitation({
        email: data.email,
        role: data.role,
        permissions: data.permissions,
      })

      if (!invitation.emailed) {
        toast.success(t('staff.toasts.invitationCreated'))
        await handleInvitationLink(invitation._id)
        return
      }
      toast.success(t('staff.toasts.invitationSent'), {
        description: t('staff.toasts.invitationSentDescription', { email: data.email }),
      })
      // Convex auto-refetches - no manual refetch needed
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.toasts.inviteError'),
      })
    }
  }

  const handleInvitationLink = async (invitationId: string) => {
    try {
      setInvitationUrl(await getInvitationLink(invitationId))
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.invitations.linkError'),
      })
    }
  }

  const handleResendInvitation = async (invitationId: string) => {
    if (!selectedRestaurant?._id) return

    try {
      await resendInvitation(invitationId)
      // Convex auto-refetches
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.invitations.resendError'),
      })
    }
  }

  const handleCancelInvitation = async (invitationId: string) => {
    if (!selectedRestaurant?._id) return

    try {
      await cancelInvitation(invitationId)
      // Convex auto-refetches
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.invitations.cancelError'),
      })
    }
  }

  const handleRevokeInvitation = async (invitationId: string) => {
    if (!selectedRestaurant?._id) return

    try {
      await revokeInvitation(invitationId)
      // Convex auto-refetches both invitations and staff
    } catch (error: unknown) {
      toast.error(msg("Error"), {
        description: error instanceof Error ? error.message : t('staff.invitations.revokeError'),
      })
    }
  }

  const handleEditStaff = (member: StaffMember) => {
    // Check if target is the actual restaurant owner
    const targetIsActualOwner = restaurantOwnerId && member.user_id === restaurantOwnerId;
    // Check if target has restaurant_owner role
    const targetHasOwnerRole = member.role === 'restaurant_owner';
    
    // If target is the actual owner, only the actual owner can edit them
    if (targetIsActualOwner && !currentUserIsActualOwner) {
      toast.error(msg("Error"), {
        description: t('staff.errors.cannotModifyOwner'),
      })
      return
    }

    // If target has restaurant_owner role, only the actual owner can edit them
    if (targetHasOwnerRole && !currentUserIsActualOwner) {
      toast.error(msg("Error"), {
        description: t('staff.errors.onlyOwnerCanModify'),
      })
      return
    }
    
    setSelectedStaffMember(member)
    setEditRoleDialogOpen(true)
  }

  const handleUpdateRole = async (role: StaffRole) => {
    if (!selectedStaffMember) return

    // Check if target is the actual restaurant owner
    const targetIsActualOwner = restaurantOwnerId && selectedStaffMember.user_id === restaurantOwnerId;
    // Check if target has restaurant_owner role
    const targetHasOwnerRole = selectedStaffMember.role === 'restaurant_owner';

    // If target is the actual owner, only the actual owner can update them
    if (targetIsActualOwner && !currentUserIsActualOwner) {
      toast.error(t('staff.toasts.error'), {
        description: t('staff.toasts.cannotModifyOwnerPermissions'),
      })
      setEditRoleDialogOpen(false)
      setSelectedStaffMember(null)
      return
    }

    // If target has restaurant_owner role, only the actual owner can update them
    if (targetHasOwnerRole && !currentUserIsActualOwner) {
      toast.error(t('staff.toasts.error'), {
        description: t('staff.toasts.onlyOwnerCanModifyPermissions'),
      })
      setEditRoleDialogOpen(false)
      setSelectedStaffMember(null)
      return
    }

    try {
      await updateStaffMember(selectedStaffMember._id, {
        role,
      })
      toast.success(t('staff.toasts.roleUpdated'), {
        description: t('staff.toasts.roleUpdatedDescription', {
          name: `${selectedStaffMember.user?.first_name} ${selectedStaffMember.user?.last_name}`
        }),
      })
      setEditRoleDialogOpen(false)
      setSelectedStaffMember(null)
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.toasts.updateError'),
      })
    }
  }

  const handleToggleStatus = async (member: StaffMember) => {
    // Check if target is the actual restaurant owner
    const targetIsActualOwner = restaurantOwnerId && member.user_id === restaurantOwnerId;
    // Check if target has restaurant_owner role
    const targetHasOwnerRole = member.role === 'restaurant_owner';
    
    // If target is the actual owner, only the actual owner can toggle their status
    if (targetIsActualOwner && !currentUserIsActualOwner) {
      toast.error(t('staff.toasts.error'), {
        description: t('staff.toasts.cannotModifyOwnerStatus'),
      })
      return
    }
    
    // If target has restaurant_owner role, only the actual owner can toggle their status
    if (targetHasOwnerRole && !currentUserIsActualOwner) {
      toast.error(t('staff.toasts.error'), {
        description: t('staff.toasts.onlyOwnerCanModifyStatus'),
      })
      return
    }

    try {
      await updateStaffMember(member._id, {
        is_active: !member.is_active,
      })
      toast.success(t('staff.toasts.staffUpdated'), {
        description: t('staff.toasts.staffUpdatedDescription'),
      })
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.toasts.updateStaffError'),
      })
    }
  }

  const handleRemoveStaff = async (member: StaffMember) => {
    // Check if target is the actual restaurant owner
    const targetIsActualOwner = restaurantOwnerId && member.user_id === restaurantOwnerId;
    // Check if target has restaurant_owner role
    const targetHasOwnerRole = member.role === 'restaurant_owner';

    // If target is the actual owner, only the actual owner can remove them
    if (targetIsActualOwner && !currentUserIsActualOwner) {
      toast.error(t('staff.toasts.error'), {
        description: t('staff.toasts.cannotRemoveOwner'),
      })
      return
    }

    // If target has restaurant_owner role, only the actual owner can remove them
    if (targetHasOwnerRole && !currentUserIsActualOwner) {
      toast.error(t('staff.toasts.error'), {
        description: t('staff.toasts.onlyOwnerCanRemove'),
      })
      return
    }

    const memberName = `${member.user?.first_name || t('staff.table.unknown')} ${member.user?.last_name || t('staff.table.unknown')}`
    if (confirm(t('staff.confirm.removeStaff', { name: memberName }))) {
      try {
        await removeStaffMember(member._id)
        toast.success(t('staff.toasts.staffRemoved'), {
          description: t('staff.toasts.staffRemovedDescription'),
        })
      } catch (error: unknown) {
        toast.error(t('staff.toasts.error'), {
          description: error instanceof Error ? error.message : t('staff.toasts.removeError'),
        })
      }
    }
  }

  const handleUpdatePermissions = async (memberId: string, permissions: PermissionSet) => {
    // Find the staff member to check if it's the owner
    const member = staffMembers.find((m: StaffMember) => m._id === memberId)
    if (member) {
      // Check if target is the actual restaurant owner
      const targetIsActualOwner = restaurantOwnerId && member.user_id === restaurantOwnerId;
      // Check if target has restaurant_owner role
      const targetHasOwnerRole = member.role === 'restaurant_owner';

      // If target is the actual owner, only the actual owner can modify their permissions
      if (targetIsActualOwner && !currentUserIsActualOwner) {
        toast.error(t('staff.toasts.error'), {
          description: t('staff.toasts.cannotModifyOwnerPermissions'),
        })
        return
      }

      // If target has restaurant_owner role, only the actual owner can modify their permissions
      if (targetHasOwnerRole && !currentUserIsActualOwner) {
        toast.error(t('staff.toasts.error'), {
          description: t('staff.toasts.onlyOwnerCanModifyPermissions'),
        })
        return
      }
    }

    try {
      await updateStaffMember(memberId, {
        permissions,
      })
      toast.success(t('staff.toasts.permissionsUpdated'), {
        description: t('staff.toasts.permissionsUpdatedDescription'),
      })
    } catch (error: unknown) {
      toast.error(t('staff.toasts.error'), {
        description: error instanceof Error ? error.message : t('staff.toasts.updatePermissionsError'),
      })
    }
  }

  // Only show fullscreen loading on initial load (when there's no data yet)
  if (isInitialLoad) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-2 text-gray-600 dark:text-muted-foreground">{t('staff.page.loading')}</p>
        </div>
      </div>
    )
  }

  if (staffError) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-red-600">{t('staff.page.errorLoading')}: {staffError.message}</p>
          <button 
            onClick={() => refetchStaff()}
            className="mt-4 px-4 py-2 bg-blue-500 dark:bg-blue-600 text-white rounded hover:bg-blue-600 dark:hover:bg-blue-700"
          >
            {t('staff.page.retry')}
          </button>
        </div>
      </div>
    )
  }

  const pendingInvitationsCount = invitations.filter((inv: { status: string }) => inv.status === 'pending').length

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('staff.pageTitle')}</h1>
          <p className="text-gray-600 dark:text-muted-foreground">{t('staff.page.description')}</p>
        </div>
        <AddStaffDialog
          onAddStaff={handleAddStaff}
          onSendInvitation={handleSendInvitation}
          isLoading={addLoading || createInvitationLoading}
          open={addStaffDialogOpen}
          onOpenChange={setAddStaffDialogOpen}
        />
      </div>

      {/* Statistics */}
      {statistics && <StaffStatisticsCards statistics={statistics} />}

      {/* Edit Role Dialog */}
      <EditRoleDialog
        staffMember={selectedStaffMember}
        open={editRoleDialogOpen}
        onOpenChange={setEditRoleDialogOpen}
        onSave={handleUpdateRole}
        isLoading={updateLoading}
      />

      {/* Tabs */}
      <Tabs defaultValue="staff" className="space-y-6">
        <TabsList className="h-12">
          <TabsTrigger value="staff" className="flex items-center gap-2 h-full">
            <Users className="h-4 w-4" />
            {t('staff.page.teamCount', { count: staffMembers.length })}
          </TabsTrigger>
          <TabsTrigger value="invitations" className="flex items-center gap-2 h-full">
            <Mail className="h-4 w-4" />
            {t('staff.page.invitations')}
            {pendingInvitationsCount > 0 && (
              <span className="ml-1 bg-blue-500 dark:bg-blue-600 text-white text-xs rounded-full px-2 py-0.5">
                {pendingInvitationsCount}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="staff" className="space-y-6">
          {/* Search and filters */}
          <StaffFilters
            searchQuery={searchQuery}
            selectedRole={selectedRole}
            onSearchChange={setSearchQuery}
            onRoleChange={setSelectedRole}
          />

          {/* Staff Table */}
          <StaffTable
            staffMembers={staffMembers}
            restaurantOwnerId={restaurantOwnerId}
            isLoading={isFilterLoading}
            onEdit={handleEditStaff}
            onToggleStatus={handleToggleStatus}
            onRemove={handleRemoveStaff}
            onUpdatePermissions={handleUpdatePermissions}
          />
        </TabsContent>

        <TabsContent value="invitations">
          <InvitationsTable
            invitations={invitations}
            onResend={emailEnabled ? handleResendInvitation : undefined}
            onCopyLink={handleInvitationLink}
            onCancel={handleCancelInvitation}
            onRevoke={handleRevokeInvitation}
            isLoading={resendInvitationLoading || cancelInvitationLoading || revokeInvitationLoading}
          />
        </TabsContent>
      </Tabs>

      <InviteLinkDialog
        url={invitationUrl}
        onClose={() => setInvitationUrl(null)}
        labels={{
          title: t('staff.invitations.linkTitle'),
          description: t('staff.invitations.linkDescription'),
          copy: t('staff.invitations.copyLink'),
          copied: t('staff.invitations.linkCopied'),
        }}
      />
    </div>
  )
} 