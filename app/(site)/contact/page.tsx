import { Mail, MessageSquare, ShieldCheck } from "lucide-react";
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
        title="Talk to the people running DropBin"
        description="Questions about plans, access, or an upload that needs attention? Send a message."
      />
      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-[0.75fr_1.25fr]">
          <div className="space-y-4">
            <div className="card p-6">
              <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                <Mail className="size-4.5" />
              </span>
              <h2 className="mt-4 font-medium">Email</h2>
              <p className="mt-1 text-sm text-muted-foreground">The address configured by the administrator:</p>
              <a href={`mailto:${email}`} className="link mt-1 inline-block break-all text-sm">
                {email}
              </a>
            </div>
            <div className="card p-6">
              <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                <MessageSquare className="size-4.5" />
              </span>
              <h2 className="mt-4 font-medium">What to include</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Describe the issue and the page you were using. Do not send passwords, private management links, or file
                contents.
              </p>
            </div>
            <div className="card p-6">
              <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                <ShieldCheck className="size-4.5" />
              </span>
              <h2 className="mt-4 font-medium">Privacy</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Messages are stored in the application database for administrators to review. The form is rate limited.
              </p>
            </div>
          </div>
          <ContactForm />
        </div>
      </div>
    </>
  );
}
