"use client";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import React, { useState, createContext, useContext } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconMenu2, IconX } from "@tabler/icons-react";
import Link from "next/link";

interface Links {
  label: string;
  href: string;
  icon: React.JSX.Element | React.ReactNode;
  badge?: number | string;
  /** Not in the restaurant's plan: shown with a lock, opens the early-access card. */
  locked?: boolean;
  children?: Links[];
}

interface SidebarContextProps {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  animate: boolean;
}

const SidebarContext = createContext<SidebarContextProps | undefined>(
  undefined
);

export const useSidebar = () => {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return context;
};

export const SidebarProvider = ({
  children,
  open: openProp,
  setOpen: setOpenProp,
  animate = true,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
}) => {
  const [openState, setOpenState] = useState(false);

  const open = openProp !== undefined ? openProp : openState;
  const setOpen = setOpenProp !== undefined ? setOpenProp : setOpenState;

  return (
    <SidebarContext.Provider value={{ open, setOpen, animate: animate }}>
      {children}
    </SidebarContext.Provider>
  );
};

export const Sidebar = ({
  children,
  open,
  setOpen,
  animate,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
}) => {
  return (
    <SidebarProvider open={open} setOpen={setOpen} animate={animate}>
      {children}
    </SidebarProvider>
  );
};

interface SidebarBodyProps extends React.ComponentProps<typeof motion.div> {
  mobileHeader?: React.ReactNode;
  isPinned?: boolean;
  hideDesktop?: boolean;
}

export const SidebarBody = ({ mobileHeader, isPinned, hideDesktop, ...props }: SidebarBodyProps) => {
  return (
    <>
      {!hideDesktop && <DesktopSidebar isPinned={isPinned} {...props} />}
      <MobileSidebar mobileHeader={mobileHeader} {...(props as React.ComponentProps<"div">)} />
    </>
  );
};

