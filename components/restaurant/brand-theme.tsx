"use client"

import { useEffect } from "react"
import { useParams } from "next/navigation"
import { useQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import { brandCssVariables, brandPalette } from "@/convex/lib/brand/palette"

/**
 * Applies the restaurant's brand colour to its public pages. The variables go
 * on <html> so dialogs and drawers rendered in portals get them too; leaving
 * the restaurant's pages restores the Tasteo colours.
 */
export function BrandTheme() {
  const params = useParams<{ slug?: string }>()
  const slug = typeof params?.slug === "string" ? params.slug : undefined
  const brandColor = useQuery(api.public.getBrandColor, slug ? { slug } : "skip")

  useEffect(() => {
    const palette = brandPalette(brandColor)
    if (!palette) return
    const root = document.documentElement
    const variables = brandCssVariables(palette)
    for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value)
    return () => {
      for (const name of Object.keys(variables)) root.style.removeProperty(name)
    }
  }, [brandColor])

  return null
}
