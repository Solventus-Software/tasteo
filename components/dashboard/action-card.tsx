"use client";

import { msg } from "@/lib/i18n/msg"
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type ActionCardProps = {
  title: string;
  description: string;
  actionUrl: string | null;
  actionText: string;
  status: "pending" | "in_progress" | "completed";
  isRow?: boolean;
};

export function ActionCard({
  title,
  description,
  actionUrl,
  actionText,
  status,
  isRow = false,
}: ActionCardProps) {
  const router = useRouter();
  const [isHovered, setIsHovered] = useState(false);

  const handleActionClick = () => {
    // Navigate to action URL if provided
    if (actionUrl) {
      router.push(actionUrl);
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case "completed":
        return <CheckCircle2 className="h-4 w-4" />;
      case "in_progress":
        return <Clock className="h-4 w-4" />;
      default:
        return null;
    }
  };

  const getStatusBadge = () => {
    switch (status) {
      case "completed":
        return (
          <Badge variant="default" className="bg-green-500 hover:bg-green-500">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            {msg("Completado")}
          </Badge>
        );
      case "in_progress":
        return (
          <Badge variant="secondary" className="bg-blue-500/10 text-blue-600 border-blue-500/20 hover:bg-blue-500/10">
            <Clock className="h-3 w-3 mr-1" />
            {msg("En curso")}
          </Badge>
        );
      default:
        return (
          <Badge variant="destructive" className="bg-[#2a2a2a] text-[#8a8a8a] hover:bg-[#2a2a2a]">
            {msg("Obligatorio")}
          </Badge>
        );
    }
  };

  return (
    <div
      className={cn(
        "relative transition-all duration-300",
        isRow
          ? "px-3 py-3 sm:px-6 sm:py-4 rounded-lg hover:bg-[#ff944d]/20 hover:border-[#ff944d]/50"
          : "overflow-hidden rounded-xl bg-[#1a1a1a] border border-gray-700/50 hover:border-[#ff944d]/80 hover:shadow-xl hover:shadow-[#ff944d]/50",
        isHovered && !isRow && "scale-[1.01]"
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Gradient overlay for visual interest - only for card mode */}
      {!isRow && (
        <div className="absolute inset-0 bg-gradient-to-br from-[#ff944d]/15 via-transparent to-[#ff944d]/10 opacity-70" />
      )}

      {/* Content */}
      <div className={cn(
        "relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
        isRow ? "" : "p-6"
      )}>
        {/* Left side: Text content */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-1">
                <h3 className="text-base sm:text-lg font-semibold text-white">
                  {title}
                </h3>
                {getStatusBadge()}
                {status !== "pending" && (
                  <span className="text-gray-400">
                    {getStatusIcon()}
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-400 leading-relaxed break-words">
                {description}
              </p>
            </div>
          </div>
        </div>

        {/* Right side: Action button */}
        <div className="flex items-center gap-4 shrink-0">
          {/* Action button */}
          {status !== "completed" && actionUrl && (
            <Button
              onClick={handleActionClick}
              size="lg"
              className={cn(
                "bg-tasteo-gradient-primary hover:bg-opacity-90 text-white font-medium",
                "shadow-lg hover:shadow-xl hover:shadow-[#ff944d]/25",
                "transition-all duration-200",
                "group relative overflow-hidden",
                "h-10 px-4 text-sm sm:h-12 sm:px-6 sm:text-lg"
              )}
            >
              <span className="relative z-10 flex items-center gap-2">
                {actionText}
              </span>
            </Button>
          )}

          {/* Completed state */}
          {status === "completed" && (
            <div className="flex items-center gap-2 text-green-400">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-medium">{msg("Completar")}</span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile status badge (shown below on small screens) */}
      {!isRow && (
        <div className="sm:hidden px-6 pb-4">
          {getStatusBadge()}
        </div>
      )}
    </div>
  );
}
