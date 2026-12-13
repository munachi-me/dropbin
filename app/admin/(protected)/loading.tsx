export default function AdminLoading() {
  return (
    <div className="space-y-7" aria-busy="true" aria-live="polite">
      <div className="border-b pb-5">
        <div className="skeleton h-2.5 w-20" />
        <div className="mt-3 skeleton h-8 w-56" />
        <div className="mt-3 skeleton h-3 w-full max-w-xl" />
      </div>
      <div className="grid gap-x-8 gap-y-6 border-y py-5 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="border-l-2 border-border py-1.5 pl-3">
            <div className="skeleton h-2.5 w-20" />
            <div className="mt-3 skeleton h-7 w-16" />
            <div className="mt-2 skeleton h-2.5 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-8 xl:grid-cols-[1.5fr_0.9fr]">
        <div>
          <div className="flex items-end justify-between border-b pb-2">
            <div>
              <div className="skeleton h-2.5 w-12" />
              <div className="mt-2 skeleton h-4 w-40" />
            </div>
            <div className="skeleton h-2.5 w-14" />
          </div>
          <div className="mt-4 skeleton h-56 w-full" />
        </div>
        <div>
          <div className="border-b pb-2">
            <div className="skeleton h-2.5 w-14" />
            <div className="mt-2 skeleton h-4 w-36" />
          </div>
          <div className="mt-4 space-y-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex justify-between gap-4 border-b pb-3">
                <div className="skeleton h-3 w-24" />
                <div className="skeleton h-3 w-16" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
