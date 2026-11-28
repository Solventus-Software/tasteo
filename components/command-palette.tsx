"use client"

import { useState, useEffect, forwardRef, useImperativeHandle } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useServices } from "@/lib/hooks/use-services"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import {
  LayoutDashboard,
  TrendingUp,
  Users,
  Settings,
  Plus,
  Monitor,
  ClipboardList,
  Notebook,
  Table,
  ShoppingBag,
  LayoutGrid,
  Building,
  CreditCard,
  Palette,
  Plug,
  Receipt,
  UserCircle,
} from "lucide-react"

// These will be created inside the component to use translations

export interface CommandPaletteRef {
  open: () => void
}

export const CommandPalette = forwardRef<CommandPaletteRef>((props, ref) => {
  const t = useTranslations('dashboard.sidebar')
  const tPalette = useTranslations('dashboard.commandPalette')
  const { subscriptions } = useServices()
  const [open, setOpen] = useState(false)
  const router = useRouter()

  const navigationItems = [
    { name: t('dashboard'), href: "/dashboard", icon: LayoutDashboard },
    { name: t('register'), href: "/dashboard/register", icon: Monitor },
    { name: t('orders'), href: "/dashboard/orders", icon: ClipboardList },
    { name: t('menu'), href: "/dashboard/menu", icon: Notebook },
    { name: t('tables'), href: "/dashboard/tables", icon: Table },
    { name: t('analytics'), href: "/dashboard/analytics", icon: TrendingUp },
    { name: t('staff'), href: "/dashboard/staff", icon: Users },
    { name: t('settings'), href: "/dashboard/settings", icon: Settings },
  ]

  const quickActions = [
    { name: tPalette('addProduct'), href: "/dashboard/items?action=new", icon: Plus },
    { name: tPalette('createCategory'), href: "/dashboard/categories?action=new", icon: LayoutGrid },
    { name: tPalette('addTable'), href: "/dashboard/tables?action=new", icon: Table },
    { name: tPalette('newStaffMember'), href: "/dashboard/staff?action=new", icon: Users },
    { name: tPalette('viewAnalytics'), href: "/dashboard/analytics", icon: TrendingUp },
    { name: tPalette('myProfile'), href: "/dashboard/profile", icon: UserCircle },
  ]

  const settingsShortcuts = [
    { name: tPalette('restaurantSettings'), href: "/dashboard/settings#restaurant", icon: Building },
    { name: tPalette('paymentSettings'), href: "/dashboard/settings#payments", icon: CreditCard },
    { name: tPalette('personalization'), href: "/dashboard/settings#personalization", icon: Palette },
    { name: tPalette('integrations'), href: "/dashboard/settings#integrations", icon: Plug },
    ...(subscriptions
      ? [{ name: tPalette('subscription'), href: "/dashboard/settings#subscription", icon: Receipt }]
      : []),
  ]

  const menuShortcuts = [
    { name: t('products'), href: "/dashboard/items", icon: ShoppingBag },
    { name: t('categories'), href: "/dashboard/categories", icon: LayoutGrid },
    { name: t('menus'), href: "/dashboard/menu", icon: Notebook },
  ]

  useImperativeHandle(ref, () => ({
    open: () => setOpen(true)
  }))

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((open) => !open)
      }
    }

    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const handleSelect = (href: string) => {
    setOpen(false)
    router.push(href)
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command>
        <CommandInput placeholder={tPalette('searchPlaceholder')} />
        <CommandList>
          <CommandEmpty>{tPalette('noResults')}</CommandEmpty>

          <CommandGroup heading={tPalette('mainNavigation')}>
            {navigationItems.map((item) => (
              <CommandItem
                key={item.name}
                onSelect={() => handleSelect(item.href)}
              >
                <item.icon className="mr-2 h-4 w-4" />
                {item.name}
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading={tPalette('quickActions')}>
            {quickActions.map((action) => (
              <CommandItem
                key={action.name}
                onSelect={() => handleSelect(action.href)}
              >
                <action.icon className="mr-2 h-4 w-4" />
                {action.name}
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading={tPalette('menu')}>
            {menuShortcuts.map((item) => (
              <CommandItem
                key={item.name}
                onSelect={() => handleSelect(item.href)}
              >
                <item.icon className="mr-2 h-4 w-4" />
                {item.name}
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading={tPalette('settings')}>
            {settingsShortcuts.map((item) => (
              <CommandItem
                key={item.name}
                onSelect={() => handleSelect(item.href)}
              >
                <item.icon className="mr-2 h-4 w-4" />
                {item.name}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
})

CommandPalette.displayName = "CommandPalette" 