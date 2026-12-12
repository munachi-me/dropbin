import { LogoMark } from "@/components/logo";

export default function WorkspaceLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <LogoMark className="size-4" />
        <span>Preparing workspace</span>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <div className="skeleton h-8 w-56" />
          <div className="skeleton h-4 w-80" />
          <div className="skeleton mt-6 h-28 w-full" />
          <div className="skeleton h-14 w-full" />
        </div>
        <div className="space-y-3 border bg-card/50 p-4">
          <div className="skeleton h-5 w-32" />
          <div className="skeleton h-10 w-full" />
          <div className="skeleton h-10 w-full" />
          <div className="skeleton h-10 w-full" />
        </div>
      </div>
    </div>
  );
}
