import Link from "next/link";
import { LegalPage } from "@/components/site/legal-page";

export const metadata = { title: "Terms" };

const sections = [
  {
    title: "Using the service",
    body: [
      "DropBin lets a guest upload files and receive a public download link plus a private management link. By uploading, you confirm that you have the right to share the files and that the upload does not violate applicable law or the rights of others.",
      "Do not upload malware, illegal content, or material you are not authorized to distribute. The deployment operator may remove content and suspend access when necessary.",
    ],
  },
  {
    title: "Your links and settings",
    body: [
      "Expiration, download limits, password protection, and sharing mode are chosen before the upload completes and are fixed afterwards. The private management link can delete files or add files to an existing collection, but it cannot change those original settings.",
      "You are responsible for saving the private management link. Anyone who possesses it can perform the management actions it permits. DropBin does not provide account recovery for guest uploads.",
    ],
  },
  {
    title: "Availability and expiration",
    body: [
      "A public link stops working at its expiration time, when its download limit is reached, when it is revoked, or when no active files remain. Management links have a finite lifetime that never extends past the original upload expiration.",
      "The service is provided as-is. The deployment operator does not guarantee permanent storage, and you should keep your own copy of any file you upload.",
    ],
  },
  {
    title: "Plans and payment",
    body: [
      "Plan limits and features are configured by the platform administrator. The pricing page reflects the live plan records.",
      "Paid checkout is not enabled in this deployment. No payment is collected on this site. A paid plan shown on the pricing page is informational unless the operator enables a separate payment process.",
    ],
  },
  {
    title: "Administrator access",
    body: [
      "Authorized administrators can inspect and manage uploads across the platform, including deleting files and revoking links, for operation, abuse response, and cleanup. Administrative actions are authorized on the server and recorded in an audit log.",
    ],
  },
  {
    title: "Acceptable use",
    body: [
      "Do not attempt to bypass download limits, password checks, expiration, or authorization controls. Do not probe, scrape, or overload the service. Rate limits and other safeguards may block abusive requests.",
    ],
  },
  {
    title: "Changes",
    body: [
      "The application and these terms may change as the deployment evolves. Continued use after a change means you accept the updated terms.",
    ],
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Terms"
      title="The rules for sending and receiving files."
      description="Short, practical terms for a guest-first file-sharing service."
      updated="12 December 2026"
      sections={sections}
      footer={
        <p>
          Questions about these terms can be sent through the{" "}
          <Link href="/contact" className="link">
            contact page
          </Link>
          .
        </p>
      }
    />
  );
}
