import Link from "next/link";
import {
  ArrowRight,
  Check,
  Files,
  FolderOpen,
  KeyRound,
  Link2,
  Lock,
  MousePointerClick,
  QrCode,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { SectionHeading } from "@/components/site/page-hero";
import { PlanCard } from "@/components/site/plan-card";
import { listPublicPlans } from "@/lib/services/plans";
import type { PlanRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const features = [
  {
    icon: UploadCloud,
    title: "Upload without an account",
    description: "Drag files in, choose how long they should live, and upload. No sign-up screen stands between you and the send button.",
  },
  {
    icon: Link2,
    title: "A public link for recipients",
    description: "Share one clean download page. Recipients see the files, sizes, availability, and a download button — nothing else.",
  },
  {
    icon: KeyRound,
    title: "A private link for you",
    description: "Every upload returns a separate management link. Use it to delete files or add more without creating an account.",
  },
  {
    icon: FolderOpen,
    title: "Files or collections",
    description: "Share a single file or group several files into one collection with a download-all archive.",
  },
  {
    icon: Lock,
    title: "Password and limits",
    description: "Protect a link with a password, set an expiration, and cap downloads. The server enforces every rule.",
  },
  {
    icon: Trash2,
    title: "Expiration you can trust",
    description: "Expired links stop working immediately. A cleanup process removes the stored objects and reports failures for retry.",
  },
];

const steps = [
  {
    icon: MousePointerClick,
    title: "Choose files and settings",
    description: "Select one file or a collection, then set expiration, download limit, password, and sharing mode.",
  },
  {
    icon: UploadCloud,
    title: "Upload directly to storage",
    description: "Files go straight to S3-compatible object storage with progress for every file and the upload as a whole.",
  },
  {
    icon: Link2,
    title: "Share one link, keep the other",
    description: "Send the public link to recipients. Save the private management link to delete files or add more later.",
  },
];

const faqs = [
  {
    question: "Do recipients need an account?",
    answer: "No. A public download link opens a page where the recipient can view the file or collection and download it. They never see your private management link.",
  },
  {
    question: "Can I change the expiration after uploading?",
    answer: "No. Expiration, download limits, password protection, and sharing mode are fixed when the upload completes. The management link can delete files or add more files, but it cannot rewrite the original rules.",
  },
  {
    question: "What happens when I add files to a collection?",
    answer: "New files inherit the collection's existing expiration and download rules. The public collection link stays the same, and no new management link is created.",
  },
  {
    question: "Where are files stored?",
    answer: "File objects are stored in the S3-compatible bucket configured for the deployment. PostgreSQL stores only metadata, object keys, and link records.",
  },
];

export default async function HomePage() {
  let plans: PlanRecord[] = [];
  try {
    plans = await listPublicPlans();
  } catch {
    plans = [];
  }
  const previewPlans = plans.slice(0, 3);

  return (
    <>
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden="true" />
        <div className="container-page relative grid items-center gap-14 py-16 sm:py-24 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="animate-slide-up">
            <span className="badge badge-primary">
              <Sparkle />
              No account. No app. Just a link.
            </span>
            <h1 className="mt-5 text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
              Send files.
              <br />
              <span className="gradient-text">Keep control.</span>
            </h1>
            <p className="mt-5 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
              DropBin gives every upload two links: a public download link for recipients and a private management link
              for you. Delete files or add more without registering.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/drop" className="btn btn-primary btn-lg">
                Upload files
                <ArrowRight className="size-4" />
              </Link>
              <Link href="/how-it-works" className="btn btn-secondary btn-lg">
                See how it works
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
              {["No registration", "Password protection", "Server-enforced expiry", "Collection downloads"].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative animate-fade-in">
            <div className="absolute -inset-6 rounded-[2rem] bg-primary/5 blur-2xl" aria-hidden="true" />
            <div className="card relative overflow-hidden">
              <div className="flex items-center justify-between border-b bg-muted/40 px-5 py-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span className="grid size-6 place-items-center rounded-full bg-success/15 text-success">
                    <Check className="size-3.5" />
                  </span>
                  Upload complete
                </div>
                <span className="badge badge-muted">3 files · 24.8 MB</span>
              </div>
              <div className="space-y-4 p-5">
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Link2 className="size-3.5" />
                    Public download link
                  </div>
                  <p className="mono mt-2 truncate rounded-md bg-background/70 px-2.5 py-2 text-xs text-muted-foreground">
                    /c/7Hq2mK9vX4pL…
                  </p>
                  <div className="mt-3 flex gap-2">
                    <span className="btn btn-primary btn-sm">Copy link</span>
                    <span className="btn btn-secondary btn-sm">
                      <QrCode className="size-3.5" />
                      QR code
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-warning">
                    <KeyRound className="size-3.5" />
                    Private management link
                  </div>
                  <p className="mono mt-2 truncate rounded-md bg-background/70 px-2.5 py-2 text-xs text-muted-foreground">
                    /manage/9dF3sN2aQ8…
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    Save this link. It lets you delete files or add more, but never changes the original settings.
                  </p>
                </div>
                <div className="grid gap-2">
                  {["brand-assets.zip", "handoff-notes.pdf", "hero-final.png"].map((name, index) => (
                    <div key={name} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
                      <span className="grid size-7 place-items-center rounded-md bg-muted text-muted-foreground">
                        <Files className="size-3.5" />
                      </span>
                      <span className="flex-1 truncate">{name}</span>
                      <span className="text-xs text-muted-foreground">{[12.4, 1.8, 10.6][index]} MB</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="container-page py-16 sm:py-20">
        <SectionHeading
          eyebrow="Two links, clearly separated"
          title="One link to share. One link to manage."
          description="Recipients get a download page. You get a private control page. The two never blur together."
        />
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          <div className="card p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <Link2 className="size-5" />
              </span>
              <div>
                <h3 className="font-semibold">Public download link</h3>
                <p className="text-xs text-muted-foreground">For recipients</p>
              </div>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
              {[
                "View the file or collection details",
                "Download a single file or the full collection",
                "Enter the password when the upload is protected",
                "See expiration and remaining availability",
                "Cannot delete, modify, or append files",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="card border-warning/30 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-warning/10 text-warning">
                <KeyRound className="size-5" />
              </span>
              <div>
                <h3 className="font-semibold">Private management link</h3>
                <p className="text-xs text-muted-foreground">Only for the uploader</p>
              </div>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
              {[
                "View every file in the upload",
                "Delete one file or several selected files",
                "Add more files to the same collection",
                "Keep the original public link and settings",
                "Cannot change expiry, limits, or password",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-y bg-muted/30 py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Built for the whole send"
            title="Everything a clean transfer needs"
            description="Upload, share, protect, and clean up — without an account getting in the way."
          />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <div key={feature.title} className="card p-6">
                <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                  <feature.icon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-16 sm:py-20">
        <SectionHeading eyebrow="How it works" title="Three steps from file to link" />
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((step, index) => (
            <div key={step.title} className="card relative p-6">
              <span className="text-xs font-semibold text-primary">Step {index + 1}</span>
              <span className="mt-4 grid size-10 place-items-center rounded-xl bg-muted text-foreground">
                <step.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 text-center">
          <Link href="/drop" className="btn btn-primary">
            Upload your first file
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {previewPlans.length > 0 ? (
        <section className="border-t bg-muted/30 py-16 sm:py-20">
          <div className="container-page">
            <SectionHeading
              eyebrow="Plans"
              title="Start free. Move up when you need more room."
              description="Plans are configured by the platform administrator. Limits and features below come from the live plan records."
            />
            <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {previewPlans.map((plan) => (
                <PlanCard key={plan.id} plan={plan} featured={plan.isDefault} />
              ))}
            </div>
            <div className="mt-8 text-center">
              <Link href="/pricing" className="btn btn-secondary">
                Compare all plans
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHeading eyebrow="FAQ" title="Questions people ask before sending" align="left" />
          <div className="space-y-3">
            {faqs.map((faq) => (
              <details key={faq.question} className="group card p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {faq.question}
                  <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page pb-20">
        <div className="relative overflow-hidden rounded-2xl border bg-card p-8 sm:p-12">
          <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" aria-hidden="true" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">Ready to send something?</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Upload a file, get two links, and keep the private one for later. No registration screen.
              </p>
            </div>
            <Link href="/drop" className="btn btn-primary btn-lg shrink-0">
              Upload files
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function Sparkle() {
  return (
    <span className="relative flex size-2">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/60" />
      <span className="relative inline-flex size-2 rounded-full bg-primary" />
    </span>
  );
}
