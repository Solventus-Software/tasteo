"use client"

import { useTranslations } from "next-intl"
import {
  Upload,
  Download,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"

export function IntegrationSettings() {
  const t = useTranslations('settings.integrations')
  
  return (
    <div className="space-y-6 pt-4">
      <Card className="bg-gradient-to-br from-orange-50 to-pink-50 dark:from-orange-950/30 dark:to-pink-950/30 border-orange-200 dark:border-orange-800 relative">
        <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
          <Badge className="bg-gradient-to-r from-brand-orange to-brand-pink text-white border-0 shadow-lg px-4 py-1.5">
            {t('comingSoon')}
          </Badge>
        </div>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 blur-sm pointer-events-none">
            <Upload className="h-5 w-5" />
            {t('importExport.title')}
          </CardTitle>
          <CardDescription className="blur-sm pointer-events-none">
            {t('importExport.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 blur-sm pointer-events-none">
          <div className="space-y-3">
            <Button variant="outline" className="w-full" disabled>
              <Upload className="mr-2 h-4 w-4" />
              {t('importExport.importMenu')}
            </Button>
            <Button variant="outline" className="w-full" disabled>
              <Download className="mr-2 h-4 w-4" />
              {t('importExport.exportData')}
            </Button>
            <Button variant="outline" className="w-full" disabled>
              <Download className="mr-2 h-4 w-4" />
              {t('importExport.fullBackup')}
            </Button>
          </div>
          <Separator />
          <div className="space-y-2">
            <Label className="text-gray-700 dark:text-foreground">{t('importExport.lastBackup')}</Label>
            <div className="text-sm text-gray-500 dark:text-muted-foreground">{t('importExport.availableSoon')}</div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-2xl font-satoshi blur-sm pointer-events-none">{t('title')}</CardTitle>
          <CardDescription className="blur-sm pointer-events-none">
            {t('description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 blur-sm pointer-events-none">
            <div className="flex items-center justify-between p-4 rounded-lg border border-gray-200 dark:border-[var(--color-border)]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center">
                  <span className="text-gray-700 dark:text-foreground font-semibold text-sm">G</span>
                </div>
                <div>
                  <div className="font-medium text-gray-900 dark:text-foreground">{t('google.name')}</div>
                  <div className="text-sm text-gray-500 dark:text-muted-foreground">{t('google.description')}</div>
                </div>
              </div>
              <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30">{t('comingSoon')}</Badge>
            </div>

            <div className="flex items-center justify-between p-4 rounded-lg border border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center">
                  <span className="text-gray-700 dark:text-foreground font-semibold text-sm">T</span>
                </div>
                <div>
                  <div className="font-medium text-gray-900 dark:text-foreground">{t('tripadvisor.name')}</div>
                  <div className="text-sm text-gray-500 dark:text-muted-foreground">{t('tripadvisor.description')}</div>
                </div>
              </div>
              <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30">{t('comingSoon')}</Badge>
            </div>

            <div className="flex items-center justify-between p-4 rounded-lg border border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center">
                  <span className="text-gray-700 dark:text-foreground font-semibold text-sm">D</span>
                </div>
                <div>
                  <div className="font-medium text-gray-900 dark:text-foreground">{t('deliveroo.name')}</div>
                  <div className="text-sm text-gray-500 dark:text-muted-foreground">{t('deliveroo.description')}</div>
                </div>
              </div>
              <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30">{t('comingSoon')}</Badge>
            </div>

            <div className="flex items-center justify-between p-4 rounded-lg border border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center">
                  <span className="text-gray-700 dark:text-foreground font-semibold text-sm">F</span>
                </div>
                <div>
                  <div className="font-medium text-gray-900 dark:text-foreground">{t('thefork.name')}</div>
                  <div className="text-sm text-gray-500 dark:text-muted-foreground">{t('thefork.description')}</div>
                </div>
              </div>
              <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30">{t('comingSoon')}</Badge>
            </div>

            <Separator className="my-4" />

            <div>
              <div className="text-sm font-medium text-gray-700 dark:text-foreground mb-3">{t('deliveryServices.title')}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="flex flex-col items-center p-3 rounded-lg border border-gray-200 dark:border-[var(--color-border)]">
                  <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center mb-2">
                    <span className="text-gray-700 dark:text-foreground font-semibold text-sm">G</span>
                  </div>
                  <div className="text-xs font-medium text-gray-700 dark:text-foreground text-center mb-1">{t('deliveryServices.glovo')}</div>
                  <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30 text-xs">{t('comingSoon')}</Badge>
                </div>
                <div className="flex flex-col items-center p-3 rounded-lg border border-gray-200 dark:border-[var(--color-border)]">
                  <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center mb-2">
                    <span className="text-gray-700 dark:text-foreground font-semibold text-sm">U</span>
                  </div>
                  <div className="text-xs font-medium text-gray-700 dark:text-foreground text-center mb-1">{t('deliveryServices.ubereats')}</div>
                  <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30 text-xs">{t('comingSoon')}</Badge>
                </div>
                <div className="flex flex-col items-center p-3 rounded-lg border border-gray-200 dark:border-[var(--color-border)]">
                  <div className="w-10 h-10 bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg flex items-center justify-center mb-2">
                    <span className="text-gray-700 dark:text-foreground font-semibold text-sm">J</span>
                  </div>
                  <div className="text-xs font-medium text-gray-700 dark:text-foreground text-center mb-1">{t('deliveryServices.justeat')}</div>
                  <Badge className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/30 text-xs">{t('comingSoon')}</Badge>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
