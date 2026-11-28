

export const statusColors: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "outline",
  accepted: "secondary",
  preparing: "secondary",
  ready: "default",
  delivered: "default",
  cancelled: "destructive",
  completed: "default",
}

export type OrderStatus =
  | "pending"
  | "accepted"
  | "preparing"
  | "ready"
  | "delivered"
  | "cancelled"
  | "completed"

export type StatusAction = {
  to: OrderStatus
  labelKey: string
  className: string
}

export function getNextStatusActions(status: string, paymentStatus: string): StatusAction[] {
  switch (status) {
    case "pending":
      return [
        {
          to: "accepted",
          labelKey: "statusActions.accept",
          className: "bg-indigo-600 hover:bg-indigo-700 text-white",
        },
        {
          to: "preparing",
          labelKey: "statusActions.acceptAndPrepare",
          className: "bg-blue-600 hover:bg-blue-700 text-white",
        },
      ]
    case "accepted":
      return [
        {
          to: "preparing",
          labelKey: "statusActions.markPreparing",
          className: "bg-blue-600 hover:bg-blue-700 text-white",
        },
      ]
    case "preparing":
      return [
        {
          to: "ready",
          labelKey: "statusActions.markReady",
          className: "bg-teal-700 hover:bg-teal-800 text-white",
        },
      ]
    case "ready":
    case "delivered":
      if (paymentStatus !== "paid") return []
      return [
        {
          to: "completed",
          labelKey: "statusActions.complete",
          className: "bg-green-600 hover:bg-green-700 text-white",
        },
      ]
    default:
      return []
  }
}
