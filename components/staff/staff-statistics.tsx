"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Users, Clock, Shield } from "lucide-react"
import { StaffStatistics } from "./types"
import { useTranslations } from 'next-intl'

interface StaffStatisticsProps {
  statistics: StaffStatistics
}

export function StaffStatisticsCards({ statistics }: StaffStatisticsProps) {
  const t = useTranslations('staff')
  
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{t('statistics.totalStaff')}</CardTitle>
          <Users className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{statistics.total}</div>
          <p className="text-xs text-muted-foreground">
            {t('statistics.activeCount', { active: statistics.active, inactive: statistics.inactive })}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{t('statistics.active')}</CardTitle>
          <div className="h-4 w-4 rounded-full bg-green-500" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{statistics.active}</div>
          <p className="text-xs text-muted-foreground">
            {t('statistics.percentOfTotal', { 
              percent: statistics.total > 0 ? ((statistics.active / statistics.total) * 100).toFixed(0) : 0 
            })}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{t('statistics.online')}</CardTitle>
          <Clock className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{statistics.online}</div>
          <p className="text-xs text-muted-foreground">
            {t('statistics.last30Minutes')}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{t('statistics.roles')}</CardTitle>
          <Shield className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {Object.keys(statistics.byRole).length}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('statistics.differentRoles')}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
