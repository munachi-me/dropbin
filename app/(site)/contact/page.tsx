import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";
import { ContactForm } from "@/components/site/contact-form";
import { getSettings } from "@/lib/services/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contact" };

export default async function ContactPage() {
  let email = "support@dropbin.local";
  try {
    email = (await getSettings()).siteContactEmail;
  } catch {
    // Keep the fallback address if settings cannot be read.
  }

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to the people running DropBin."
        description="Questions about plans, access, or an upload that needs attention? Send a message. Do not include passwords, private management links, or file contents."
      />
      <div className="container-wide py-12 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[0.55fr_1fr] lg:gap-16">
          <div>
            <p className="eyebrow">Direct</p>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">Email the operator</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              The address is configured by the platform administrator.
            </p>
            <a href={`mailto:${email}`} className="mt-4 inline-block break-all border-b border-primary pb-0.5 text-sm font-medium">
              {email}
            </a>

            <div className="mt-8 divide-y border-y">
              {[
                ["What to include", "The page you were using, what you expected, and the approximate time of the issue."],
                ["What not to send", "Passwords, private management tokens, or file contents. The form is not a secure file channel."],
                ["Privacy", "Messages are stored in the application database for administrators to review. The form is rate limited."],
              ].map(([title, text]) => (
                <div key={title} className="py-4">
                  <h3 className="text-sm font-medium">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
                </div>
              ))}
            </div>

            <Link href="/faq" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium">
              Read the FAQ first
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <ContactForm />
        </div>
      </div>
    </>
  );
}
