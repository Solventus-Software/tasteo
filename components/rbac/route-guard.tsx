'use client';

import { useServices } from '@/lib/hooks/use-services';
import { msg } from '@/lib/i18n/msg';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useRBAC } from '@/lib/rbac/rbac-context';
import { useUserComplete } from '@/lib/hooks/use-user';
import { useClerk } from '@clerk/nextjs';
import { AlertCircle, LogOut } from 'lucide-react';
import { clearAllUserData } from '@/lib/utils/clear-user-data';
import { Button } from '@/components/ui/button';
import { TasteoLogo } from '@/components/ui/tasteo-logo';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';
import { useEnsureSelectedRestaurant } from '@/lib/hooks/use-ensure-selected-restaurant';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { useCurrentSubscriptionConvex } from '@/lib/hooks/use-subscriptions';
import { usePlanAccess } from '@/lib/hooks/use-plan-access';
import { routeFeature } from '@/lib/plan/route-features';
import { LockedFeatureProvider } from '@/components/plan/plan-gate';

interface RouteGuardProps {
  children: React.ReactNode;
}

/** Where to land when the overview is not allowed, in order of preference. */
const HOME_ROUTES = [
  '/dashboard/register',
  '/dashboard/orders',
  '/dashboard/tables',
  '/dashboard/items',
  '/dashboard/inventory',
  '/dashboard/analytics',
  '/dashboard/staff',
];

/**
 * RouteGuard Component
 *
 * Client-side route protection (UX layer).
 * Checks user permissions and redirects unauthorized users.
 *
 * IMPORTANT: This is NOT the primary security layer - that's the Convex auth helpers.
 * This component just prevents users from seeing routes they can't access (better UX).
 */
