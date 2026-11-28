import type { Order, OrderStructuredMenuSelection } from "@/components/pos/types"

export function getOrderStatusColor(status: string): string {
  switch (status) {
    case "pending":
      return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300"
    case "accepted":
      return "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300"
    case "preparing":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    case "ready":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    case "delivered":
      return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
    case "completed":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    case "cancelled":
      return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
    default:
      return "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
  }
}

export function getOrderStatusLabel(status: string, t: (key: string) => string): string {
  switch (status) {
    case "pending":
      return t("status.pending")
    case "accepted":
      return t("status.accepted")
    case "preparing":
      return t("status.preparing")
    case "ready":
      return t("status.ready")
    case "delivered":
      return t("status.delivered")
    case "completed":
      return t("status.completed")
    case "cancelled":
      return t("status.cancelled")
    default:
      return status
  }
}

export function canCancelOrder(order: Order | undefined): boolean {
  if (!order) return false
  if (order.status === "completed" && order.payment_status === "refunded") return true
  return order.status !== "completed" && order.status !== "cancelled"
}

export type CourseSelectionGroups = Record<
  string,
  {
    course: OrderStructuredMenuSelection["course"]
    items: OrderStructuredMenuSelection[]
  }
>

export function groupSelectionsByCourse(
  selections: OrderStructuredMenuSelection[] = []
): CourseSelectionGroups {
  return selections.reduce((acc, selection) => {
    const courseId = selection.course_id
    if (!courseId) return acc
    if (!acc[courseId]) {
      acc[courseId] = {
        course: selection.course,
        items: [],
      }
    }
    acc[courseId].items.push(selection)
    return acc
  }, {} as CourseSelectionGroups)
}
