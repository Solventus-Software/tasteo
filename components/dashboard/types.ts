export interface DashboardStats {
  todayRevenue: number;
  yesterdayRevenue: number;
  revenueChange: number;
  totalActiveOrders: number;
  preparingOrders: number;
  readyOrders: number;
  acceptedOrders: number;
  pendingOrders: number;
  totalTables: number;
  occupiedTables: number;
  occupancyRate: number;
  todayOrdersCount: number;
  yesterdayOrdersCount: number;
}

export interface RevenueDataPoint {
  name: string;
  revenue: number;
  orders: number;
}

export interface PopularItem {
  id: string;
  name: string;
  sales: number;
  revenue: number;
}

export interface RecentOrder {
  id: string;
  customer: string;
  items: string;
  status: 'pending' | 'accepted' | 'preparing' | 'ready' | 'delivered' | 'cancelled';
  time: string;
  total: number;
}

export interface HourlyDataPoint {
  hour: string;
  orders: number;
}

export interface ActivityFeedItem {
  id: number;
  type: 'order' | 'payment' | 'table' | 'system';
  message: string;
  time: string;
  status?: 'success' | 'warning' | 'error' | 'info';
}

export interface DashboardFilters {
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
  includeHourly?: boolean;
}