"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { LockedFeature } from "@/lib/hooks/use-plan-access";
import { EarlyAccessCard } from "./early-access-card";

/**
 * The plan area the current page belongs to when this restaurant's plan does
 * not include it. Set by the route guard; read inside the dashboard shell so a
 * locked page keeps the sidebar and only its content becomes the early-access
 * card.
 */
const LockedFeatureContext = createContext<LockedFeature | null>(null);

export const LockedFeatureProvider = LockedFeatureContext.Provider;

/** The page, or the early-access card when its area is outside the plan. */
export function PlanGate({ children }: { children: ReactNode }) {
  const locked = useContext(LockedFeatureContext);
  return locked ? <EarlyAccessCard feature={locked} /> : <>{children}</>;
}
