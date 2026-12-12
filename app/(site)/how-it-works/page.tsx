import Link from "next/link";
import { ArrowRight, Check, KeyRound, Link2, MousePointerClick, ShieldCheck, UploadCloud } from "lucide-react";
import { PageHero, SectionHeading } from "@/components/site/page-hero";

export const metadata = { title: "How it works" };

const steps = [
  {
    icon: MousePointerClick,
    title: "Pick your files and rules",
    text: "Drop files into the uploader. Choose individual or collection sharing, expiration, download limit, and an optional password. The plan controls the available range.",
    detail: "The browser only requests signed upload targets. Permanent storage credentials never reach the browser.",
  },
  {
    icon: UploadCloud,
    title: "Upload with visible progress",
    text: "Each file uploads directly to object storage. The queue shows per-file progress and an overall total. You can cancel the batch or retry failed files.",
    detail: "On completion, the server verifies each stored object before it becomes part of a share link.",
  },
  {
    icon: Link2,
    title: "Share the public link",
    text: "The public link opens a download page for the file or collection. Recipients can see details, enter a password when required, and download.",
    detail: "The public page has no delete, add, or settings controls. It cannot change the upload.",
  },
  {
    icon: KeyRound,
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
        title="From a folder of files to two clear links"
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

      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionHeading eyebrow="The workflow" title="Four steps, one upload session" align="left" />
            <ol className="mt-8 space-y-6">
              {steps.map((step, index) => (
                <li key={step.title} className="relative flex gap-4">
                  <div className="flex flex-col items-center">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full border bg-card text-primary">
                      <step.icon className="size-4.5" />
                    </span>
                    {index < steps.length - 1 ? <span className="mt-2 h-full w-px bg-border" aria-hidden="true" /> : null}
                  </div>
                  <div className="pb-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Step {index + 1}</p>
                    <h3 className="mt-1 font-semibold">{step.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" />
                      {step.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-4">
            <div className="card overflow-hidden">
              <div className="border-b bg-muted/40 px-5 py-3 text-sm font-medium">What the recipient sees</div>
              <div className="p-5">
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Link2 className="size-3.5" />
                    Public link
                  </div>
                  <p className="mono mt-2 text-xs text-muted-foreground">/c/7Hq2mK9vX4pL…</p>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {[
                    "Collection title, file count, and total size",
                    "File listing with individual download buttons",
                    "Download all as a ZIP archive",
                    "Password field when protected",
                    "Expiration and remaining download information",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="card overflow-hidden border-warning/30">
              <div className="border-b bg-warning/5 px-5 py-3 text-sm font-medium">What only you see</div>
              <div className="p-5">
                <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-warning">
                    <KeyRound className="size-3.5" />
                    Private management link
                  </div>
                  <p className="mono mt-2 text-xs text-muted-foreground">/manage/9dF3sN2aQ8…</p>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {[
                    "Delete one file or multiple selected files",
                    "Add more files to the same collection",
                    "Keep the original public link unchanged",
                    "Cannot edit expiry, limits, or password",
                    "Expires on a separate management schedule",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="border-t bg-muted/30 py-16">
        <div className="container-page">
          <SectionHeading
            eyebrow="After the upload"
            title="Two expiration clocks, not one"
            description="The public link and the private management link expire independently. A share that has ended does not automatically erase your ability to clean up."
          />
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <div className="card p-6">
              <h3 className="font-medium">Public download link</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Stops working at the selected expiration time or when the download limit is reached. Expiration is checked
                on every request, not only by the cleanup job.
              </p>
            </div>
            <div className="card p-6">
              <h3 className="font-medium">Private management link</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Uses its own finite lifetime configured by the platform. It remains usable after the public link expires,
                unless the upload was deleted or the management capability itself expired.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
