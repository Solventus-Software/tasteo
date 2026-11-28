export default function SuppliersLoading() {
  return (
    <div className="space-y-6">
      {/* Header skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="h-8 w-40 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          <div className="h-4 w-64 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-2" />
        </div>
        <div className="h-10 w-36 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
      </div>

      {/* Filters skeleton */}
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          {/* Search */}
          <div className="flex-1 max-w-md">
            <div className="h-10 w-full bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>
          {/* Status filter */}
          <div className="w-40">
            <div className="h-10 w-full bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>
        </div>
      </div>

      {/* Table skeleton */}
      <div className="rounded-md border">
        <div className="p-4">
          {/* Table header */}
          <div className="flex gap-4 pb-4 border-b">
            <div className="h-4 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-28 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-36 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>

          {/* Table rows */}
          {[...Array(8)].map((_, i) => (
            <div key={i} className="flex gap-4 py-4 border-b last:border-b-0">
              <div className="h-4 w-36 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-4 w-28 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-4 w-40 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-6 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-6 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="flex gap-2">
                <div className="h-8 w-8 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                <div className="h-8 w-8 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
