"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCurrentShift,
  useShiftHistory,
} from "@/lib/hooks/use-register-shifts"
import { OpenShiftForm } from "@/components/register-closings/open-shift-form"
import { ActiveShiftDashboard } from "@/components/register-closings/active-shift-dashboard"
import { ShiftHistoryList } from "@/components/register-closings/shift-history-list"
import { ShiftDetailView } from "@/components/register-closings/shift-detail-view"

export default function RegisterClosingsPage() {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("registerClosings.shift")
  const restaurantId = selectedRestaurant?._id ?? ""

  const { shift: currentShift, isLoading: isLoadingShift } =
    useCurrentShift(restaurantId)
  const { shifts: history, isLoading: isLoadingHistory } =
    useShiftHistory(restaurantId)
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null)

  if (!selectedRestaurant) {
    return null
  }

  // Show shift detail view
  if (selectedShiftId) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <ShiftDetailView
          shiftId={selectedShiftId}
          onBack={() => setSelectedShiftId(null)}
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>

      {/* Current shift or open shift form */}
      {isLoadingShift ? (
        <div className="max-w-md mx-auto">
          <div className="rounded-lg border p-8">
            <div className="space-y-3">
              <div className="h-8 w-32 bg-muted rounded animate-pulse mx-auto" />
              <div className="h-4 w-48 bg-muted rounded animate-pulse mx-auto" />
              <div className="h-10 bg-muted rounded animate-pulse" />
              <div className="h-10 bg-muted rounded animate-pulse" />
            </div>
          </div>
        </div>
      ) : currentShift ? (
        <ActiveShiftDashboard
          shift={currentShift}
          restaurantId={restaurantId}
        />
      ) : (
        <div className="space-y-4">
          <div className="text-center text-muted-foreground text-sm">
            {t("noOpenShiftDescription")}
          </div>
          <OpenShiftForm restaurantId={restaurantId} />
        </div>
      )}

      {/* History */}
      <ShiftHistoryList
        shifts={history}
        isLoading={isLoadingHistory}
        onSelectShift={setSelectedShiftId}
      />
    </div>
  )
}
