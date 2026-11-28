export default function InventoryDashboardLoading() {
  return (
    <div className="space-y-6">
      {/* Header skeleton */}
      <div>
        <div className="h-8 w-48 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
        <div className="h-4 w-72 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-2" />
      </div>

      {/* Top Row: Three metric cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border bg-card p-6 shadow-sm">
            <div className="flex flex-row items-center justify-between space-y-0 pb-2">
              <div className="h-4 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-4 w-4 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            </div>
            <div className="h-8 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-4" />
            <div className="h-3 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-2" />
          </div>
        ))}
      </div>

      {/* Middle Row: Two cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category breakdown card */}
        <div className="rounded-lg border bg-card p-6 shadow-sm">
          <div className="h-5 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-6" />
          <div className="space-y-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-2">
                <div className="flex justify-between">
                  <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                  <div className="h-4 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                </div>
                <div className="h-2 w-full bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>

        {/* Low stock alerts card */}
        <div className="rounded-lg border bg-card p-6 shadow-sm">
          <div className="flex justify-between mb-6">
            <div className="h-5 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b last:border-0">
                <div className="flex-1">
                  <div className="h-4 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                  <div className="h-3 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-1" />
                </div>
                <div className="h-5 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Third Row: Two cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent adjustments card */}
        <div className="rounded-lg border bg-card p-6 shadow-sm">
          <div className="flex justify-between mb-6">
            <div className="h-5 w-40 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b last:border-0">
                <div className="flex-1">
                  <div className="h-4 w-28 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                  <div className="h-3 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-1" />
                </div>
                <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>

        {/* Top cost items card */}
        <div className="rounded-lg border bg-card p-6 shadow-sm">
          <div className="h-5 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-2" />
          <div className="h-3 w-48 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-6" />
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b last:border-0">
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                  <div className="flex-1">
                    <div className="h-4 w-28 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                    <div className="h-3 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-1" />
                  </div>
                </div>
                <div className="h-4 w-16 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Links Section */}
      <div className="rounded-lg border bg-card p-6 shadow-sm">
        <div className="h-5 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-6" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-lg border p-6">
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
                <div>
                  <div className="h-4 w-28 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
                  <div className="h-3 w-36 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mt-1" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
