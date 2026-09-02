/** Route-level loading state for the authenticated section. */
export default function Loading() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className="h-24 animate-pulse rounded-lg bg-gov-900" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-lg bg-gov-900" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-lg bg-gov-900" />
    </div>
  );
}