export const DesktopSidebar = ({
  className,
  children,
  isPinned = false,
  ...props
}: React.ComponentProps<typeof motion.div> & {
  isPinned?: boolean;
}) => {
  const { open, setOpen, animate } = useSidebar();
  const [isTouchDevice, setIsTouchDevice] = React.useState(false);

  // Detect touch device on mount
  React.useEffect(() => {
    // Check if device supports touch
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    // Also check for hover capability (devices that support hover won't need tap to open)
    const hasHover = window.matchMedia('(hover: hover)').matches;
    setIsTouchDevice(hasTouch && !hasHover);
  }, []);

  const handleMouseEnter = () => {
    // Only auto-open on hover for non-touch devices and when not pinned
    if (!isTouchDevice && !isPinned) {
      setOpen(true);
    }
  };

  const handleMouseLeave = (e: React.MouseEvent) => {
    // Don't auto-close if pinned (pinned sidebar stays open)
    if (isPinned) {
      return;
    }

    // Only auto-close on hover for non-touch devices
    if (isTouchDevice) {
      return;
    }

    // Check if mouse is moving to a dropdown menu (which is rendered in a portal)
    const relatedTarget = e.relatedTarget;
    if (relatedTarget && relatedTarget instanceof HTMLElement) {
      // Check if the related target is a dropdown menu or inside one
      const isDropdownMenu = relatedTarget.closest('[role="menu"], [data-radix-popper-content-wrapper], [data-radix-dropdown-menu-content]');
      if (isDropdownMenu) {
        // Don't collapse if moving to dropdown menu
        return;
      }
    }

    // Check that no dropdown is open before collapsing
    const activeDropdown = document.querySelector('[role="menu"][data-state="open"], [data-radix-dropdown-menu-content][data-state="open"]');
    if (!activeDropdown) {
      setOpen(false);
    }
  };

  const handleToggleClick = () => {
    setOpen(!open);
  };

  const handleSidebarClick = (e: React.MouseEvent) => {
    // For touch devices, allow clicking anywhere on collapsed sidebar to expand
    // But don't allow collapsing when pinned
    if (isTouchDevice && !open && !isPinned) {
      const target = e.target as HTMLElement;
      // Don't toggle if clicking on interactive elements (links, buttons, dropdowns)
      const isInteractive = target.closest('a, button, [role="button"], [role="menu"], [data-radix-dropdown-menu-content]');
      if (!isInteractive) {
        handleToggleClick();
      }
    }
  };

  React.useEffect(() => {
    // Listen for clicks on dropdown menus to prevent sidebar collapse
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const dropdownMenu = target.closest('[role="menu"], [data-radix-dropdown-menu-content]');
      
      if (dropdownMenu) {
        // Check if the click originated from within the sidebar
        // (dropdown menus are rendered in portals, so we need to check the trigger)
        const sidebar = document.querySelector('[data-sidebar="desktop"]');
        
        // Find the dropdown trigger by looking for the button that opened this menu
        // Radix dropdowns use aria-controls to link trigger and menu
        const menuId = dropdownMenu.getAttribute('id');
        const dropdownTrigger = menuId 
          ? document.querySelector(`[aria-controls="${menuId}"], [aria-haspopup="dialog"][aria-expanded="true"]`)
          : null;
        
        // Only prevent collapse if:
        // 1. Sidebar is already open
        // 2. Dropdown trigger exists and is inside the sidebar
        // This prevents forcing sidebar to open when clicking dropdowns outside the sidebar
        if (open && sidebar && dropdownTrigger && sidebar.contains(dropdownTrigger)) {
          // Keep sidebar open when clicking on dropdown inside sidebar
          setOpen(true);
        }
        // If dropdown is outside sidebar or sidebar is closed, don't affect sidebar state
      }
    };

    document.addEventListener('mousedown', handleClick);
    return () => {
      document.removeEventListener('mousedown', handleClick);
    };
  }, [setOpen, open]);

  // Open sidebar when pinned
  React.useEffect(() => {
    if (isPinned) {
      setOpen(true);
    }
  }, [isPinned, setOpen]);

  // Close sidebar when clicking outside on touch devices (but not when pinned)
  React.useEffect(() => {
    if (!isTouchDevice || !open || isPinned) return;

    // Only handle click-outside for md+ viewports where the desktop sidebar is visible.
    // The desktop sidebar is hidden on mobile/tablet (hidden lg:flex), so this handler
    // should not run on those viewports to avoid interfering with MobileSidebar.
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    if (!mediaQuery.matches) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement;
      const sidebar = document.querySelector('[data-sidebar="desktop"]');

      // Don't close if clicking inside sidebar or on dropdown menus
      if (sidebar?.contains(target) || target.closest('[role="menu"], [data-radix-dropdown-menu-content]')) {
        return;
      }

      setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isTouchDevice, open, isPinned, setOpen]);

  return (
    <>
      <motion.div
        data-sidebar="desktop"
        className={cn(
          "h-dvh px-4 py-4 hidden lg:flex lg:flex-col bg-neutral-100 dark:bg-[var(--color-background)] w-[300px] shrink-0 fixed inset-y-0 left-0",
          // Add pointer cursor for touch devices when collapsed
          isTouchDevice && !open && "cursor-pointer",
          // Add z-index when floating (not pinned) and expanded to appear above content
          !isPinned && open && "z-40 shadow-2xl",
          // When pinned or collapsed, lower z-index
          (isPinned || !open) && "z-10",
          className
        )}
        animate={{
          width: animate ? (open ? "300px" : "80px") : "300px",
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleSidebarClick}
        {...props}
      >

        {/* Animate only the top content up when sidebar opens, keeping bottom profile fixed */}
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {React.Children.toArray(children as React.ReactNode).map((child, index) => {
            // Only animate the first child (top scrollable section), not the bottom profile
            if (index === 0) {
              return (
                <motion.div
                  key={index}
                  animate={{
                    y: isTouchDevice && open ? -12 : 0,
                  }}
                  transition={{
                    duration: 0.4,
                    ease: [0.4, 0, 0.2, 1], // Custom cubic-bezier for smoother easing
                  }}
                  className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
                >
                  {child}
                </motion.div>
              );
            }
            // Bottom section stays fixed (no animation, no shrink)
            return (
              <div key={index} className="shrink-0">
                {child}
              </div>
            );
          })}
        </div>
      </motion.div>
    </>
  );
};

interface MobileSidebarProps extends React.ComponentProps<"div"> {
  mobileHeader?: React.ReactNode;
}

