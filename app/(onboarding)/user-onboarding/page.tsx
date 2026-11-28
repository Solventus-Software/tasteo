"use client"

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { msg } from "@/lib/i18n/msg"
import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useUser, useClerk } from "@clerk/nextjs"
import { Button } from "@/components/ui/button"
import { InsetInput } from "@/components/ui/inset-input"
import { TasteoLogo } from "@/components/ui/tasteo-logo"
import { TasteoBranding } from "@/components/ui/tasteo-branding"
import { TasteoLoadingScreen } from "@/components/restaurant/tasteo-loading-screen"
import { useRestaurantStore, Restaurant } from "@/lib/store/restaurant-store"
import { useCreateRestaurant } from "@/lib/hooks/use-restaurants"
import { useServices } from "@/lib/hooks/use-services"
import { useTranslations } from 'next-intl'
import { toast } from "sonner"
import { LanguageSwitcher } from "@/components/ui/language-switcher"
import { clearAllUserData } from "@/lib/utils/clear-user-data"
import { LogOut, AlertCircle } from "lucide-react"
import { useUserComplete } from "@/lib/hooks/use-user"

export default function UserOnboardingPage() {
  const router = useRouter()
  const { user, isLoaded, isSignedIn } = useUser()
  const clerk = useClerk()
  const { setSelectedRestaurant } = useRestaurantStore()

  const [businessName, setBusinessName] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  // The new membership arrives while the create call is still open; the plan
  // step comes next, not the dashboard.
  const justCreatedRef = useRef(false)

  // Get translations for current locale
  const t = useTranslations('onboarding');

  // Check if user exists in Convex database using Convex hook
  const {
    user: userData,
    hasStaffMemberships,
    isLoading: isLoadingUser,
  } = useUserComplete();

  // Note: Convex throws errors, doesn't return them in the result
  // If user is not found, the query will return undefined after loading completes
  const isUserNotFoundError = !isLoadingUser && isLoaded && isSignedIn && userData === undefined;

  // Sign out handler for the escape route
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

  // Check for a pending invitation token saved during the auth redirect flow
  // If found, redirect back to the invitation acceptance page
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const pendingToken = sessionStorage.getItem('pending_invitation_token');
      if (pendingToken) {
        router.replace(`/invite/accept?token=${encodeURIComponent(pendingToken)}`);
        return;
      }
    } catch {
      // sessionStorage may be unavailable
    }
  }, [isLoaded, isSignedIn, router]);

  useEffect(() => {
    if (!isLoaded) return
    if (!isSignedIn) {
      router.replace("/")
      return
    }
  }, [isLoaded, isSignedIn, router])

  // CRITICAL: Redirect to dashboard if user already has restaurants
  // This prevents duplicate restaurant creation if user navigates back to this page
  useEffect(() => {
    if (hasStaffMemberships && !justCreatedRef.current) {
      router.replace("/dashboard")
    }
  }, [hasStaffMemberships, router])

  // Convex hook for restaurant creation
  const { mutateAsync: createRestaurant } = useCreateRestaurant()
  const { requiresPlan } = useServices()

  const handleNext = useCallback(async () => {
    // Prevent duplicate restaurant creation
    if (hasStaffMemberships) {
      toast.info(t('alreadyHasRestaurant'))
      router.replace("/dashboard")
      return
    }

    if (!businessName.trim()) {
      toast.error(msg("Introduce el nombre del negocio"))
      return
    }

    setIsSubmitting(true)
    justCreatedRef.current = true

    const restaurantData = {
      name: businessName,
      slug: businessName.normalize('NFD').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
      description: "",
      address: "",
      city: "",
      province: "",
      postal_code: "",
      country: "ES",
      phone: undefined,
      email: user?.primaryEmailAddress?.emailAddress || undefined,
      website: undefined,
      logo_url: undefined,
      cover_image_url: undefined,
      timezone: "Europe/Madrid",
      currency: "EUR",
      tax_rate: 0,
      service_fee: 0,
    }

    try {
      // Create restaurant using Convex mutation
      const result = await createRestaurant(restaurantData)
      // Set the newly created restaurant as selected
      setSelectedRestaurant(result as Restaurant)
      // Convex queries are reactive and will automatically update
      toast.success(msg("Restaurante creado correctamente"))
      // Use replace to prevent back button from returning to onboarding
      router.replace(requiresPlan ? "/subscribe" : "/dashboard")
    } catch (error) {
      justCreatedRef.current = false
      console.error("Failed to create restaurant:", error)
      const errorMessage = getErrorMessage(error) || msg("No se pudo crear el restaurante")
      toast.error(errorMessage)
      setIsSubmitting(false)
    }
  }, [businessName, user, createRestaurant, hasStaffMemberships, router, t, setSelectedRestaurant, requiresPlan])


  // Show loading state while checking auth and user data
  if (!isLoaded || (isSignedIn && isLoadingUser)) {
    return <TasteoLoadingScreen isLoading={true} />
  }

  // CRITICAL: Show error state when user doesn't exist in database
  // This prevents users from being stuck with no way out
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
                {t('accountSetupIncomplete')}
              </h1>
              <p className="text-lg text-gray-600 leading-relaxed">
                {t('accountSetupIncompleteDescription')}
              </p>
            </div>

            <div className="pt-4">
              <Button
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white font-medium h-12"
              >
                <LogOut className="h-4 w-4" />
                {t('signOutAndTryAgain')}
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-2xl mx-auto px-8 py-6">
          <div className="flex items-center justify-between">
            <TasteoBranding />
            <div className="flex items-center gap-4">
              <LanguageSwitcher variant="dark" reloadOnChange={false} />
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                className="text-gray-600 hover:text-gray-900 hover:bg-gray-100"
              >
                <LogOut className="h-4 w-4 mr-2" />
                {t('backToSignIn')}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center bg-white px-8 py-12">
        <div className="w-full max-w-2xl">
          {/* Main content */}
          <div className="space-y-8">
            <div>
              <h1 className="text-5xl font-black text-gray-900 mb-4 leading-tight" style={{ fontFamily: 'var(--font-satoshi)' }}>
                {t('title')}
              </h1>
              <p className="text-xl text-gray-600 leading-relaxed">
                {t('subtitle')}
              </p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleNext(); }} className="space-y-6">
              <div className="space-y-3">
                <InsetInput
                  label={t('businessNameLabel')}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={t('businessNamePlaceholder')}
                  autoFocus
                  className="h-16 text-3xl"
                />
                <p className="text-sm text-gray-500 leading-relaxed">
                  {t('businessNameDescription')}
                </p>
              </div>

              {/* Next Button - Bottom Right */}
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white px-8 h-11 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all duration-200"
                  style={{ fontFamily: 'var(--font-satoshi)' }}
                >
                  {isSubmitting ? t('creatingButton') : t('nextButton')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
