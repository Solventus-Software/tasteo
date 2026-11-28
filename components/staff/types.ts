// Staff Management Types
// Uses Convex Doc types as the source of truth

import type { Id } from '@/convex/_generated/dataModel';
import type { StaffMemberWithRelations, InvitationWithRelations } from '@/convex/staff';

// =============================================================================
// Re-export Convex types for use in components
// =============================================================================

/**
 * StaffMember type derived from Convex staff query return type.
 * Uses _id as the primary identifier (Convex convention).
 */
export type StaffMember = StaffMemberWithRelations;

/**
 * Staff invitation type derived from Convex invitation query return type.
 */
export type StaffInvitation = InvitationWithRelations;

/**
 * StaffMember with additional activity tracking fields.
 */
export interface StaffMemberWithActivity extends StaffMember {
  last_activity?: number;
  is_online?: boolean;
}

// =============================================================================
// Enums
// =============================================================================

export type StaffRole = 'admin' | 'restaurant_owner' | 'manager' | 'employee';

// =============================================================================
// Form Types (camelCase for React Hook Form compatibility)
// =============================================================================

export interface AddStaffMemberFormData {
  email: string;
  role: StaffRole;
  permissions: Record<string, boolean>;
}

export interface UpdateStaffMemberFormData {
  role?: StaffRole;
  permissions?: Record<string, boolean>;
  is_active?: boolean;
}

// =============================================================================
// Role Configuration
// =============================================================================

export interface RoleConfig {
  label: string;
  color: string;
  icon: string;
  defaultPermissions: string[];
}

// =============================================================================
// Statistics
// =============================================================================

export interface StaffStatistics {
  total: number;
  active: number;
  inactive: number;
  online: number;
  byRole: Record<StaffRole, number>;
}

// =============================================================================
// Filters
// =============================================================================

export interface StaffFilters {
  search?: string;
  role?: StaffRole | 'all';
  status?: 'active' | 'inactive' | 'all';
}

// =============================================================================
// Activity Log
// =============================================================================

export interface StaffActivity {
  _id: Id<'activity_logs'>;
  staff_member_id: Id<'users'>;
  action: string;
  resource_type: string;
  resource_id?: string;
  details?: Record<string, unknown>;
  created_at: number;
  user: {
    first_name: string | null;
    last_name: string | null;
    avatar_url?: string | null;
  } | null;
}
