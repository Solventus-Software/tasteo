"use client"

import { useTranslations } from "next-intl"
import { Palette, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { brandPalette, normalizeBrandColor } from "@/convex/lib/brand/palette"

const TASTEO_DEFAULT = {
  gradientFrom: "#ec4899",
  gradientTo: "#f97316",
  accent: "#ff6b6b",
  soft: "#fffaf5",
}

/** Colour picker with a preview of how the public menu will use it. */
export function BrandColorField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useTranslations("settings.personalization.brandColor")
  const picked = normalizeBrandColor(value)
  const palette = brandPalette(picked) ?? TASTEO_DEFAULT
  const adjusted = picked !== null && brandPalette(picked)?.accent !== picked

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-gray-200 dark:border-[var(--color-border)]">
          <span className="sr-only">{t("label")}</span>
          <input
            type="color"
            value={picked ?? "#ff8533"}
            onChange={(event) => onChange(event.target.value)}
            className="absolute -inset-2 h-[calc(100%+1rem)] w-[calc(100%+1rem)] cursor-pointer border-0 p-0"
          />
        </label>
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
          placeholder="#c8413a"
          maxLength={7}
          aria-label={t("label")}
          aria-invalid={value !== "" && !picked}
          className="w-32 font-mono"
        />
        {value !== "" && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")} className="gap-1.5">
            <RotateCcw className="h-4 w-4" />
            {t("reset")}
          </Button>
        )}
      </div>
      {value !== "" && !picked && <p className="text-sm text-red-600">{t("invalid")}</p>}

      <div className="rounded-xl border border-gray-200 p-4 dark:border-[var(--color-border)]" style={{ backgroundColor: palette.soft }}>
        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-500">{t("preview")}</p>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-white p-3 shadow-sm">
          <div>
            <p className="font-medium text-gray-900">{t("sampleDish")}</p>
            <p className="font-semibold text-gray-900">12,50 €</p>
          </div>
          <span
            className="rounded-xl px-4 py-2 text-sm font-semibold text-white"
            style={{ backgroundImage: `linear-gradient(to right, ${palette.gradientFrom}, ${palette.gradientTo})` }}
          >
            {t("sampleButton")}
          </span>
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-sm text-gray-600">
          <Palette className="mt-0.5 h-4 w-4 shrink-0" />
          {picked ? (adjusted ? t("adjusted") : t("kept")) : t("none")}
        </p>
      </div>
    </div>
  )
}
