import { Badge } from "@/components/ui/badge";
import { useTranslations } from "next-intl";
import { CheckCircle2, Circle, AlertCircle } from "lucide-react";

interface TranslationStatusBadgeProps {
  completedCount: number;
  totalCount: number;
  variant?: "compact" | "detailed";
}

export function TranslationStatusBadge({
  completedCount,
  totalCount,
  variant = "compact",
}: TranslationStatusBadgeProps) {
  const t = useTranslations("menu.translations.status");
  const isComplete = completedCount === totalCount;
  const isPartial = completedCount > 0 && completedCount < totalCount;
  const isEmpty = completedCount === 0;

  // Determine badge variant and color
  let badgeVariant: "default" | "secondary" | "destructive" | "outline" = "outline";
  let Icon = Circle;
  let label = "";

  if (isComplete) {
    badgeVariant = "default";
    Icon = CheckCircle2;
    label = variant === "detailed" ? t("completeDetailed") : t("complete");
  } else if (isPartial) {
    badgeVariant = "secondary";
    Icon = AlertCircle;
    label = variant === "detailed"
      ? t("partialDetailed", { completed: completedCount, total: totalCount })
      : `${completedCount}/${totalCount}`;
  } else if (isEmpty) {
    badgeVariant = "outline";
    Icon = Circle;
    label = variant === "detailed" ? t("emptyDetailed") : t("empty");
  }

  return (
    <Badge variant={badgeVariant} className="gap-1">
      <Icon className="h-3 w-3" />
      <span>{label}</span>
    </Badge>
  );
}

// Alternative compact version that shows just the count
export function TranslationCountBadge({
  completedCount,
  totalCount,
}: {
  completedCount: number;
  totalCount: number;
}) {
  const isComplete = completedCount === totalCount;
  const isEmpty = completedCount === 0;

  return (
    <div className="flex items-center gap-1 text-sm text-muted-foreground">
      {isComplete && <CheckCircle2 className="h-4 w-4 text-green-600" />}
      {!isComplete && !isEmpty && <AlertCircle className="h-4 w-4 text-amber-600" />}
      {isEmpty && <Circle className="h-4 w-4 text-gray-400" />}
      <span className="text-xs">
        {completedCount}/{totalCount}
      </span>
    </div>
  );
}
