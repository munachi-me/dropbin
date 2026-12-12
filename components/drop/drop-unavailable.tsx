import Link from "next/link";
import { AlertCircle, ArrowRight, Database, HardDrive, KeyRound, RefreshCw, Settings2 } from "lucide-react";

type Kind = "no_plan" | "database_unavailable" | "storage_unavailable" | "configuration_error";

const copy: Record<
  Kind,
  { title: string; description: string; icon: typeof AlertCircle; hint: string }
> = {
  no_plan: {
    title: "Guest uploads are turned off",
    description:
      "This DropBin deployment does not currently have an eligible free guest plan. An administrator needs to enable one before uploads can be accepted.",
    icon: KeyRound,
    hint: "If you operate this site, open Admin → Plans to review the guest-plan status.",
  },
  database_unavailable: {
    title: "The upload service is reconnecting",
    description:
      "DropBin cannot reach its application database right now. No files were changed. Try again in a moment.",
    icon: Database,
    hint: "The database connection or schema needs attention on the server.",
  },
  storage_unavailable: {
    title: "File storage is unavailable",
    description:
      "The application is running, but the configured object-storage bucket cannot be reached. Uploads are paused until storage is available.",
    icon: HardDrive,
    hint: "Check the storage endpoint, credentials, bucket name, and CORS configuration.",
  },
  configuration_error: {
    title: "Uploads are not configured",
    description:
      "This deployment is missing one or more required server settings. Uploads cannot start until the configuration is complete.",
    icon: Settings2,
    hint: "Set the required environment variables and restart the application.",
  },
};

export function DropUnavailable({ kind }: { kind: Kind }) {
  const item = copy[kind];
  const Icon = item.icon;
  return (
    <div className="mx-auto max-w-2xl py-10 sm:py-16">
      <div className="panel p-6 sm:p-8">
        <span className="grid size-11 place-items-center rounded-md border border-warning/30 bg-warning/10 text-warning">
          <Icon className="size-5" />
        </span>
        <p className="eyebrow mt-5">Uploads unavailable</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{item.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
        <div className="mt-5 border-l-2 border-warning/40 pl-3 text-xs leading-relaxed text-muted-foreground">
          {item.hint}
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/drop" className="btn btn-primary">
            <RefreshCw className="size-4" />
            Try again
          </Link>
          <Link href="/contact" className="btn btn-secondary">
            Contact the operator
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