export const MobileSidebar = ({
  className,
  children,
  mobileHeader,
  ...props
}: MobileSidebarProps) => {
  const { open, setOpen } = useSidebar();
  return (
    <>
      <div
        className={cn(
          "h-14 px-4 py-2 flex flex-row lg:hidden items-center gap-3 bg-neutral-100 dark:bg-[var(--color-background)] w-full fixed top-0 left-0 right-0 z-50 border-b border-neutral-200 dark:border-[var(--color-border)]"
        )}
        {...props}
      >
        {!open && mobileHeader ? (
          <>
            <div className="flex items-center flex-1 gap-3">
              {mobileHeader}
            </div>
            <IconMenu2
              className="text-neutral-800 dark:text-neutral-200 cursor-pointer shrink-0"
              onClick={() => setOpen(!open)}
            />
          </>
        ) : (
          <div className="flex justify-end z-20 w-full">
            <IconMenu2
              className="text-neutral-800 dark:text-neutral-200 cursor-pointer"
              onClick={() => setOpen(!open)}
            />
          </div>
        )}
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ x: "-100%", opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "-100%", opacity: 0 }}
              transition={{
                duration: 0.3,
                ease: "easeInOut",
              }}
              className={cn(
                "fixed h-full w-full inset-0 bg-white dark:bg-[var(--color-background)] p-10 z-[100] flex flex-col justify-between",
                className
              )}
            >
              <div
                className="absolute right-10 top-10 z-50 text-neutral-800 dark:text-neutral-200"
                onClick={() => setOpen(!open)}
              >
                <IconX />
              </div>
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
};

