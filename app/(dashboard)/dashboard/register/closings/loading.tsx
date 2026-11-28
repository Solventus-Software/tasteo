export default function RegisterClosingsLoading() {
  return (
    <div className="space-y-6">
      {/* Title skeleton */}
      <div className="h-8 w-48 bg-muted rounded animate-pulse" />

      {/* Active shift / open form skeleton */}
      <div className="rounded-lg border p-6 space-y-4 max-w-md mx-auto">
        <div className="h-12 w-12 bg-muted rounded-full mx-auto animate-pulse" />
        <div className="h-6 w-32 bg-muted rounded mx-auto animate-pulse" />
        <div className="h-4 w-48 bg-muted rounded mx-auto animate-pulse" />
        <div className="h-10 bg-muted rounded animate-pulse" />
        <div className="h-10 bg-muted rounded animate-pulse" />
      </div>

      {/* History skeleton */}
      <div className="rounded-lg border p-4 space-y-3">
        <div className="h-5 w-40 bg-muted rounded animate-pulse" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-16 bg-muted rounded animate-pulse" />
        ))}
      </div>
    </div>
  )
}
