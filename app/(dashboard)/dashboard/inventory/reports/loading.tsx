import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";

export default function InventoryReportsLoading() {
  return (
    <div className="space-y-6">
      {/* Page Header Skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="h-8 w-48 rounded bg-muted animate-pulse" />
          <div className="h-4 w-64 rounded bg-muted animate-pulse mt-2" />
        </div>
        <div className="h-10 w-32 rounded bg-muted animate-pulse" />
      </div>

      {/* Date Range Selector Skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="h-6 w-32 rounded bg-muted animate-pulse" />
          <div className="h-4 w-48 rounded bg-muted animate-pulse mt-1" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-10 w-20 rounded bg-muted animate-pulse" />
          <div className="h-10 w-20 rounded bg-muted animate-pulse" />
          <div className="h-10 w-32 rounded bg-muted animate-pulse" />
        </div>
      </div>

      {/* Summary Metrics Skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <div className="h-4 w-24 rounded bg-muted animate-pulse" />
              <div className="h-4 w-4 rounded bg-muted animate-pulse" />
            </CardHeader>
            <CardContent>
              <div className="h-8 w-28 rounded bg-muted animate-pulse" />
              <div className="h-3 w-20 rounded bg-muted animate-pulse mt-2" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts Row 1 Skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[1, 2].map((i) => (
          <Card key={i} className="shadow-sm">
            <CardHeader>
              <div className="h-5 w-40 rounded bg-muted animate-pulse" />
              <div className="h-4 w-56 rounded bg-muted animate-pulse mt-1" />
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full rounded bg-muted animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts Row 2 Skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[1, 2].map((i) => (
          <Card key={i} className="shadow-sm">
            <CardHeader>
              <div className="h-5 w-36 rounded bg-muted animate-pulse" />
              <div className="h-4 w-48 rounded bg-muted animate-pulse mt-1" />
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full rounded bg-muted animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Low Margin Items Table Skeleton */}
      <Card className="shadow-sm">
        <CardHeader>
          <div className="h-5 w-32 rounded bg-muted animate-pulse" />
          <div className="h-4 w-64 rounded bg-muted animate-pulse mt-1" />
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 w-full rounded bg-muted animate-pulse" />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
