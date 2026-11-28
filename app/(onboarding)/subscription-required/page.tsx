"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useUser, useClerk } from "@clerk/nextjs"
import { TasteoBranding } from "@/components/ui/tasteo-branding"
import { TasteoLoadingScreen } from "@/components/restaurant/tasteo-loading-screen"
import { LogOut, CreditCard, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { clearAllUserData } from "@/lib/utils/clear-user-data"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useConvexAuth } from "convex/react"
import { useCurrentSubscriptionConvex, useSyncSubscription, useTrialEligibilityConvex } from "@/lib/hooks/use-subscriptions"
import { useRestaurants } from "@/lib/hooks/use-restaurants"
import { LanguageSwitcher } from "@/components/ui/language-switcher"
import { useTranslations } from "next-intl"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export default function SubscriptionRequiredPage() {
  const router = useRouter()
  const { isLoaded, isSignedIn } = useUser()
  const clerk = useClerk()
  const { selectedRestaurant, setSelectedRestaurant } = useRestaurantStore()
  const { restaurants } = useRestaurants()
  const { isAuthenticated } = useConvexAuth()
  const { hasAccess, isLoading: subscriptionLoading } = useCurrentSubscriptionConvex(selectedRestaurant?._id)
  // A restaurant that never had a plan has not lost anything: offer its trial.
  const { isEligible: canStartTrial } = useTrialEligibilityConvex(selectedRestaurant?._id)
  const [isNavigating, setIsNavigating] = useState(false)

  const t = useTranslations("subscription")

  // Other restaurants the user can switch to
  const otherRestaurants = restaurants.filter(r => r._id !== selectedRestaurant?._id)

  // Redirect to sign-in if not authenticated
  useEffect(() => {
    if (!isLoaded) return
    if (!isSignedIn) {
      router.replace("/sign-in")
      return
    }
  }, [isLoaded, isSignedIn, router])

  // If subscription becomes active, redirect to dashboard
  useEffect(() => {
    if (!subscriptionLoading && hasAccess) {
      router.replace('/dashboard')
    }
  }, [hasAccess, subscriptionLoading, router])

  // Checkout returns here. Ask Stripe once before saying a subscription is
  // missing, because the webhook may not have arrived yet.
  const syncSubscription = useSyncSubscription()
  const restaurantId = selectedRestaurant?._id
  const [checkedRestaurantId, setCheckedRestaurantId] = useState<string | null>(null)
  const needsCheck = Boolean(restaurantId) && !subscriptionLoading && !hasAccess && checkedRestaurantId !== restaurantId
  useEffect(() => {
    if (!isSignedIn || !isAuthenticated || !needsCheck || !restaurantId) return
    let cancelled = false
    syncSubscription(restaurantId)
      .catch((error) => console.error('Could not refresh the subscription:', error))
      .finally(() => {
        if (!cancelled) setCheckedRestaurantId(restaurantId)
      })
    return () => {
      cancelled = true
    }
  }, [isSignedIn, isAuthenticated, needsCheck, restaurantId, syncSubscription])

  if (!isLoaded || subscriptionLoading || needsCheck || hasAccess) {
    return <TasteoLoadingScreen isLoading={true} />
  }

  const handleSignOut = async () => {
    try {
      clearAllUserData()
      await clerk.signOut({
        redirectUrl: '/sign-in',
      })
    } catch (error) {
      console.error('Error during sign out:', error)
      try {
        clearAllUserData()
      } catch (e) {
        console.error('Failed to clear user data on error:', e)
      }
      window.location.href = '/sign-in'
    }
  }

  const handleChoosePlan = () => {
    setIsNavigating(true)
    router.push('/subscribe')
  }

  const handleSwitchRestaurant = (restaurant: typeof restaurants[0]) => {
    setSelectedRestaurant(restaurant)
    // After switching, the useEffect will check if this restaurant has an active subscription
    // and redirect to dashboard if it does
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header - matching user-onboarding pattern */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-2xl mx-auto px-8 py-6">
          <div className="flex items-center justify-between">
            <TasteoBranding />
            <div className="flex items-center gap-4">
              <LanguageSwitcher variant="dark" reloadOnChange={false} />
            </div>
          </div>
        </div>
      </div>

      {/* Main content - centered and clean */}
      <div className="flex items-center justify-center bg-white px-8 py-16 md:py-24">
        <div className="w-full max-w-xl text-center">
          <div className="space-y-8">
            {/* Title */}
            <div className="space-y-4">
              <h1
                className="text-4xl md:text-5xl font-black text-gray-900 leading-tight"
                style={{ fontFamily: 'var(--font-satoshi)' }}
              >
                {t(canStartTrial ? "welcomeTitle" : "title")}
              </h1>
              <p className="text-lg md:text-xl text-gray-600 leading-relaxed max-w-md mx-auto">
                {t(canStartTrial ? "welcomeMessage" : "message")}
              </p>
            </div>

            {/* Actions */}
            <div className="pt-6 space-y-4 max-w-sm mx-auto">
              <Button
                onClick={handleChoosePlan}
                disabled={isNavigating}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white font-medium h-12 rounded-xl"
              >
                {isNavigating ? (
                  t("navigating")
                ) : (
                  <>
                    <CreditCard className="h-4 w-4" />
                    {t("choosePlan")}
                  </>
                )}
              </Button>

              {/* Restaurant Switcher - only show if user has multiple restaurants */}
              {restaurants.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-full flex items-center justify-between gap-2 border-gray-200 hover:bg-gray-50 font-medium h-12 rounded-xl"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className="text-gray-500 text-sm">{t("currentRestaurant")}:</span>
                        <span className="truncate">{selectedRestaurant?.name || t("selectRestaurant")}</span>
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="center" className="w-[var(--radix-dropdown-menu-trigger-width)]">
                    {otherRestaurants.length > 0 ? (
                      otherRestaurants.map((restaurant) => (
                        <DropdownMenuItem
                          key={restaurant._id}
                          onClick={() => handleSwitchRestaurant(restaurant)}
                          className="cursor-pointer"
                        >
                          <span className="truncate">{restaurant.name}</span>
                        </DropdownMenuItem>
                      ))
                    ) : (
                      <DropdownMenuItem disabled>
                        {t("noOtherRestaurants")}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              <Button
                onClick={handleSignOut}
                variant="outline"
                className="w-full flex items-center justify-center gap-2 border-gray-200 hover:bg-gray-50 font-medium h-12 rounded-xl"
              >
                <LogOut className="h-4 w-4" />
                {t("signOut")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
