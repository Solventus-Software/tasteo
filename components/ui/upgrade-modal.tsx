"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Sparkles, TrendingUp, ArrowRight } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { ResourceType, formatLimit, isUnlimited } from "@/lib/hooks/use-feature-access"

interface UpgradeModalProps {
  open: boolean
  onClose: () => void
  resource: ResourceType
  currentCount: number
  limit: number
}

export function UpgradeModal({
  open,
  onClose,
  resource,
  currentCount,
  limit,
}: UpgradeModalProps) {
  const router = useRouter()
  const t = useTranslations("upgrade")

  const handleUpgrade = () => {
    onClose()
    router.push("/dashboard/settings?section=subscription")
  }

  const usagePercent = isUnlimited(limit) ? 0 : Math.min(100, (currentCount / limit) * 100)
  const isAtLimit = currentCount >= limit && !isUnlimited(limit)

  const resourceLabels: Record<ResourceType, string> = {
    products: t("resources.products"),
    staff: t("resources.staff"),
    tables: t("resources.tables"),
    menus: t("resources.menus"),
    ingredients: t("resources.ingredients"),
  }

  const resourceLabel = resourceLabels[resource]

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-amber-100 to-orange-100 dark:from-amber-900/30 dark:to-orange-900/30">
            <TrendingUp className="h-7 w-7 text-amber-600 dark:text-amber-400" />
          </div>
          <DialogTitle className="text-center text-xl">
            {isAtLimit ? t("limitReached.title") : t("approachingLimit.title")}
          </DialogTitle>
          <DialogDescription className="text-center">
            {isAtLimit
              ? t("limitReached.description", { resource: resourceLabel })
              : t("approachingLimit.description", { resource: resourceLabel })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">{t("usage.current")}</span>
              <span className="font-medium">
                {currentCount} / {formatLimit(limit)}
              </span>
            </div>
            <Progress
              value={usagePercent}
              className={usagePercent >= 100 ? "[&>div]:bg-red-500" : usagePercent >= 80 ? "[&>div]:bg-amber-500" : ""}
            />
          </div>

          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <span className="font-semibold text-primary">{t("proBenefits.title")}</span>
            </div>
            <ul className="text-sm text-muted-foreground space-y-1">
              <li>• {t("proBenefits.unlimitedProducts")}</li>
              <li>• {t("proBenefits.unlimitedStaff")}</li>
              <li>• {t("proBenefits.advancedAnalytics")}</li>
              <li>• {t("proBenefits.prioritySupport")}</li>
            </ul>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={onClose} className="sm:flex-1">
            {t("actions.maybeLater")}
          </Button>
          <Button
            onClick={handleUpgrade}
            className="sm:flex-1 bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white"
          >
            {t("actions.upgradeToPro")}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
