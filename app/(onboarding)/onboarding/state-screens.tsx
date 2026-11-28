"use client"

import { AlertCircle, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TasteoLogo } from "@/components/ui/tasteo-logo"

interface LoadingScreenProps {
  message: string
}

export function OnboardingLoadingScreen({ message }: LoadingScreenProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[var(--color-background)]">
      <div className="text-center">
        <div className="mb-4 flex justify-center">
          <TasteoLogo className="h-16 w-16 text-black dark:text-white" />
        </div>
        <p className="text-gray-600 dark:text-muted-foreground">{message}</p>
      </div>
    </div>
  )
}

interface MissingUserScreenProps {
  onSignOut: () => void
  title: string
  description: string
  buttonLabel: string
}

export function OnboardingMissingUserScreen({
  onSignOut,
  title,
  description,
  buttonLabel,
}: MissingUserScreenProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white dark:bg-[var(--color-background)]">
      <div className="w-full max-w-md px-8">
        <div className="mb-10 flex justify-center">
          <div className="w-16 h-16 bg-gradient-to-br from-[#FF944D] to-[#F74557] rounded-2xl flex items-center justify-center shadow-lg">
            <TasteoLogo className="h-10 w-10 text-white" />
          </div>
        </div>
        <div className="space-y-8 text-center">
          <div className="flex justify-center">
            <div className="rounded-full bg-gradient-to-br from-[#FF944D]/20 to-[#F74557]/20 p-5">
              <AlertCircle className="h-14 w-14 text-[#F74557]" />
            </div>
          </div>
          <div className="space-y-4">
            <h1 className="text-3xl font-black text-gray-900 dark:text-foreground leading-tight" style={{ fontFamily: "var(--font-satoshi)" }}>
              {title}
            </h1>
            <p className="text-lg text-gray-600 dark:text-muted-foreground leading-relaxed">
              {description}
            </p>
          </div>
          <div className="pt-4">
            <Button
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white font-medium h-12"
            >
              <LogOut className="h-4 w-4" />
              {buttonLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
