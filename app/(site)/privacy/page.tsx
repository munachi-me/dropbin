import { PageHero } from "@/components/site/page-hero";

export const metadata = { title: "Privacy" };

const sections = [
  {
    title: "What this page covers",
    body: [
      "DropBin is a guest-first file-sharing application. This page describes the data the application stores when you upload a file, open a share link, contact the operator, or sign in to the administrator area.",
      "It describes the software as deployed. The operator of a particular deployment may add policies or retention rules of their own.",
    ],
  },
  {
    title: "Guest uploads",
    body: [
      "When you upload, the application stores file metadata in PostgreSQL: original and sanitized file names, MIME type, size, object key, checksum when available, timestamps, expiration, status, and download counts. File contents are stored as objects in the configured S3-compatible bucket.",
      "The application stores a hash of the private management token, not the token itself. It also stores a hash of the request IP address and the user agent associated with the upload session for abuse prevention and rate limiting.",
    ],
  },
  {
    title: "Share links and downloads",
    body: [
      "Public share links are random tokens. Opening one shows the file or collection metadata needed to download it. When a download succeeds, the application records a download event containing the link, file, session, byte count, a hash of the IP address, the user agent, and the time.",
      "Password-protected uploads store a password hash. The plaintext password is not stored and is not returned by any public API. Failed password attempts do not create a successful download record.",
    ],
  },
  {
    title: "Administrator accounts",
    body: [
      "Administrators have usernames, securely hashed passwords, roles, permissions, status, and audit history. Admin sessions use HTTP-only cookies with a server-side session record and an expiration time. The bootstrap administrator is created from environment variables and the password is hashed before it is persisted.",
      "Administrative actions such as deletions, link revocations, plan changes, and settings changes are recorded in an audit log with the acting administrator, target, metadata, and a hash of the IP address.",
    ],
  },
  {
    title: "Contact messages",
    body: [
      "The contact form stores the name, email address, subject, message, a hash of the IP address, and the submission time. It is rate limited. Do not send passwords, private management links, or file contents through the form.",
    ],
  },
  {
    title: "Cookies and local storage",
    body: [
      "The public site uses local storage only to remember a light or dark theme preference. Administrator sessions use an HTTP-only session cookie. The application does not include third-party advertising or analytics scripts.",
    ],
  },
  {
    title: "Retention and deletion",
    body: [
      "Upload metadata remains until the upload is deleted or cleaned up. Expired files become unavailable immediately. A cleanup process deletes expired objects and updates records; if object deletion fails, the metadata needed to retry is retained.",
      "Administrators can delete uploads independently of guest management links. Deleting an upload removes its public links and stored objects, subject to the deployment's backup and audit practices.",
    ],
  },
  {
    title: "Contact",
    body: [
      "Privacy questions can be sent through the contact page. Use the address configured by the deployment administrator for direct email contact.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <PageHero
        eyebrow="Privacy"
        title="What DropBin stores, and why"
        description="A plain description of the application's data handling. No third-party analytics or advertising scripts are included."
      />
      <div className="container-page max-w-3xl py-16">
        <p className="text-sm text-muted-foreground">Last updated: 12 December 2026</p>
        <div className="mt-8 space-y-9">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-xl font-semibold">{section.title}</h2>
              <div className="mt-2 space-y-3">
                {section.body.map((paragraph) => (
                  <p key={paragraph} className="text-sm leading-relaxed text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
