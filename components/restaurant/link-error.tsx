"use client"

import { msg } from "@/lib/i18n/msg"

/** Full-page message for a guest whose QR link cannot be used. */
export function LinkError({ kind }: { kind: "qr" | "session" }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-red-600">
          {kind === "qr" ? msg("Código QR no válido") : msg("Error en la sesión")}
        </h1>
        <p className="text-gray-600 mt-2">
          {kind === "qr"
            ? msg("Este código QR no es válido o el restaurante no está activo.")
            : msg("Vuelve a escanear el código QR para continuar.")}
        </p>
      </div>
    </div>
  )
}
