"use client"

import { useState, useEffect, useRef, useMemo } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import Link from "next/link"
import { AnimatePresence, motion } from "motion/react"
import {
  IconDashboard,
  IconShoppingBag,
  IconLayoutGrid,
  IconTrendingUp,
  IconUsers,
  IconSettings,
  IconCreditCard,
  IconUser,
  IconLogout,
  IconBuilding,
  IconSearch,
  IconArrowLeft,
  IconDeviceDesktop,
  IconReceipt,
  IconClipboardList,
  IconNotebook,
  IconTable,
  IconPalette,
  IconPlug,
  IconFileInvoice,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconPackage,
  IconMeat,
  IconTruckDelivery,
  IconCash,
} from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { CommandPalette, CommandPaletteRef } from "@/components/command-palette"
import { Restaurant } from "@/lib/store/restaurant-store"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { clearAllUserData } from "@/lib/utils/clear-user-data"
import { useClerk } from "@clerk/nextjs"
import { useRestaurants } from "@/lib/hooks/use-restaurants"
import { useUser } from "@/lib/hooks/use-user"
import { useUserRole } from "@/lib/hooks/use-user-role"
import { usePlanAccess } from "@/lib/hooks/use-plan-access"
import { routeFeature } from "@/lib/plan/route-features"
import { InvoicingNotice } from "@/components/invoices/invoicing-notice"
import { useSidebarStats } from "@/lib/hooks/use-sidebar-stats"
import { useServices } from "@/lib/hooks/use-services"
import { NotificationDropdown } from "@/components/notifications"
import { DashboardLanguageSwitcher } from "@/components/dashboard/dashboard-language-switcher"
import { usePermissions } from "@/lib/hooks/use-permissions"
import { SidebarProvider, SidebarBody, SidebarLink, useSidebar } from "@/components/ui/sidebar"
import { Logo, LogoIcon } from "@/components/ui/sidebar-logo"
import { FloatingSetupGuide } from "@/components/onboarding"
import { TasteoLoadingScreen } from "@/components/restaurant/tasteo-loading-screen"
import { useRegisterUIStore } from "@/lib/store/register-ui-store"

function MainContent({
  children,
  isPinned
}: {
  children: React.ReactNode
  isPinned: boolean
}) {
  const { open } = useSidebar()
  const pathname = usePathname()
  const isRegisterFullscreen = useRegisterUIStore((s) => s.isFullscreen)

  // Register page should use full width
  const isRegisterPage = pathname === '/dashboard/register'
  const hideMargin = isRegisterPage && isRegisterFullscreen

  return (
    <div
      className={cn(
        "flex flex-1 flex-col transition-all duration-300 min-w-0",
        // Only add margin when sidebar is pinned (not floating) and not fullscreen
        !hideMargin && isPinned && (open ? "lg:ml-[300px]" : "lg:ml-[80px]"),
        // If not pinned (floating), keep consistent margin for collapsed sidebar
        !hideMargin && !isPinned && "lg:ml-[80px]",
        "pt-14 lg:pt-0" // Account for fixed mobile header
      )}
    >
      {!isRegisterPage && <InvoicingNotice className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6 lg:px-8" />}

      {/* Page content */}
      <main className={cn("flex-1", !isRegisterPage && "py-6")}>
        {isRegisterPage ? (
          <div className="h-full">
            {children}
          </div>
        ) : (
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {children}
          </div>
        )}
      </main>
    </div>
  )
}

function PinToggleButton({
  isPinned,
  onPinToggle
}: {
  isPinned: boolean
  onPinToggle: () => void
}) {
  const t = useTranslations('dashboard.sidebar')
  const { open } = useSidebar()

  return (
    <div className={cn("hidden lg:flex items-center w-full py-2.5", open ? "justify-end px-2" : "justify-center px-2")}>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onPinToggle()
        }}
        className={cn(
          "flex items-center justify-center rounded-md transition-all duration-200 group",
          "hover:bg-neutral-200 dark:hover:bg-[var(--color-muted)]",
          open ? "w-10 h-10" : "w-10 h-10"
        )}
        aria-label={isPinned ? t('unpinSidebar') : t('pinSidebar')}
        title={isPinned ? t('unpinSidebarTooltip') : t('pinSidebarTooltip')}
      >
        {isPinned ? (
          <IconLayoutSidebarLeftExpand className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200 group-hover:text-neutral-900 dark:group-hover:text-neutral-100 transition-colors" />
        ) : (
          <IconLayoutSidebarLeftCollapse className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200 group-hover:text-neutral-900 dark:group-hover:text-neutral-100 transition-colors" />
        )}
      </button>
    </div>
  )
}

