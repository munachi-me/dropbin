import { LogoMark } from "@/components/logo";

export default function Loading() {
  return (
    <div className="container-page py-16">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <LogoMark className="size-4" />
        <span>Loading DropBin</span>
      </div>
      <div className="mt-6 skeleton h-8 w-48" />
      <div className="mt-4 skeleton h-4 w-80" />
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="card p-6">
            <div className="skeleton h-5 w-32" />
            <div className="mt-3 skeleton h-3 w-full" />
            <div className="mt-2 skeleton h-3 w-4/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
