import Link from "next/link";
import { ArrowRight, Check, KeyRound, Link2 } from "lucide-react";
import { PageHero, SectionHeading } from "@/components/site/page-hero";

export const metadata = { title: "How it works" };

const steps = [
  {
    number: "01",
    title: "Pick your files and rules",
    text: "Drop files into the uploader. Choose individual or collection sharing, expiration, download limit, and an optional password. The plan controls the available range.",
    detail: "The browser only requests signed upload targets. Permanent storage credentials never reach the browser.",
  },
  {
    number: "02",
    title: "Upload with visible progress",
    text: "Each file uploads directly to object storage. The queue shows per-file progress and an overall total. You can cancel the batch or retry failed files.",
    detail: "On completion, the server verifies each stored object before it becomes part of a share link.",
  },
  {
    number: "03",
    title: "Share the public link",
    text: "The public link opens a download page for the file or collection. Recipients can see details, enter a password when required, and download.",
    detail: "The public page has no delete, add, or settings controls. It cannot change the upload.",
  },
  {
    number: "04",
    title: "Keep the private link",
    text: "Save the management link somewhere safe. It opens a private page where you can delete files or add more files to a collection.",
    detail: "Original settings stay fixed. Adding files inherits the existing expiration and download rules.",
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHero
        eyebrow="How it works"
        title="From a folder of files to two clear links."
        description="The workflow is intentionally short. The rules are set once, then enforced by the server on every request."
      >
        <Link href="/drop" className="btn btn-primary">
          Start an upload
          <ArrowRight className="size-4" />
        </Link>
        <Link href="/pricing" className="btn btn-secondary">
          View plans
        </Link>
      </PageHero>

      <div className="container-wide">
        <section className="grid border-b lg:grid-cols-[0.38fr_1fr]">
          <div className="border-b p-5 sm:p-7 lg:border-b-0 lg:border-r">
            <p className="eyebrow">The workflow</p>
            <h2 className="display mt-3 text-4xl">Four steps. No account detour.</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              The upload session owns the files, the rules, and both links. Nothing is duplicated when a collection is
              created.
            </p>
          </div>
          <ol className="divide-y">
            {steps.map((step) => (
              <li key={step.number} className="grid gap-4 p-5 sm:grid-cols-[auto_1fr] sm:gap-7 sm:p-7">
                <span className="display text-4xl text-primary">{step.number}</span>
                <div>
                  <h3 className="text-base font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                  <p className="mt-3 border-l-2 border-border pl-3 text-xs leading-relaxed text-muted-foreground">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid gap-10 border-b py-12 sm:py-16 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="eyebrow">What the recipient sees</p>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">A download page. Nothing more.</h2>
            <div className="mt-5 border border-primary/30 bg-primary/5 p-4">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                <Link2 className="size-3.5" />
                Public link
              </span>
              <p className="mono mt-3 border bg-background px-2.5 py-2 text-xs text-muted-foreground">/c/7hq2mK9vX4pL...</p>
            </div>
            <ul className="mt-5 divide-y border-y text-sm">
              {[
                "Collection title, file count, and total size",
                "File listing with individual download actions",
                "Download all as a ZIP archive",
                "Password field when protected",
                "Expiration and remaining download information",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 py-2.5 text-muted-foreground">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="eyebrow">What only you see</p>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">A management page. No sharing controls.</h2>
            <div className="mt-5 border border-warning/35 bg-warning/5 p-4">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-warning">
                <KeyRound className="size-3.5" />
                Private management link
              </span>
              <p className="mono mt-3 border bg-background px-2.5 py-2 text-xs text-muted-foreground">/manage/9dF3sN2aQ8...</p>
            </div>
            <ul className="mt-5 divide-y border-y text-sm">
              {[
                "Delete one file or multiple selected files",
                "Add more files to the same collection",
                "Keep the original public link unchanged",
                "Cannot edit expiry, limits, or password",
                "Expires on a separate management schedule",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 py-2.5 text-muted-foreground">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="grid gap-8 py-12 sm:py-16 lg:grid-cols-[0.55fr_1fr] lg:gap-16">
          <SectionHeading
            eyebrow="After the upload"
            title="One upload, two links, one lifecycle."
            description="The public download link and the private management link are different capabilities, but both stop at the original upload expiration. The management link can also expire earlier through its own finite lifetime or be revoked."
          />
          <div className="divide-y border-y">
            <div className="grid gap-2 py-5 sm:grid-cols-[0.45fr_1fr] sm:gap-6">
              <h3 className="text-sm font-semibold">Public download link</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Stops working at the selected expiration time, when the download limit is reached, or when you revoke it.
                Expiration is checked on every request, not only by the cleanup job.
              </p>
            </div>
            <div className="grid gap-2 py-5 sm:grid-cols-[0.45fr_1fr] sm:gap-6">
              <h3 className="text-sm font-semibold">Private management link</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Uses a finite lifetime configured by the platform and is capped by the original upload expiration. It can
                be used to delete files or add more files, but it cannot change the original expiration, limits or password.
              </p>
            </div>
            <div className="grid gap-2 py-5 sm:grid-cols-[0.45fr_1fr] sm:gap-6">
              <h3 className="text-sm font-semibold">Object cleanup</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Expired files are blocked immediately. A separate idempotent cleanup process removes storage objects and
                records failures for an administrator to retry.
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
