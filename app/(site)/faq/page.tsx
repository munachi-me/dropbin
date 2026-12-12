import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";

export const metadata = { title: "FAQ" };

const sections = [
  {
    title: "Uploading",
    items: [
      {
        question: "Do I need an account to upload?",
        answer: "No. DropBin is guest-first. You can upload files, create a collection, and receive both links without registering.",
      },
      {
        question: "Can I upload more than one file?",
        answer: "Yes. Select multiple files before uploading. Choose collection sharing to get one collection link with a download-all action.",
      },
      {
        question: "What happens if an upload fails?",
        answer: "The file stays in the queue with a retry action. A failed file is not added to the share link. If the whole batch is cancelled, the pending upload session is abandoned and cleaned up.",
      },
      {
        question: "Can I remove a file before uploading?",
        answer: "Yes. Remove any queued file before starting the upload. Once the upload completes, use the private management link to delete files.",
      },
    ],
  },
  {
    title: "Links and access",
    items: [
      {
        question: "What are the two links?",
        answer: "The public download link is for recipients. The private management link is for you. They are visually separated on the completion screen and serve different purposes.",
      },
      {
        question: "Can a recipient find the management link?",
        answer: "No. Public share pages do not contain the private token or any management controls. The management token is stored as a hash at rest.",
      },
      {
        question: "Can I change the password after uploading?",
        answer: "No. Password protection is fixed at upload time. The management page can delete files or add more files, but it cannot change the original settings.",
      },
      {
        question: "How long does the management link last?",
        answer: "The platform administrator configures a finite management-link lifetime. It is enforced server-side and is separate from the public link's expiration.",
      },
    ],
  },
  {
    title: "Downloads and expiration",
    items: [
      {
        question: "When does a link stop working?",
        answer: "A public link stops working at its expiration time, when its download limit is reached, when it is revoked, or when no active files remain.",
      },
      {
        question: "Are expired files deleted immediately?",
        answer: "Access is blocked immediately when the expiration timestamp passes. Object deletion runs through a cleanup process and can be retried if storage fails.",
      },
      {
        question: "Does a failed password count as a download?",
        answer: "No. Failed or unauthorized attempts do not increment the download counter.",
      },
      {
        question: "Can I download a whole collection?",
        answer: "Yes. A collection page offers a download-all action that streams a ZIP archive generated on the server.",
      },
    ],
  },
  {
    title: "Privacy and storage",
    items: [
      {
        question: "Where are files stored?",
        answer: "File objects are stored in the S3-compatible bucket configured for the deployment. The application database stores metadata and object keys, not file contents.",
      },
      {
        question: "Do you expose storage credentials?",
        answer: "No. Storage credentials stay on the server. Browsers receive short-lived signed upload targets only.",
      },
      {
        question: "What data is logged?",
        answer: "The platform records download events and administrative audit entries. Private management tokens are not written to ordinary logs or public API responses.",
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <>
      <PageHero
        eyebrow="FAQ"
        title="Answers before you send"
        description="The practical details about uploads, the two links, expiration, downloads, and storage."
      />
      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.55fr_1.45fr]">
          <nav aria-label="FAQ sections" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">On this page</p>
            <ul className="mt-3 space-y-1.5">
              {sections.map((section) => (
                <li key={section.title}>
                  <a href={`#${section.title.toLowerCase()}`} className="text-sm text-muted-foreground hover:text-foreground">
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-12">
            {sections.map((section) => (
              <section key={section.title} id={section.title.toLowerCase()}>
                <h2 className="text-xl font-semibold">{section.title}</h2>
                <div className="mt-4 space-y-3">
                  {section.items.map((item) => (
                    <details key={item.question} className="group card p-5">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                        {item.question}
                        <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
                      </summary>
                      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
                    </details>
                  ))}
                </div>
              </section>
            ))}
            <div className="card p-6">
              <h2 className="font-semibold">Still need an answer?</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">Send a message and an administrator will get back to you.</p>
              <Link href="/contact" className="btn btn-primary mt-4">
                Contact us
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