function SidebarLogo() {
  const { open } = useSidebar()
  return open ? <Logo /> : <LogoIcon />
}

function NavigationSection({
  navigation,
  pathname,
  activeSubmenu,
  setActiveSubmenu,
  onBackClick,
}: {
  navigation: Array<{
    label: string
    href: string
    icon: React.JSX.Element | React.ReactNode
    badge?: number | string
    locked?: boolean
    children?: Array<{
      label: string
      href: string
      icon: React.JSX.Element | React.ReactNode
      badge?: number | string
    }>
  }>
  pathname: string
  activeSubmenu: string | null
  setActiveSubmenu: (label: string | null) => void
  onBackClick?: (submenuLabel: string) => void
}) {
  const t = useTranslations('dashboard.sidebar')
  const { open, animate } = useSidebar()
  const [hash, setHash] = useState("")
  const hashCheckRef = useRef<string>("")

  // Get hash from URL - check on mount and on pathname/hash changes
  useEffect(() => {
    const updateHash = () => {
      if (typeof window !== 'undefined') {
        const currentHash = window.location.hash.replace('#', '')
        if (currentHash !== hashCheckRef.current) {
          hashCheckRef.current = currentHash
          setHash(currentHash)
        }
      }
    }
    // Initial hash check
    updateHash()
    // Listen for hash changes
    window.addEventListener('hashchange', updateHash)
    // Also check when pathname changes (for initial load with hash)
    updateHash()

    return () => {
      window.removeEventListener('hashchange', updateHash)
    }
  }, [pathname])

  return (
    <div className="mt-6 flex flex-col gap-2">
      <AnimatePresence mode="wait">
        {activeSubmenu ? (
          <motion.div
            key="submenu"
            initial={{ x: 300, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 300, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-2"
          >
            {/* Back button */}
            <button
              onClick={() => {
                setActiveSubmenu(null)
                // Track that user manually closed this submenu
                if (activeSubmenu && onBackClick) {
                  onBackClick(activeSubmenu)
                }
              }}
              className="flex items-center gap-2 py-2.5 rounded-md px-3 text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] transition-all duration-200"
            >
              <IconArrowLeft className="h-5 w-5 shrink-0" />
              <motion.span
                animate={{
                  display: animate ? (open ? "inline-block" : "none") : "inline-block",
                  opacity: animate ? (open ? 1 : 0) : 1,
                }}
                className="flex-1 text-center text-sm font-medium"
              >
                {navigation.find(nav => nav.href === activeSubmenu)?.label || t('back')}
              </motion.span>
              <div className="h-5 w-5 shrink-0" />
            </button>

            {/* Submenu items */}
            {navigation
              .find(nav => nav.href === activeSubmenu)
              ?.children?.map((child, idx) => {
                // Extract hash from child href
                const childHash = child.href.split('#')[1] || ''
                const childPath = child.href.split('#')[0]

                // Get current hash - prefer state, fallback to window.location for real-time accuracy
                const rawHash = typeof window !== 'undefined'
                  ? window.location.hash.replace('#', '')
                  : hash

                // Extract only the main tab part (before any query params like ?section=info)
                const currentHash = rawHash.split('?')[0]

                // Determine if this child is active
                let isActive = false

                if (childPath === '/dashboard/settings') {
                  // For settings children, check if we're on settings page and hash matches
                  // Default to 'restaurant' if no hash is present (matches settings page behavior)
                  const effectiveHash = currentHash || 'restaurant'
                  isActive = pathname === '/dashboard/settings' && effectiveHash === childHash
                } else {
                  // For other children (like Carta), check exact pathname match
                  isActive = pathname === child.href
                }
                
                return (
                  <SidebarLink
                    key={idx}
                    link={child}
                    isActive={isActive}
                  />
                )
              })}
          </motion.div>
        ) : (
          <motion.div
            key="mainmenu"
            initial={{ x: -300, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -300, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-2"
          >
            {navigation.map((item, idx) => {
              // For settings, check if we're on the settings page (with or without hash)
              const isActive = item.href === '/dashboard/settings' 
                ? pathname === '/dashboard/settings'
                : pathname === item.href

              // If item has children, make it clickable to drill down
              if (item.children && item.children.length > 0) {
                return (
                  <SidebarLink
                    key={idx}
                    link={item}
                    isActive={isActive}
                    onClick={() => setActiveSubmenu(item.href)}
                  />
                )
              }

              return (
                <SidebarLink
                  key={idx}
                  link={item}
                  isActive={isActive}
                />
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function MobileHeader({
  commandPaletteRef,
  restaurantId,
  showNotifications,
}: {
  commandPaletteRef: React.RefObject<CommandPaletteRef | null>
  restaurantId?: string
  showNotifications: boolean
}) {
  const t = useTranslations('dashboard.sidebar')
  return (
    <>
      <div className="shrink-0">
        <Logo />
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="flex-1 justify-start gap-2 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] h-9 min-w-0"
        onClick={() => commandPaletteRef.current?.open()}
        title={t('searchTooltip')}
      >
        <IconSearch className="h-4 w-4 shrink-0" />
        <span className="text-sm text-neutral-500 truncate">{t('search')}</span>
      </Button>
      {showNotifications && (
        <div className="shrink-0 md:hidden">
          <NotificationDropdown restaurantId={restaurantId} />
        </div>
      )}
    </>
  )
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const isRegisterFullscreen = useRegisterUIStore((s) => s.isFullscreen)
  const pathname = usePathname()
  const isRegisterRoute = pathname.startsWith('/dashboard/register')
  const isRegisterPage = pathname === '/dashboard/register'
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [restaurantSelectorExpanded, setRestaurantSelectorExpanded] = useState(false)
  const [profileExpanded, setProfileExpanded] = useState(false)
  const [activeSubmenu, setActiveSubmenu] = useState<string | null>(null) // stores href, not label
  const [manuallyClosedSubmenu, setManuallyClosedSubmenu] = useState<string | null>(null) // stores href, not label
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)
  const [isPinned, setIsPinned] = useState(false) // false = floating (default), true = pinned
  const previousPathnameRef = useRef<string | null>(null)
  const commandPaletteRef = useRef<CommandPaletteRef>(null)

  // Handle pin toggle with touch-friendly behavior
  const handlePinToggle = () => {
    setIsPinned(!isPinned)
    // On touch devices, close sidebar after toggling if unpinning
    if (isPinned && 'ontouchstart' in window) {
      // Give a small delay for the action to be visible
      setTimeout(() => {
        setSidebarOpen(false)
      }, 300)
    }
  }
  const router = useRouter()
  const t = useTranslations('dashboard.sidebar')
  const tDialog = useTranslations('dashboard.logoutDialog')
  const { subscriptions, invoicing } = useServices()
  const clerk = useClerk()
  const { restaurants, isLoading } = useRestaurants()
  const { selectedRestaurant, setSelectedRestaurant } = useRestaurantStore()
  const { user, isLoading: isLoadingUser } = useUser()
  const { role: staffRole } = useUserRole()
  const { canAccessRoute, isLoading: isLoadingPermissions } = usePermissions()

  // Skip sidebar badge subscription on register routes to avoid unnecessary
  // order-stats churn re-rendering the full shell during active POS usage.
  const sidebarStatsRestaurantId = isRegisterRoute ? "" : (selectedRestaurant?._id || "")
  const { sidebarData, isLoading: sidebarStatsLoading } = useSidebarStats(sidebarStatsRestaurantId)
  const planAccess = usePlanAccess()

  // Collapse expanded sections when sidebar is collapsed
  useEffect(() => {
    if (!sidebarOpen) {
      setRestaurantSelectorExpanded(false)
      setProfileExpanded(false)
    }
  }, [sidebarOpen])

  // Note: Staff permission changes are automatically synced via Convex's native reactivity.
  // All useQuery hooks automatically re-run when underlying data changes in the database.
  // No custom WebSocket subscription code is needed.

  // Create navigation with real-time data - using tabler icons
  // useMemo ensures navigation is recreated when translations change
  const allNavigation = useMemo(() => [
    {
      label: t('dashboard'),
      href: "/dashboard",
      icon: <IconDashboard className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />
    },
    {
      label: t('register'),
      href: "/dashboard/register",
      icon: <IconDeviceDesktop className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      badge: isRegisterRoute ? undefined : sidebarData.posBadge,
      children: [
        {
          label: t('registerPOS'),
          href: "/dashboard/register",
          icon: <IconDeviceDesktop className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />,
          badge: isRegisterRoute ? undefined : sidebarData.posBadge
        },
        {
          label: t('closings'),
          href: "/dashboard/register/closings",
          icon: <IconReceipt className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('entries'),
          href: "/dashboard/register/entries",
          icon: <IconCash className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('exits'),
          href: "/dashboard/register/exits",
          icon: <IconCash className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        }
      ]
    },
    {
      label: t('orders'),
      href: "/dashboard/orders",
      icon: <IconClipboardList className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      badge: isRegisterRoute ? undefined : sidebarData.pedidosBadge
    },
    {
      label: t('invoices'),
      href: "/dashboard/facturas",
      icon: <IconFileInvoice className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />
    },
    {
      label: t('menu'),
      href: "/dashboard/menu",
      icon: <IconNotebook className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      children: [
        {
          label: t('products'),
          href: "/dashboard/items",
          icon: <IconShoppingBag className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('categories'),
          href: "/dashboard/categories",
          icon: <IconLayoutGrid className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('menus'),
          href: "/dashboard/menu",
          icon: <IconNotebook className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        }
      ]
    },
    {
      label: t('tables'),
      href: "/dashboard/tables",
      icon: <IconTable className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      badge: isRegisterRoute ? undefined : sidebarData.mesasBadge
    },
    {
      label: t('inventory'),
      href: "/dashboard/inventory",
      icon: <IconPackage className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      children: [
        {
          label: t('inventoryOverview'),
          href: "/dashboard/inventory",
          icon: <IconPackage className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('ingredients'),
          href: "/dashboard/inventory/ingredients",
          icon: <IconMeat className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('stockAdjustments'),
          href: "/dashboard/inventory/adjustments",
          icon: <IconClipboardList className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('suppliers'),
          href: "/dashboard/inventory/suppliers",
          icon: <IconTruckDelivery className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('inventoryReports'),
          href: "/dashboard/inventory/reports",
          icon: <IconTrendingUp className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        }
      ]
    },
    {
      label: t('analytics'),
      href: "/dashboard/analytics",
      icon: <IconTrendingUp className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />
    },
    // Temporarily hidden
    // {
    //   label: t('notifications'),
    //   href: "/dashboard/notifications",
    //   icon: <IconBell className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
    //   badge: unreadCount > 0 ? unreadCount : undefined
    // },
    {
      label: t('staff'),
      href: "/dashboard/staff",
      icon: <IconUsers className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />
    },
    {
      label: t('settings'),
      href: "/dashboard/settings",
      icon: <IconSettings className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      children: [
        {
          label: t('restaurant'),
          href: "/dashboard/settings#restaurant",
          icon: <IconBuilding className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('payments'),
          href: "/dashboard/settings#payments",
          icon: <IconCreditCard className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('personalization'),
          href: "/dashboard/settings#personalization",
          icon: <IconPalette className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        {
          label: t('integrations'),
          href: "/dashboard/settings#integrations",
          icon: <IconPlug className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
        },
        ...(subscriptions
          ? [
              {
                label: t('subscription'),
                href: "/dashboard/settings#subscription",
                icon: <IconReceipt className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
              }
            ]
          : [])
      ]
    },
  ], [t, isRegisterRoute, subscriptions, sidebarData.posBadge, sidebarData.pedidosBadge, sidebarData.mesasBadge])

  // Filter navigation based on user permissions
  const navigation = allNavigation
    .filter(item => canAccessRoute(item.href))
    // No invoices screen when this installation does not issue invoices.
    .filter(item => invoicing || item.href !== "/dashboard/facturas")
    // Areas outside the plan keep their place, locked, without submenus or counts.
    .map(item => {
      const feature = routeFeature(item.href)
      if (feature === 'menu' || planAccess.isLoading || planAccess.tier === null || planAccess.has(feature)) return item
      return { ...item, badge: undefined, children: undefined, locked: true }
    })
    .map(item => {
      // Also filter children based on permissions
      if (item.children && item.children.length > 0) {
        return {
          ...item,
          children: item.children.filter(child => {
            // Extract path without hash for permission check
            const childPath = child.href.split('#')[0]
            return canAccessRoute(childPath)
          })
        }
      }
      return item
    })
    // Remove parent items if they have no accessible children (but keep if they have no children property)
    .filter(item => {
      if (item.children && item.children.length === 0) {
        return false // Remove parent items with no accessible children
      }
      return true
    })

  // Auto-open Settings submenu when on settings page (unless manually closed)
  useEffect(() => {
    const previousPathname = previousPathnameRef.current
    previousPathnameRef.current = pathname

    if (pathname === '/dashboard/settings' && activeSubmenu !== '/dashboard/settings' && manuallyClosedSubmenu !== '/dashboard/settings') {
      setActiveSubmenu('/dashboard/settings')
    } else if (pathname !== '/dashboard/settings' && activeSubmenu === '/dashboard/settings' && previousPathname === '/dashboard/settings') {
      // Only close submenu when navigating AWAY from settings (not when opening it from another page)
      setActiveSubmenu(null)
      setManuallyClosedSubmenu(null) // Reset manual close flag when navigating away
    }
  }, [pathname, activeSubmenu, manuallyClosedSubmenu, setActiveSubmenu])

  // Reset manual close flag when pathname changes (user navigated to a different page)
  useEffect(() => {
    if (pathname !== '/dashboard/settings') {
      setManuallyClosedSubmenu(null)
    }
  }, [pathname])

  const handleLogout = async () => {
    try {
      // Clear all user-specific data using centralized cleanup
      clearAllUserData()

      // Sign out from Clerk - this will redirect and clear Clerk's session
      await clerk.signOut({
        redirectUrl: '/sign-in',
      })
    } catch (error) {
      console.error('Error during logout:', error)
      // Fallback: clear storage and force redirect
      try {
        clearAllUserData()
      } catch (e) {
        console.error('Failed to clear user data on error:', e)
      }
      window.location.href = '/sign-in'
    }
  }

  // Show loading state while restaurants, user, sidebar stats, or permissions are loading
  if (isLoading || isLoadingUser || sidebarStatsLoading || isLoadingPermissions) {
    return <TasteoLoadingScreen isLoading={true} />
  }

  return (
    <SidebarProvider open={sidebarOpen} setOpen={setSidebarOpen}>
      <div className="flex min-h-dvh w-full overflow-x-hidden bg-gray-50 dark:bg-[var(--color-background)]">
        <SidebarBody
          className="justify-between gap-6"
          isPinned={isPinned}
          hideDesktop={isRegisterPage && isRegisterFullscreen}
          mobileHeader={
            <MobileHeader
              commandPaletteRef={commandPaletteRef}
              restaurantId={selectedRestaurant?._id}
              showNotifications={!isRegisterRoute}
            />
          }
        >
          <div className="flex flex-1 flex-col overflow-x-hidden overflow-y-auto pt-8 lg:pt-0">
            {/* Pin Toggle at the top */}
            <PinToggleButton isPinned={isPinned} onPinToggle={handlePinToggle} />

            {/* Restaurant Selector */}
            <div className="mt-2" onClick={(e) => e.stopPropagation()}>
              {sidebarOpen ? (
                <div className="flex flex-col">
                  <button
                    onClick={() => setRestaurantSelectorExpanded(!restaurantSelectorExpanded)}
                    className="flex items-center justify-start gap-2 py-2.5 rounded-md px-3 transition-all duration-200 w-full text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] hover:translate-x-1 hover:shadow-sm"
                  >
                    <IconBuilding className="h-5 w-5 shrink-0" />
                    <span className="flex-1 text-left text-sm truncate">
                      {selectedRestaurant?.name || (restaurants.length > 0 ? t('selectRestaurant') : t('noRestaurants'))}
                    </span>
                    <motion.svg
                      animate={{
                        rotate: restaurantSelectorExpanded ? 180 : 0,
                      }}
                      transition={{ duration: 0.2, ease: "easeInOut" }}
                      className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </motion.svg>
                  </button>

                  <AnimatePresence>
                    {restaurantSelectorExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="pl-4 mt-1 space-y-1">
                          {restaurants.length > 0 ? (
                            restaurants.map((restaurant: Restaurant) => (
                              <button
                                key={restaurant._id}
                                onClick={() => {
                                  setSelectedRestaurant(restaurant)
                                  setRestaurantSelectorExpanded(false)
                                }}
                                className="flex items-center gap-2 py-2 px-3 rounded-md text-sm text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] w-full text-left transition-all duration-200"
                              >
                                {restaurant.name}
                              </button>
                            ))
                          ) : (
                            <div className="py-2 px-3 text-sm text-neutral-500">{t('noRestaurants')}</div>
                          )}
                          <button
                            onClick={() => {
                              router.push('/onboarding')
                              setRestaurantSelectorExpanded(false)
                            }}
                            className="flex items-center gap-2 py-2 px-3 rounded-md text-sm text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] w-full text-left transition-all duration-200"
                          >
                            {t('addRestaurant')}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <button
                  className="flex items-center justify-center py-2.5 rounded-md pl-2 pr-3 transition-all duration-200 w-full text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)]"
                  title={selectedRestaurant?.name || t('select')}
                  onClick={(e) => e.stopPropagation()}
                >
                  <IconBuilding className="h-5 w-5 shrink-0" />
                </button>
              )}
            </div>

            {/* Search, Notifications, and Language */}
            <div className="mt-4 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              {sidebarOpen ? (
                <>
                  <button
                    className="flex items-center justify-start gap-2 py-2.5 rounded-md px-3 transition-all duration-200 w-full text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] hover:translate-x-1 hover:shadow-sm flex-1"
                    onClick={() => commandPaletteRef.current?.open()}
                    title={t('searchTooltip')}
                  >
                    <IconSearch className="h-5 w-5 shrink-0" />
                    <span className="text-sm text-neutral-500">{t('search')}</span>
                  </button>
                  <DashboardLanguageSwitcher />
                </>
              ) : (
                <>
                  <button
                    className="flex items-center justify-center py-2.5 rounded-md px-3 transition-all duration-200 w-full text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)]"
                    onClick={() => commandPaletteRef.current?.open()}
                    title={t('searchTooltip')}
                  >
                    <IconSearch className="h-5 w-5 shrink-0" />
                  </button>
                  {/* <DashboardLanguageSwitcher /> */}
                </>
              )}
            </div>

            {/* Navigation Links */}
            <NavigationSection
              navigation={navigation}
              pathname={pathname}
              activeSubmenu={activeSubmenu}
              setActiveSubmenu={setActiveSubmenu}
              onBackClick={(submenuHref) => {
                if (submenuHref === '/dashboard/settings') {
                  setManuallyClosedSubmenu('/dashboard/settings')
                }
              }}
            />
          </div>
          
          {/* Bottom Section - User Profile and Logo */}
          <div className="flex flex-col" onClick={(e) => e.stopPropagation()}>
            {/* User Profile Section */}
            <div className="pt-4">
              {sidebarOpen && (
                <div className="flex flex-col">
                  <button
                    onClick={() => setProfileExpanded(!profileExpanded)}
                    className="flex items-center justify-start gap-2 py-2.5 rounded-md px-3 transition-all duration-200 w-full text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)]"
                  >
                    <Avatar className="h-7 w-7 shrink-0">
                      <AvatarImage src={user?.avatar_url || "/unknown-avatar.jpg"} />
                      <AvatarFallback>
                        {user?.first_name?.[0]}{user?.last_name?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 text-left min-w-0">
                      <p className="text-sm font-medium truncate">
                        {user?.first_name && user?.last_name
                          ? `${user.first_name} ${user.last_name}`
                          : user?.email || t('user')}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">
                        {staffRole === 'restaurant_owner' ? t('owner')
                          : staffRole === 'admin' ? t('admin')
                          : staffRole === 'manager' ? t('manager')
                          : t('employee')}
                      </p>
                    </div>
                    <motion.svg
                      animate={{
                        rotate: profileExpanded ? 180 : 0,
                      }}
                      transition={{ duration: 0.2, ease: "easeInOut" }}
                      className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </motion.svg>
                  </button>

                  <AnimatePresence>
                    {profileExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="pl-4 mt-1 space-y-1">
                          <Link
                            href="/dashboard/profile"
                            className="flex items-center gap-2 py-2 px-3 rounded-md text-sm text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] transition-all duration-200"
                          >
                            <IconUser className="h-4 w-4" />
                            {t('myProfile')}
                          </Link>
                          <button
                            onClick={() => setShowLogoutDialog(true)}
                            className="flex items-center gap-2 py-2 px-3 rounded-md text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950 w-full text-left transition-all duration-200"
                          >
                            <IconLogout className="h-4 w-4" />
                            {t('logout')}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
              {!sidebarOpen && (
                <div
                  className="flex items-center justify-center p-2"
                  title={user?.first_name && user?.last_name
                    ? `${user.first_name} ${user.last_name}`
                    : user?.email || t('user')}
                >
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={user?.avatar_url || "/unknown-avatar.jpg"} />
                    <AvatarFallback>
                      {user?.first_name?.[0]}{user?.last_name?.[0]}
                    </AvatarFallback>
                  </Avatar>
                </div>
              )}
            </div>

            {/* Separator between profile and logo */}
            <div className="border-t border-gray-200 dark:border-[var(--color-border)] my-3" />

            {/* Tasteo Logo at the bottom */}
            <div className="flex items-center justify-center pb-3">
              <SidebarLogo />
            </div>
          </div>
        </SidebarBody>

        {/* Main content */}
        <MainContent isPinned={isPinned}>{children}</MainContent>

        {/* Floating Setup Guide - Position left on settings page to avoid blocking save buttons */}
        {selectedRestaurant?._id && (
          <FloatingSetupGuide
            restaurantId={selectedRestaurant._id}
            position={pathname === '/dashboard/settings' ? 'left' : 'right'}
          />
        )}

        <CommandPalette ref={commandPaletteRef} />

        {/* Logout Confirmation Dialog */}
        <Dialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{tDialog('title')}</DialogTitle>
              <DialogDescription>
                {tDialog('description')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setShowLogoutDialog(false)}
              >
                {tDialog('cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setShowLogoutDialog(false)
                  handleLogout()
                }}
              >
                {tDialog('confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </SidebarProvider>
  )
}