export function RouteGuard({ children }: RouteGuardProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { canAccessRoute, isLoading, permissions } = useRBAC();
  const clerk = useClerk();

  // Use Convex hook which provides reactive updates
  // Convex queries automatically update when data changes - no polling needed
  const {
    user: userData,
    hasStaffMemberships,
    hasInactiveStaffMemberships,
    inactiveStaffMembershipsCount,
    staffMembershipsCount,
    userRestaurantRoles,
    isLoading: isLoadingUserData,
  } = useUserComplete();

  // Get subscription status for the selected restaurant
  // Skip query when user has no staff memberships — they have no restaurant access,
  // so the query would throw a permission error before the redirect can happen.
  const { selectedRestaurant } = useRestaurantStore();
  const isSelectingRestaurant = useEnsureSelectedRestaurant();
  const { hasSubscription, hasAccess: hasSubscriptionAccess, status: subscriptionStatus, isLoading: subscriptionLoading } =
    useCurrentSubscriptionConvex(
      hasStaffMemberships ? selectedRestaurant?._id : undefined
    );

  // What the plan includes. A free menu restaurant is not sent to the
  // subscription page; its locked areas show the early-access card instead.
  const planAccess = usePlanAccess(hasStaffMemberships ? selectedRestaurant?._id : undefined);
  const lockedFeature = (() => {
    const feature = routeFeature(pathname);
    return feature !== 'menu' && !planAccess.isLoading && planAccess.tier !== null && !planAccess.has(feature) ? feature : null;
  })();
  const mustSubscribe = !hasSubscriptionAccess && planAccess.tier === 'none';
  const services = useServices();

  // Note: Convex throws errors, doesn't return them in the result
  // If user is not found, the query will return undefined
  const isUserNotFoundError = !isLoadingUserData && userData === undefined;

  // Sign out handler for the error state
  const handleSignOut = async () => {
    try {
      clearAllUserData();
      // Note: Convex cache is automatically cleared when auth state changes
      await clerk.signOut({ redirectUrl: '/sign-in' });
    } catch (error) {
      console.error('Error during sign out:', error);
      window.location.href = '/sign-in';
    }
  };

  // Debug logging to understand what's happening
  useEffect(() => {
    if (userData) {
    }
  }, [userData, hasStaffMemberships, hasInactiveStaffMemberships, inactiveStaffMembershipsCount, staffMembershipsCount, userRestaurantRoles, pathname]);

  useEffect(() => {
    // Wait for both permissions and user data to load before checking access
    if (isLoading || isLoadingUserData || isSelectingRestaurant) {
      return;
    }

    // Don't redirect if already on special pages that don't require subscription
    const exemptPaths = [
      '/account-inactive',
      '/user-onboarding',
      '/subscription-required',
    ];
    if (exemptPaths.includes(pathname)) {
      return;
    }

    // CRITICAL: If user doesn't exist in Convex (but is authenticated in Clerk),
    // don't redirect - show error state instead to prevent infinite loops
    if (isUserNotFoundError) {
      console.error('[RouteGuard] User not found in Convex - showing error state instead of redirecting', {
        pathname,
      });
      return;
    }

    // Check if user has inactive staff memberships (but no active ones)
    // If so, redirect to account inactive page
    if (hasInactiveStaffMemberships && !hasStaffMemberships) {
      console.warn('[RouteGuard] User has inactive staff memberships, redirecting to account inactive page', {
        hasInactiveStaffMemberships,
        hasStaffMemberships,
        inactiveCount: inactiveStaffMembershipsCount,
      });
      router.replace('/account-inactive');
      return;
    }

    // Check if user is a valid restaurant staff member
    // If no staff member record exists, redirect to onboarding
    if (!hasStaffMemberships) {
      console.warn('[RouteGuard] User is not a restaurant staff member, redirecting to onboarding', {
        hasStaffMemberships,
        hasInactiveStaffMemberships,
        inactiveCount: inactiveStaffMembershipsCount,
      });
      router.replace('/user-onboarding');
      return;
    }

    // Check subscription status (skip if no restaurant selected or still loading)
    // Allow access to settings page so users can subscribe/manage their subscription
    const isSettingsPath = pathname.startsWith('/dashboard/settings');

    if (selectedRestaurant && !subscriptionLoading && !planAccess.isLoading && !isSettingsPath) {
      if (mustSubscribe) {
        console.warn('[RouteGuard] No active subscription, redirecting to subscription-required', {
          hasSubscription,
          subscriptionStatus,
          restaurantId: selectedRestaurant._id,
        });
        router.replace('/subscription-required');
        return;
      }
    }

    // No invoices screen when this installation does not issue invoices.
    if (pathname.startsWith('/dashboard/facturas') && !services.isLoading && !services.invoicing) {
      router.replace('/dashboard');
      return;
    }

    // The free menu tier has no overview: land on the menu instead.
    if (pathname === '/dashboard' && lockedFeature) {
      router.replace('/dashboard/items');
      return;
    }

    // Check if user has permission to access current route
    const hasAccess = canAccessRoute(pathname);

    if (!hasAccess && pathname === '/dashboard') {
      const home = HOME_ROUTES.find((route) => canAccessRoute(route));
      if (home) router.replace(home);
      return;
    }

    if (!hasAccess) {
      console.warn(`User attempted to access unauthorized route: ${pathname}`);
      console.warn('User permissions:', permissions);
      router.replace('/dashboard');
      return;
    }
  }, [pathname, services.isLoading, services.invoicing, lockedFeature, mustSubscribe, planAccess.isLoading, canAccessRoute, isLoading, isLoadingUserData, isSelectingRestaurant, hasStaffMemberships, hasInactiveStaffMemberships, inactiveStaffMembershipsCount, permissions, router, isUserNotFoundError, selectedRestaurant, subscriptionLoading, hasSubscription, hasSubscriptionAccess, subscriptionStatus]);

  // Show loading state while checking permissions, user data, and subscription
  // Only wait for subscription loading if we have a restaurant selected
  const waitingForSubscription = selectedRestaurant && (subscriptionLoading || planAccess.isLoading);
  if (isLoading || isLoadingUserData || isSelectingRestaurant || waitingForSubscription) {
    return <TasteoLoadingScreen isLoading={true} message={msg("Cargando...")} />;
  }

  // CRITICAL: Show error state when user doesn't exist in database
  // This prevents infinite redirect loops when Clerk user exists but database user doesn't
  if (isUserNotFoundError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="w-full max-w-md px-8">
          {/* Logo */}
          <div className="mb-10 flex justify-center">
            <div className="w-16 h-16 bg-gradient-to-br from-[#FF944D] to-[#F74557] rounded-2xl flex items-center justify-center shadow-lg">
              <TasteoLogo className="h-10 w-10 text-white" />
            </div>
          </div>

          {/* Main content */}
          <div className="space-y-8 text-center">
            <div className="flex justify-center">
              <div className="rounded-full bg-gradient-to-br from-[#FF944D]/20 to-[#F74557]/20 p-5">
                <AlertCircle className="h-14 w-14 text-[#F74557]" />
              </div>
            </div>

            <div className="space-y-4">
              <h1 className="text-3xl font-black text-gray-900 leading-tight" style={{ fontFamily: 'var(--font-satoshi)' }}>
                {msg("Cuenta sin terminar de configurar")}
              </h1>
              <p className="text-lg text-gray-600 leading-relaxed">
                {msg("Tu cuenta se creó, pero la configuración no se completó correctamente. Cierra sesión y vuelve a registrarte, o contacta con soporte si el problema continúa.")}
              </p>
            </div>

            <div className="pt-4">
              <Button
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white font-medium h-12"
              >
                <LogOut className="h-4 w-4" />
                {msg("Cerrar sesión y reintentar")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // If user has inactive staff memberships but no active ones, show loading while redirecting
  if (hasInactiveStaffMemberships && !hasStaffMemberships) {
    return <TasteoLoadingScreen isLoading={true} message={msg("Redirigiendo...")} />;
  }

  // If user is not a staff member, show loading while redirecting to onboarding
  if (!hasStaffMemberships) {
    return <TasteoLoadingScreen isLoading={true} message={msg("Redirigiendo...")} />;
  }

  // If user doesn't have permission for this route, show loading while redirecting
  const hasAccess = canAccessRoute(pathname);
  if (!hasAccess && pathname === '/dashboard' && !HOME_ROUTES.some((route) => canAccessRoute(route))) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <AlertCircle className="h-10 w-10 text-muted-foreground" />
        <p className="max-w-md text-muted-foreground">
          {msg("No tienes acceso a este restaurante ahora mismo: puede estar suspendido o tu cuenta no tener permisos. Habla con tu responsable o con soporte.")}
        </p>
      </div>
    );
  }
  if (!hasAccess) {
    return <TasteoLoadingScreen isLoading={true} message={msg("Redirigiendo...")} />;
  }

  // Check subscription status for dashboard routes (except settings)
  const isSettingsPath = pathname.startsWith('/dashboard/settings');
  if (selectedRestaurant && !isSettingsPath) {
    if (mustSubscribe || (pathname === '/dashboard' && lockedFeature)) {
      // Show loading while redirecting to subscription-required
      return <TasteoLoadingScreen isLoading={true} message={msg("Redirigiendo...")} />;
    }
  }

  // Not in this restaurant's plan: the shell stays, and PlanGate (inside it)
  // shows the early-access card instead of the page.
  return <LockedFeatureProvider value={lockedFeature}>{children}</LockedFeatureProvider>;
}
