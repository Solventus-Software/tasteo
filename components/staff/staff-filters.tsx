"use client"

import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StaffRole } from "./types"
import { useTranslations } from 'next-intl'

interface StaffFiltersProps {
  searchQuery: string
  selectedRole: StaffRole | 'all'
  onSearchChange: (query: string) => void
  onRoleChange: (role: StaffRole | 'all') => void
}

export function StaffFilters({ 
  searchQuery, 
  selectedRole, 
  onSearchChange, 
  onRoleChange 
}: StaffFiltersProps) {
  const t = useTranslations('staff')
  
  const roleConfig = {
    all: t('filters.all'),
    admin: t('filters.admin'),
    restaurant_owner: t('filters.owner'),
    manager: t('filters.manager'),
    employee: t('filters.employee')
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex-1">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            placeholder={t('filters.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
        {Object.entries(roleConfig).map(([role, label]) => (
          <Button
            key={role}
            variant={selectedRole === role ? "default" : "outline"}
            size="lg"
            onClick={() => onRoleChange(role as StaffRole | 'all')}
            className={`shrink-0 ${selectedRole === role ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white" : ""}`}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  )
}
