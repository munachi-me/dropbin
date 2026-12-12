import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <Logo className="justify-center" />
        <p className="mt-8 text-sm font-medium text-primary">404</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">This link does not exist</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          The page may have moved, or the share link was removed by its owner.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/" className="btn btn-secondary">
            Go home
          </Link>
          <Link href="/drop" className="btn btn-primary">
            Upload files
          </Link>
        </div>
      </div>
    </main>
  );
}
