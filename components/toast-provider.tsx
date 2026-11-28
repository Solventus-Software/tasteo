"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { Toaster, toast } from "sonner"

export function ToastProvider() {
  const pathname = usePathname()
  const suppressToasts = pathname.startsWith("/dashboard/register")

  useEffect(() => {
    if (suppressToasts) {
      toast.dismiss()
    }
  }, [suppressToasts])

  // Don't render Toaster at all on register page — Sonner's useEffect leaks
  // keydown listeners (new closure each re-render, never cleaned up).
  // Previously we only hid it with CSS, but the component still mounted.
  if (suppressToasts) return null

  return (
    <Toaster
      position="top-right"
      offset={16}
      gap={8}
      toastOptions={{
        style: {
          background: "hsl(var(--card))",
          color: "hsl(var(--card-foreground))",
          border: "1px solid hsl(var(--border))",
          borderRadius: "0.6rem",
          boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.05)",
          backdropFilter: "blur(8px)",
        },
        className: "toast-enhanced",
      }}
      theme="light"
      richColors
      closeButton
      expand
      duration={4000}
    />
  )
} 
