import Link from "next/link";
import { ArrowRight, Check, KeyRound, Link2 } from "lucide-react";
import { PlanCard } from "@/components/site/plan-card";
import { SectionHeading } from "@/components/site/page-hero";
import { listPublicPlans } from "@/lib/services/plans";
import type { PlanRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const facts = [
  { label: "Account", value: "Not required" },
  { label: "Links per upload", value: "Two" },
  { label: "Storage", value: "Private objects" },
  { label: "Expiry", value: "Server-enforced" },
];

const flow = [
  {
    number: "01",
    title: "Choose the files",
    body: "Drop one file or a collection into the queue. Set an expiry, an optional download limit, and a password if the handoff needs one.",
  },
  {
    number: "02",
    title: "Upload and verify",
    body: "Files go directly to private object storage with per-file progress. The server verifies size and content type before the upload is completed.",
  },
  {
    number: "03",
    title: "Send one link",
    body: "Recipients open the public download page. You keep the private management link for deleting files or adding more to the same collection.",
  },
];

const controls = [
  {
    title: "Public link",
    description: "A clean download page with file details, availability, password entry, and collection download.",
    detail: "Cannot delete, edit, or append files.",
  },
  {
    title: "Private link",
    description: "A temporary management page for the uploader. Delete files, select several, or add more to the collection.",
    detail: "Cannot change expiry, limits, password, or sharing mode.",
  },
  {
    title: "Expiration",
    description: "Public access stops at the expiry timestamp, even before the cleanup job runs.",
    detail: "Cleanup removes objects and retries failed deletions.",
  },
  {
    title: "Administration",
    description: "A separate authenticated area for global file management, cleanup monitoring, plans, and audit history.",
    detail: "Admin deletion does not depend on a guest link.",
  },
];

const faqs = [
  {
    question: "Do I need an account?",
    answer: "No. Choose files, configure the upload, and send the public link. The private management link is the only credential you need to keep.",
  },
  {
    question: "What is the difference between the two links?",
    answer: "The public link is for recipients and opens a download page. The private link opens the management page and must not be shared. They are generated separately and never appear together on a public page.",
  },
  {
    question: "Can I change expiry or download limits later?",
    answer: "No. Those settings are fixed when the upload is completed. The management link can delete files or add files to an existing collection, but it cannot rewrite the original rules.",
  },
  {
    question: "What happens when I add files to a collection?",
    answer: "The new files inherit the collection's original expiry and download rules. The public collection link and management link stay the same.",
  },
];

export default async function HomePage() {
  let plans: PlanRecord[] = [];
  try {
    plans = (await listPublicPlans()).filter((plan) => plan.isActive);
  } catch {
    plans = [];
  }

  return (
    <>
      <section className="border-b">
        <div className="container-wide grid gap-12 py-12 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:py-20">
          <div>
            <p className="eyebrow">Guest-first file sharing</p>
            <h1 className="display mt-4 max-w-[11ch] text-balance text-[clamp(3.4rem,9vw,7.5rem)]">
              Send the file. Keep the keys.
            </h1>
            <p className="mt-6 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              DropBin gives every upload two links: a public download page for the recipient and a private management
              page for you. No account, no app, no handoff by email attachment.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/drop" className="btn btn-primary btn-lg">
                Upload files
                <ArrowRight className="size-4" />
              </Link>
              <Link href="/how-it-works" className="btn btn-secondary btn-lg">
                See the handoff
              </Link>
            </div>
            <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-4 border-t pt-5 sm:grid-cols-4">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt className="eyebrow">{fact.label}</dt>
                  <dd className="mt-1 text-sm font-medium">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative">
            <div className="border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-success" />
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Upload complete</span>
                </div>
                <span className="mono text-[10px] text-muted-foreground">3 files · 24.8 MB</span>
              </div>
              <div className="p-4 sm:p-5">
                <div className="border border-primary/30 bg-primary/5 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                      <Link2 className="size-3.5" />
                      Public download link
                    </span>
                    <span className="badge badge-primary">Recipients</span>
                  </div>
                  <p className="mono mt-3 truncate border bg-background px-2.5 py-2 text-[11px] text-muted-foreground">
                    /c/7hq2mK9vX4pL...
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <span className="btn btn-primary btn-sm">Copy</span>
                    <span className="btn btn-secondary btn-sm">Open</span>
                    <span className="ml-auto text-[10px] text-muted-foreground">Expires in 24h</span>
                  </div>
                </div>

                <div className="mt-3 border border-warning/35 bg-warning/5 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-warning">
                      <KeyRound className="size-3.5" />
                      Private management link
                    </span>
                    <span className="badge badge-warning">Only you</span>
                  </div>
                  <p className="mono mt-3 truncate border bg-background px-2.5 py-2 text-[11px] text-muted-foreground">
                    /manage/9dF3sN2aQ8...
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    Save this link. It deletes files and adds more, but never changes the original settings.
                  </p>
                </div>

                <div className="mt-4 divide-y border-y">
                  {[
                    ["brand-assets.zip", "12.4 MB", "ZIP"],
                    ["handoff-notes.pdf", "1.8 MB", "PDF"],
                    ["hero-final.png", "10.6 MB", "PNG"],
                  ].map(([name, size, kind]) => (
                    <div key={name} className="flex items-center gap-3 py-2.5">
                      <span className="mono w-8 text-[9px] text-muted-foreground">{kind}</span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">{name}</span>
                      <span className="mono text-[10px] text-muted-foreground">{size}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="mt-3 text-right text-[10px] uppercase tracking-[0.14em] text-muted-foreground mono">
              The two-link handoff
            </p>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="container-wide py-14 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16">
            <SectionHeading
              eyebrow="The handoff"
              title="One link leaves. One link stays."
              description="The separation is the product. Recipients get exactly what they need to download. You get a private control page."
            />
            <div className="grid gap-0 border-t sm:grid-cols-2 sm:border-l sm:border-t-0">
              <article className="border-b p-5 sm:border-b-0 sm:border-r">
                <span className="mono text-[10px] text-muted-foreground">01 / PUBLIC</span>
                <h3 className="mt-3 text-lg font-semibold tracking-tight">For the recipient</h3>
                <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                  {[
                    "File or collection details",
                    "Password entry when required",
                    "Expiry and remaining availability",
                    "Individual or collection download",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                      {item}
                    </li>
                  ))}
                </ul>
              </article>
              <article className="p-5">
                <span className="mono text-[10px] text-muted-foreground">02 / PRIVATE</span>
                <h3 className="mt-3 text-lg font-semibold tracking-tight">For the uploader</h3>
                <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                  {[
                    "View every file in the upload",
                    "Delete one or several files",
                    "Add files to the same collection",
                    "Original links and limits stay fixed",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                      {item}
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="container-wide py-14 sm:py-20">
          <SectionHeading eyebrow="The upload" title="Three deliberate steps." description="No account screen. No mystery about where the bytes went." />
          <div className="mt-10 grid gap-0 border-t md:grid-cols-3">
            {flow.map((step, index) => (
              <div key={step.number} className={index > 0 ? "border-t p-6 md:border-l md:border-t-0" : "p-6"}>
                <span className="display text-4xl text-primary">{step.number}</span>
                <h3 className="mt-5 text-base font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="container-wide py-14 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.65fr_1.35fr] lg:gap-16">
            <SectionHeading
              eyebrow="Controls"
              title="Useful rules, not decoration."
              description="The server checks every download. Expiry, limits, passwords, and management permissions are not client-side suggestions."
            />
            <div className="divide-y border-y">
              {controls.map((control) => (
                <div key={control.title} className="grid gap-2 py-5 sm:grid-cols-[0.45fr_1fr] sm:gap-6">
                  <h3 className="text-sm font-semibold">{control.title}</h3>
                  <div>
                    <p className="text-sm leading-relaxed text-muted-foreground">{control.description}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{control.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {plans.length > 0 ? (
        <section className="border-b">
          <div className="container-wide py-14 sm:py-20">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <SectionHeading
                eyebrow="Pricing"
                title="The free plan is the product."
                description="Paid plans are shown when the operator publishes them. Checkout is not enabled; no payment is collected here."
              />
              <Link href="/pricing" className="btn btn-secondary shrink-0">
                Compare plans
                <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {plans.slice(0, 3).map((plan) => (
                <PlanCard key={plan.id} plan={plan} featured={plan.isDefault} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="border-b">
        <div className="container-wide py-14 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.65fr_1.35fr] lg:gap-16">
            <SectionHeading eyebrow="Questions" title="Before you send." />
            <div className="divide-y border-y">
              {faqs.map((faq) => (
                <details key={faq.question} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
                    {faq.question}
                    <span className="font-mono text-muted-foreground transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="container-wide py-14 sm:py-20">
          <div className="flex flex-col gap-6 border-t pt-8 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">Ready when you are</p>
              <h2 className="display mt-3 text-balance text-4xl sm:text-5xl">Put the file down. Send the link.</h2>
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
