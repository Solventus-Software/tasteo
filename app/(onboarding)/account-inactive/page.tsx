"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useUser, useClerk } from "@clerk/nextjs"
import { TasteoLogo } from "@/components/ui/tasteo-logo"
import { TasteoLoadingScreen } from "@/components/restaurant/tasteo-loading-screen"
import { AlertCircle, LogOut } from "lucide-react"
import { useTranslations } from 'next-intl'
import { Button } from "@/components/ui/button"
import { clearAllUserData } from "@/lib/utils/clear-user-data"

export default function AccountInactivePage() {
  const router = useRouter()
  const t = useTranslations('common.accountInactive')
  const { isLoaded, isSignedIn } = useUser()
  const clerk = useClerk()

  useEffect(() => {
    if (!isLoaded) return
    if (!isSignedIn) {
      router.replace("/sign-in")
      return
    }
  }, [isLoaded, isSignedIn, router])

  if (!isLoaded) {
    return <TasteoLoadingScreen isLoading={true} />
  }

  const handleSignOut = async () => {
    try {
      // Clear all user-specific data
      clearAllUserData()

      // Sign out from Clerk - this will redirect and clear Clerk's session
      await clerk.signOut({
        redirectUrl: '/sign-in',
      })
    } catch (error) {
      console.error('Error during sign out:', error)
      // Fallback: clear storage and force redirect
      try {
        clearAllUserData()
      } catch (e) {
        console.error('Failed to clear user data on error:', e)
      }
      window.location.href = '/sign-in'
    }
  }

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
              <AlertCircle className="h-14 w-14 text-transparent bg-clip-text bg-gradient-to-br from-[#FF944D] to-[#F74557]" />
            </div>
          </div>

          <div className="space-y-4">
            <h1 className="text-4xl font-black text-gray-900 leading-tight" style={{ fontFamily: 'var(--font-satoshi)' }}>
              {t('title')}
            </h1>
            <p className="text-lg text-gray-600 leading-relaxed">
              {t('message')}
            </p>
          </div>

          <div className="pt-4 space-y-4">
            <Button
              onClick={handleSignOut}
              variant="outline"
              className="w-full flex items-center justify-center gap-2 border-gray-200 hover:bg-gray-50 font-medium h-12"
            >
              <LogOut className="h-4 w-4" />
              {t('signOut')}
            </Button>
            <button
              onClick={() => router.push("/sign-in")}
              className="text-sm font-medium text-transparent bg-clip-text bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] underline transition-all duration-200"
            >
              {t('contact')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

