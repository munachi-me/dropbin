import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  CloudUpload,
  Download,
  FolderOpen,
  KeyRound,
  Link2,
  Lock,
  QrCode,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { PageHero, SectionHeading } from "@/components/site/page-hero";

const groups = [
  {
    title: "Upload without friction",
    description: "A guest-first flow that does not ask for an email address before it accepts a file.",
    items: [
      { icon: CloudUpload, title: "Drag, drop, or browse", text: "Select one file or many. The queue shows per-file and overall progress, with cancel and retry." },
      { icon: FolderOpen, title: "Individual or collection", text: "Share one file on its own page, or group files into a collection with a download-all archive." },
      { icon: Clock3, title: "Expiration built in", text: "Choose an allowed lifetime before uploading. The server enforces it on every download request." },
    ],
  },
  {
    title: "Share with the right amount of access",
    description: "Public links are for recipients. Private links are for the person who uploaded.",
    items: [
      { icon: Link2, title: "A clean public page", text: "Recipients see file names, sizes, availability, and download actions. No management controls." },
      { icon: Lock, title: "Password protection", text: "Protect a link at upload time. Password attempts are rate limited and failures never count as downloads." },
      { icon: QrCode, title: "QR code", text: "Open the QR code on the completion screen to hand a link to a phone without typing a token." },
    ],
  },
  {
    title: "Stay in control after sending",
    description: "The private management link handles the changes that make sense after an upload is complete.",
    items: [
      { icon: KeyRound, title: "Delete files", text: "Remove one file or several selected files. The public collection stops listing deleted files immediately." },
      { icon: FolderOpen, title: "Add more files", text: "Add files to the existing collection. The original public link and settings stay unchanged." },
      { icon: Trash2, title: "Immutable original settings", text: "Expiration, download limits, password, and sharing mode cannot be edited from the management page." },
    ],
  },
  {
    title: "Operate it with confidence",
    description: "Platform administration is separate from guest management and protected by server-side roles.",
    items: [
      { icon: ShieldCheck, title: "Global admin access", text: "Authorized administrators can inspect and delete any upload, even if the guest lost the management link." },
      { icon: Users, title: "Roles and permissions", text: "Super Admin, Administrator, File Manager, Support, and Analyst roles with explicit permissions." },
      { icon: Download, title: "Cleanup and recovery", text: "Expired objects are deleted by an idempotent cleanup process. Failed storage deletions stay visible and retryable." },
    ],
  },
];

export const metadata = { title: "Features" };

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        eyebrow="Features"
        title="The useful parts of file sharing, without the account overhead"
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

      <div className="container-page space-y-16 py-16 sm:py-20">
        {groups.map((group, groupIndex) => (
          <section key={group.title} className={groupIndex % 2 === 1 ? "rounded-2xl border bg-muted/30 p-6 sm:p-10" : ""}>
            <SectionHeading eyebrow={`0${groupIndex + 1}`} title={group.title} description={group.description} align="left" />
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {group.items.map((item) => (
                <div key={item.title} className="card p-5">
                  <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                    <item.icon className="size-4.5" />
                  </span>
                  <h3 className="mt-4 font-medium">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="border-t bg-muted/30 py-16">
        <div className="container-page text-center">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ready to try the two-link workflow?</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Upload a file and you will see both links on the completion screen, with a clear warning to save the private one.
          </p>
          <Link href="/drop" className="btn btn-primary mt-6">
            Upload files
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
