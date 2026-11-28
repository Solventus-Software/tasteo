import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Page header with tab selection skeleton */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="h-8 w-32 rounded bg-gray-200 animate-pulse" />
          <div className="mt-2 h-4 w-72 rounded bg-gray-200 animate-pulse" />
        </div>
        {/* Tab cards skeleton */}
        <div className="flex gap-3">
          <div className="h-12 w-36 rounded-2xl bg-gray-200 animate-pulse" />
          <div className="h-12 w-32 rounded-2xl bg-gray-200 animate-pulse" />
        </div>
      </div>

      {/* Search and view mode skeleton */}
      <div className="flex items-center gap-4">
        <div className="flex-1 h-10 rounded-lg bg-gray-200 animate-pulse" />
        <div className="h-10 w-10 rounded bg-gray-200 animate-pulse" />
        <div className="h-10 w-10 rounded bg-gray-200 animate-pulse" />
      </div>

      {/* Content layout */}
      <div className="flex flex-col md:flex-row gap-6">
        {/* Categories sidebar skeleton */}
        <div className="md:w-80 lg:w-72 flex-shrink-0">
          <Card>
            <CardHeader className="space-y-3">
              <div className="h-6 w-28 rounded bg-gray-200 animate-pulse" />
              <div className="h-10 w-full rounded-lg bg-gray-200 animate-pulse" />
            </CardHeader>
            <CardContent className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 w-full rounded-lg bg-gray-200 animate-pulse" />
              ))}
              <div className="flex gap-2 pt-4">
                <div className="flex-1 h-10 rounded-lg bg-gray-200 animate-pulse" />
                <div className="flex-1 h-10 rounded-lg bg-gray-200 animate-pulse" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Menu items skeleton */}
        <div className="flex-1 min-w-0">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>
                    <div className="h-6 w-28 rounded bg-gray-200 animate-pulse" />
                  </CardTitle>
                  <CardDescription>
                    <div className="mt-2 h-4 w-48 rounded bg-gray-200 animate-pulse" />
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-10 w-24 rounded-lg bg-gray-200 animate-pulse" />
                  <div className="h-10 w-32 rounded-lg bg-gray-200 animate-pulse" />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 9 }).map((_, i) => (
                  <div key={i} className="rounded-2xl border-2 p-3 space-y-3">
                    {/* Image skeleton */}
                    <div className="aspect-[4/3] w-full rounded-xl bg-gray-200 animate-pulse" />
                    {/* Price skeleton */}
                    <div className="h-8 w-24 rounded bg-gray-200 animate-pulse" />
                    {/* Name skeleton */}
                    <div className="h-4 w-3/4 rounded bg-gray-200 animate-pulse" />
                    {/* Category and time skeleton */}
                    <div className="flex gap-2">
                      <div className="h-3 w-20 rounded bg-gray-200 animate-pulse" />
                      <div className="h-3 w-16 rounded bg-gray-200 animate-pulse" />
                    </div>
                    {/* Buttons skeleton */}
                    <div className="flex gap-2">
                      <div className="flex-1 h-10 rounded-full bg-gray-200 animate-pulse" />
                      <div className="h-10 w-10 rounded-full bg-gray-200 animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}


