import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";

const groups = [
  {
    number: "01",
    title: "Upload without friction",
    description: "A guest-first flow that does not ask for an email address before it accepts a file.",
    items: [
      { title: "Drag, drop, or browse", text: "Select one file or many. The queue shows per-file and overall progress, with cancel and retry." },
      { title: "Individual or collection", text: "Share one file on its own page, or group files into a collection with a download-all archive." },
      { title: "Expiration built in", text: "Choose an allowed lifetime before uploading. The server enforces it on every download request." },
    ],
  },
  {
    number: "02",
    title: "Share with the right amount of access",
    description: "Public links are for recipients. Private links are for the person who uploaded.",
    items: [
      { title: "A clean public page", text: "Recipients see file names, sizes, availability, and download actions. No management controls." },
      { title: "Password protection", text: "Protect a link at upload time. Password attempts are rate limited and failures never count as downloads." },
      { title: "QR code", text: "Open the QR code on the completion screen to hand a link to a phone without typing a token." },
    ],
  },
  {
    number: "03",
    title: "Stay in control after sending",
    description: "The private management link handles the changes that make sense after an upload is complete.",
    items: [
      { title: "Delete files", text: "Remove one file or several selected files. The public collection stops listing deleted files immediately." },
      { title: "Add more files", text: "Add files to the existing collection. The original public link and settings stay unchanged." },
      { title: "Immutable original settings", text: "Expiration, download limits, password, and sharing mode cannot be edited from the management page." },
    ],
  },
  {
    number: "04",
    title: "Operate it with confidence",
    description: "Platform administration is separate from guest management and protected by server-side roles.",
    items: [
      { title: "Global admin access", text: "Authorized administrators can inspect and delete any upload, even if the guest lost the management link." },
      { title: "Roles and permissions", text: "Super Admin, Administrator, File Manager, Support, and Analyst roles with explicit permissions." },
      { title: "Cleanup and recovery", text: "Expired objects are deleted by an idempotent cleanup process. Failed storage deletions stay visible and retryable." },
    ],
  },
];

export const metadata = { title: "Features" };

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        eyebrow="Features"
        title="The useful parts of file sharing, without the account overhead."
        description="DropBin is built around a simple promise: a guest can upload, share, and manage files without registering, while the platform keeps authorization on the server."
      >
        <Link href="/drop" className="btn btn-primary">
          Upload files
          <ArrowRight className="size-4" />
        </Link>
        <Link href="/how-it-works" className="btn btn-secondary">
          How it works
        </Link>
      </PageHero>

      <div className="container-wide">
        <div className="grid border-b sm:grid-cols-3">
          {[
            ["Guest access", "No registration or mandatory login."],
            ["Two links", "Public download and private management."],
            ["Server authority", "Rules enforced on every request."],
          ].map(([label, value], index) => (
            <div key={label} className={index > 0 ? "border-t px-5 py-4 sm:border-l sm:border-t-0" : "px-5 py-4"}>
              <p className="eyebrow">{label}</p>
              <p className="mt-1 text-sm text-muted-foreground">{value}</p>
            </div>
          ))}
        </div>

        {groups.map((group) => (
          <section key={group.number} className="grid gap-8 border-b py-10 sm:py-14 lg:grid-cols-[0.4fr_1fr] lg:gap-16">
            <div>
              <span className="display text-3xl text-primary">{group.number}</span>
              <h2 className="mt-4 text-xl font-semibold tracking-tight">{group.title}</h2>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{group.description}</p>
            </div>
            <div className="divide-y border-y">
              {group.items.map((item) => (
                <div key={item.title} className="grid gap-1 py-4 sm:grid-cols-[0.4fr_1fr] sm:gap-6">
                  <h3 className="text-sm font-medium">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="container-wide py-14 sm:py-20">
        <div className="flex flex-col gap-5 border-t pt-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Try the workflow</p>
            <h2 className="display mt-3 text-4xl sm:text-5xl">Two links, one upload.</h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
              The completion screen shows both links separately and tells you which one to save.
            </p>
          </div>
          <Link href="/drop" className="btn btn-primary btn-lg shrink-0">
            Upload files
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