export const SidebarLink = ({
  link,
  className,
  isActive = false,
  onClick,
  ...props
}: {
  link: Links;
  className?: string;
  isActive?: boolean;
  onClick?: () => void;
}) => {
  const { open, animate, setOpen } = useSidebar();
  const [isExpanded, setIsExpanded] = useState(false);

  // Clone the icon element to update its className for active state
  const baseIcon = React.isValidElement(link.icon)
    ? React.cloneElement(link.icon as React.ReactElement<{ className?: string }>, {
        className: cn(
          (link.icon as React.ReactElement<{ className?: string }>).props?.className || "",
          isActive ? "text-tasteo-white" : "text-neutral-700 dark:text-neutral-200",
          link.locked && !isActive && "opacity-50"
        )
      })
    : link.icon;
  // Outside the plan: dimmed, with a small lock on the icon while the sidebar
  // is collapsed (expanded, the lock sits after the label).
  const iconElement = link.locked ? (
    <span className="relative inline-flex shrink-0">
      {baseIcon}
      {animate && !open && (
        <span
          aria-hidden
          className="absolute -bottom-1 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white ring-1 ring-neutral-200 dark:bg-neutral-800 dark:ring-neutral-700"
        >
          <Lock className="h-2 w-2 text-neutral-500" />
        </span>
      )}
    </span>
  ) : (
    baseIcon
  );

  // If link has children and onClick is provided, render as drill-down trigger
  if (link.children && link.children.length > 0 && onClick) {
    return (
      <button
        onClick={onClick}
        className={cn(
          "flex items-center justify-start gap-2 group/sidebar py-2.5 rounded-md px-3 transition-all duration-200 w-full",
          isActive
            ? "bg-tasteo-gradient-primary text-tasteo-white shadow-sm"
            : "text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] hover:translate-x-1 hover:shadow-sm",
          className
        )}
      >
        {iconElement}

        <motion.span
          animate={{
            display: animate ? (open ? "inline-block" : "none") : "inline-block",
            opacity: animate ? (open ? 1 : 0) : 1,
          }}
          className={cn(
            "text-sm transition-all duration-150 whitespace-pre inline-block !p-0 !m-0 flex-1 text-left",
            isActive ? "text-tasteo-white font-medium" : "text-neutral-700 dark:text-neutral-200"
          )}
        >
          {link.label}
        </motion.span>

        {link.locked && (
          <motion.span
            animate={{
              display: animate ? (open ? "inline-block" : "none") : "inline-block",
              opacity: animate ? (open ? 1 : 0) : 1,
            }}
            aria-hidden
          >
            <Lock className="h-3.5 w-3.5 text-neutral-400" />
          </motion.span>
        )}
        {link.badge !== undefined && link.badge !== 0 && (
          <motion.span
            animate={{
              display: animate ? (open ? "inline-block" : "none") : "inline-block",
              opacity: animate ? (open ? 1 : 0) : 1,
            }}
            className={cn(
              "text-xs px-2 py-0.5 rounded-full",
              isActive
                ? "bg-tasteo-white text-red-600"
                : "bg-tasteo-secondary text-tasteo-white"
            )}
          >
            {link.badge}
          </motion.span>
        )}

        <motion.svg
          animate={{
            display: animate ? (open ? "inline-block" : "none") : "inline-block",
            opacity: animate ? (open ? 1 : 0) : 1,
          }}
          className={cn(
            "h-4 w-4 shrink-0",
            isActive ? "text-tasteo-white" : "text-neutral-700 dark:text-neutral-200"
          )}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </motion.svg>
      </button>
    );
  }

  // If link has children but no onClick (fallback to accordion mode)
  if (link.children && link.children.length > 0) {
    return (
      <div className="flex flex-col">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className={cn(
            "flex items-center justify-start gap-2 group/sidebar py-2.5 rounded-md px-3 transition-all duration-200 w-full",
            isActive
            ? "bg-tasteo-gradient-primary text-tasteo-white shadow-sm"
            : "text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] hover:translate-x-1 hover:shadow-sm",
            className
          )}
        >
          {iconElement}

          <motion.span
            animate={{
              display: animate ? (open ? "inline-block" : "none") : "inline-block",
              opacity: animate ? (open ? 1 : 0) : 1,
            }}
            className={cn(
              "text-sm transition-all duration-150 whitespace-pre inline-block !p-0 !m-0 flex-1 text-left",
              isActive ? "text-tasteo-white font-medium" : "text-neutral-700 dark:text-neutral-200"
            )}
          >
            {link.label}
          </motion.span>

          {link.locked && (
          <motion.span
            animate={{
              display: animate ? (open ? "inline-block" : "none") : "inline-block",
              opacity: animate ? (open ? 1 : 0) : 1,
            }}
            aria-hidden
          >
            <Lock className="h-3.5 w-3.5 text-neutral-400" />
          </motion.span>
        )}
        {link.badge !== undefined && link.badge !== 0 && (
            <motion.span
              animate={{
                display: animate ? (open ? "inline-block" : "none") : "inline-block",
                opacity: animate ? (open ? 1 : 0) : 1,
              }}
              className={cn(
                "text-xs px-2 py-0.5 rounded-full",
                isActive
                  ? "bg-tasteo-white text-red-600"
                  : "bg-tasteo-secondary text-tasteo-white"
              )}
            >
              {link.badge}
            </motion.span>
          )}

          <motion.svg
            animate={{
              display: animate ? (open ? "inline-block" : "none") : "inline-block",
              opacity: animate ? (open ? 1 : 0) : 1,
              rotate: isExpanded ? 180 : 0,
            }}
            className={cn(
              "h-4 w-4 shrink-0 transition-transform",
              isActive ? "text-tasteo-white" : "text-neutral-700 dark:text-neutral-200"
            )}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </motion.svg>
        </button>

        <AnimatePresence>
          {isExpanded && open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="pl-4 mt-1 space-y-1">
                {link.children.map((child, idx) => (
                  <SidebarLink
                    key={idx}
                    link={child}
                    isActive={false} // You can pass child-specific active state here
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Regular link without children
  return (
    <Link
      href={link.href}
      onClick={() => {
        // Close sidebar on mobile after navigation
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          setOpen(false);
        }
      }}
      className={cn(
        "flex items-center justify-start gap-2 group/sidebar py-2.5 rounded-md px-3 transition-all duration-200",
        isActive
            ? "bg-tasteo-gradient-primary text-tasteo-white shadow-sm"
            : "text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] hover:translate-x-1 hover:shadow-sm",
        className
      )}
      {...props}
    >
      {iconElement}

      <motion.span
        animate={{
          display: animate ? (open ? "inline-block" : "none") : "inline-block",
          opacity: animate ? (open ? 1 : 0) : 1,
        }}
        className={cn(
          "text-sm transition-all duration-150 whitespace-pre inline-block !p-0 !m-0",
          isActive ? "text-tasteo-white font-medium" : "text-neutral-700 dark:text-neutral-200"
        )}
      >
        {link.label}
      </motion.span>
      {link.locked && (
          <motion.span
            animate={{
              display: animate ? (open ? "inline-block" : "none") : "inline-block",
              opacity: animate ? (open ? 1 : 0) : 1,
            }}
            aria-hidden
          >
            <Lock className="h-3.5 w-3.5 text-neutral-400" />
          </motion.span>
        )}
        {link.badge !== undefined && link.badge !== 0 && (
        <motion.span
          animate={{
            display: animate ? (open ? "inline-block" : "none") : "inline-block",
            opacity: animate ? (open ? 1 : 0) : 1,
          }}
          className={cn(
            "ml-auto text-xs px-2 py-0.5 rounded-full",
            isActive
              ? "bg-tasteo-white text-red-600"
              : "bg-tasteo-secondary text-tasteo-white"
          )}
        >
          {link.badge}
        </motion.span>
      )}
    </Link>
  );
};
