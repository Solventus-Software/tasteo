export default function RegisterLoading() {
  return (
    <div className="h-[calc(100dvh-8rem)] flex gap-4">
      {/* Left side skeleton */}
      <div className="flex-1 flex flex-col gap-4">
        {/* Search and filters skeleton */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
          <div className="flex gap-4 items-center mb-4">
            <div className="flex-1 h-10 bg-gray-200 rounded animate-pulse"></div>
            <div className="h-10 w-32 bg-gray-200 rounded animate-pulse"></div>
          </div>
          <div className="flex gap-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-8 w-20 bg-gray-200 rounded animate-pulse"></div>
            ))}
          </div>
        </div>

        {/* Product grid skeleton */}
        <div className="flex-1 bg-white rounded-xl shadow-sm border border-gray-200 p-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="p-4 rounded-lg border-2 border-gray-200">
                <div className="aspect-square bg-gray-200 rounded-md mb-2 animate-pulse"></div>
                <div className="h-4 bg-gray-200 rounded mb-2 animate-pulse"></div>
                <div className="h-6 w-20 bg-gray-300 rounded animate-pulse"></div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right side skeleton */}
      <div className="w-96 flex flex-col gap-4">
        <div className="flex-1 bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="p-4 border-b">
            <div className="h-6 w-32 bg-gray-200 rounded animate-pulse"></div>
          </div>
          <div className="flex-1 flex items-center justify-center p-12">
            <div className="text-center">
              <div className="h-12 w-12 bg-gray-200 rounded-full mx-auto mb-2 animate-pulse"></div>
              <div className="h-4 w-24 bg-gray-100 rounded mx-auto animate-pulse"></div>
            </div>
          </div>
          <div className="border-t p-4 space-y-2">
            <div className="flex justify-between">
              <div className="h-4 w-16 bg-gray-200 rounded animate-pulse"></div>
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse"></div>
            </div>
            <div className="flex justify-between">
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse"></div>
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse"></div>
            </div>
            <div className="flex justify-between pt-2 border-t">
              <div className="h-6 w-16 bg-gray-300 rounded animate-pulse"></div>
              <div className="h-6 w-24 bg-gray-300 rounded animate-pulse"></div>
            </div>
          </div>
          <div className="p-4 border-t">
            <div className="h-12 bg-gray-200 rounded animate-pulse"></div>
          </div>
        </div>
      </div>
    </div>
  )
}
