import { Card, CardContent, CardHeader } from "@/components/ui/card"

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Page header skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="h-8 w-32 rounded bg-gray-200 animate-pulse" />
          <div className="mt-2 h-4 w-72 rounded bg-gray-200 animate-pulse" />
        </div>
      </div>

      {/* Section header with time range selector skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="h-6 w-40 rounded bg-gray-200 animate-pulse" />
          <div className="mt-2 h-4 w-32 rounded bg-gray-200 animate-pulse" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-10 w-24 rounded bg-gray-200 animate-pulse" />
          <div className="h-10 w-20 rounded bg-gray-200 animate-pulse" />
        </div>
      </div>

      {/* Key Metrics Cards skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <div className="h-4 w-24 rounded bg-gray-200 animate-pulse" />
              <div className="h-4 w-4 rounded bg-gray-200 animate-pulse" />
            </CardHeader>
            <CardContent>
              <div className="h-8 w-28 rounded bg-gray-200 animate-pulse" />
              <div className="mt-2 h-3 w-36 rounded bg-gray-200 animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Revenue Chart skeleton */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <div className="h-6 w-24 rounded bg-gray-200 animate-pulse" />
                <div className="mt-2 h-4 w-48 rounded bg-gray-200 animate-pulse" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-8 w-20 rounded bg-gray-200 animate-pulse" />
                <div className="h-8 w-20 rounded bg-gray-200 animate-pulse" />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] flex items-center justify-center">
              <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
            </div>
          </CardContent>
        </Card>

        {/* Orders by Hour skeleton */}
        <Card>
          <CardHeader>
            <div className="h-6 w-32 rounded bg-gray-200 animate-pulse" />
            <div className="mt-2 h-4 w-48 rounded bg-gray-200 animate-pulse" />
          </CardHeader>
          <CardContent>
            <div className="h-[300px] flex items-center justify-center">
              <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Additional Charts skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Popular Items skeleton */}
        <Card>
          <CardHeader>
            <div className="h-6 w-36 rounded bg-gray-200 animate-pulse" />
            <div className="mt-2 h-4 w-48 rounded bg-gray-200 animate-pulse" />
          </CardHeader>
          <CardContent>
            <div className="h-[300px] flex items-center justify-center">
              <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
