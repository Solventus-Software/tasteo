"use client"

import { useState } from "react"
import { useMutation } from "convex/react"
import { useTranslations } from "next-intl"
import Link from "next/link"
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  ChefHat,
  Check,
  CreditCard,
  FileText,
  LayoutGrid,
  Loader2,
  ShoppingBag,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { type LockedFeature, usePlanAccess } from "@/lib/hooks/use-plan-access"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { cn } from "@/lib/utils"

const ICONS: Record<LockedFeature, LucideIcon> = {
  ordering: ShoppingBag,
  tables: LayoutGrid,
  kitchen: ChefHat,
  payments: CreditCard,
  invoicing: FileText,
  staff: Users,
  inventory: Boxes,
  analytics: BarChart3,
}

/**
 * Shown in place of an area the restaurant's plan does not include. Joining
 * the waiting list records the interest, with an optional answer about what
 * the restaurant uses today.
 */
export function EarlyAccessCard({ feature, className }: { feature: LockedFeature; className?: string }) {
  const t = useTranslations("upgrade.earlyAccess")
  const restaurantId = useRestaurantStore((state) => state.selectedRestaurant?._id)
  const { requested, currentTool } = usePlanAccess()
  const registerInterest = useMutation(api.planAccess.registerInterest)
  const [tool, setTool] = useState("")
  const [saving, setSaving] = useState(false)
  const joined = requested.includes(feature)
  const Icon = ICONS[feature]

  const join = async () => {
    if (!restaurantId) return
    setSaving(true)
    try {
      await registerInterest({
        restaurantId: restaurantId as Id<"restaurants">,
        feature,
        currentTool: tool.trim() || undefined,
      })
      toast.success(t("joined"))
      setTool("")
    } catch {
      toast.error(t("error"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={cn("mx-auto flex w-full max-w-xl flex-col items-center px-4 py-12 text-center", className)}>
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 dark:bg-white/10">
        <Icon className="h-7 w-7 text-gray-700 dark:text-gray-200" />
      </div>
      <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 dark:border-white/15 dark:text-gray-300">
        <Sparkles className="h-3.5 w-3.5" />
        {t("badge")}
      </span>
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-foreground">{t(`features.${feature}.title`)}</h2>
      <p className="mt-2 text-gray-600 dark:text-muted-foreground">{t(`features.${feature}.description`)}</p>
      <p className="mt-1 text-sm text-gray-500 dark:text-muted-foreground">{t("freePlan")}</p>

      <div className="mt-8 w-full rounded-xl border border-gray-200 p-5 text-left dark:border-white/10">
        {joined ? (
          <p className="flex items-center gap-2 font-medium text-gray-900 dark:text-foreground">
            <Check className="h-5 w-5 text-green-600" />
            {t("onList")}
          </p>
        ) : (
          <p className="font-medium text-gray-900 dark:text-foreground">{t("join")}</p>
        )}
        {!currentTool && (
          <label className="mt-4 block">
            <span className="text-sm text-gray-600 dark:text-muted-foreground">{t("question")}</span>
            <Input
              value={tool}
              onChange={(event) => setTool(event.target.value)}
              placeholder={t("questionPlaceholder")}
              maxLength={200}
              className="mt-1.5"
            />
          </label>
        )}
        {(!joined || (!currentTool && tool.trim())) && (
          <Button onClick={join} disabled={saving || !restaurantId} className="mt-4 w-full">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {joined ? t("saveAnswer") : t("joinButton")}
          </Button>
        )}
      </div>

      <Link
        href="/dashboard/items"
        className="mt-6 inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 dark:text-muted-foreground dark:hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {t("backToMenu")}
      </Link>
    </div>
  )
}
