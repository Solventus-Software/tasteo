import { msg } from '@/lib/i18n/msg'

/**
 * Subscription utility functions
 * Provides consistent display name mapping for subscription plans
 */

/**
 * Maps database plan names to user-friendly display names
 * This ensures UI consistency regardless of database naming
 * 
 * @param dbPlanName - The plan name from the database
 * @returns The display-friendly plan name
 */
export function getDisplayPlanName(dbPlanName: string | undefined): string {
  if (!dbPlanName) return msg('Sin Plan')
  
  const lowerName = dbPlanName.toLowerCase()
  
  // Map Basic/Starter to Basic for display
  if (lowerName.includes('basic') || lowerName.includes('starter')) {
    return 'Basic'
  }
  
  // Map Pro variations to Pro
  if (lowerName.includes('pro')) {
    return 'Pro'
  }
  
  // Return original name if no match found
  return dbPlanName
}

/**
 * Gets the internal plan key used for grouping
 * This is used by the backend to group monthly/annual variants
 * 
 * @param dbPlanName - The plan name from the database
 * @returns The internal plan key (e.g., 'Basic', 'Pro')
 */
export function getPlanGroupKey(dbPlanName: string): string {
  const lowerName = dbPlanName.toLowerCase()
  
  if (lowerName.includes('basic') || lowerName.includes('starter')) {
    return 'Basic'
  }
  
  if (lowerName.includes('pro')) {
    return 'Pro'
  }
  
  // Default to capitalized version of the name
  return dbPlanName.charAt(0).toUpperCase() + dbPlanName.slice(1)
}

