"use client"

import { useEffect, useState } from "react"
import QRCode from "qrcode"
import { useTranslations } from "next-intl"
import { Copy, Download, ExternalLink, QrCode } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { APP_URL } from "@/lib/config/site"

/** The public menu's link and a QR code to print for the tables or the door. */
export function MenuQrCard({ slug, restaurantName }: { slug: string; restaurantName: string }) {
  const t = useTranslations("settings.personalization.menuQr")
  const url = `${APP_URL.replace(/\/$/, "")}/${slug}`
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M" })
      .then((dataUrl) => !cancelled && setQr(dataUrl))
      .catch(() => !cancelled && setQr(null))
    return () => {
      cancelled = true
    }
  }, [url])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t("copied"))
    } catch {
      toast.error(t("copyFailed"))
    }
  }

  const download = () => {
    if (!qr) return
    const link = document.createElement("a")
    link.href = qr
    link.download = `${slug}-menu-qr.png`
    link.click()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <QrCode className="h-5 w-5" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white p-2 dark:border-[var(--color-border)]">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt={t("qrAlt", { name: restaurantName })} className="h-full w-full" />
          ) : (
            <QrCode className="h-10 w-10 text-gray-300" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <Input value={url} readOnly aria-label={t("linkLabel")} className="font-mono text-sm" onFocus={(event) => event.target.select()} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={copy} className="gap-1.5">
              <Copy className="h-4 w-4" />
              {t("copy")}
            </Button>
            <Button type="button" variant="outline" size="sm" asChild className="gap-1.5">
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
                {t("open")}
              </a>
            </Button>
            <Button type="button" size="sm" onClick={download} disabled={!qr} className="gap-1.5">
              <Download className="h-4 w-4" />
              {t("download")}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
