import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="h-7 w-32 rounded bg-gray-200 animate-pulse" />
          <div className="mt-2 h-4 w-64 rounded bg-gray-200 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded bg-gray-200 animate-pulse" />
          <div className="h-9 w-32 rounded bg-gray-200 animate-pulse" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>
                <div className="h-5 w-24 rounded bg-gray-200 animate-pulse" />
              </CardTitle>
              <CardDescription>
                <div className="mt-2 h-3 w-32 rounded bg-gray-200 animate-pulse" />
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-8 rounded bg-gray-200 animate-pulse" />
                ))}
              </div>
              <div className="mt-4 space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="rounded border p-4">
                    <div className="h-4 w-20 rounded bg-gray-200 animate-pulse" />
                    <div className="mt-2 h-3 w-40 rounded bg-gray-200 animate-pulse" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>
                    <div className="h-5 w-32 rounded bg-gray-200 animate-pulse" />
                  </CardTitle>
                  <CardDescription>
                    <div className="mt-2 h-3 w-24 rounded bg-gray-200 animate-pulse" />
                  </CardDescription>
                </div>
                <div className="h-8 w-32 rounded bg-gray-200 animate-pulse" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-4 w-56 rounded bg-gray-200 animate-pulse" />
                    <div className="grid grid-cols-2 gap-2">
                      <div className="h-8 rounded bg-gray-200 animate-pulse" />
                      <div className="h-8 rounded bg-gray-200 animate-pulse" />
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


