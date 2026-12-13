import Link from "next/link";
import { ArrowRight, ArrowUpRight, Github } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";
import { ContactForm } from "@/components/site/contact-form";
import { GITHUB_ISSUES_URL, GITHUB_REPOSITORY_URL } from "@/lib/site-links";

export const metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to the people running DropBin."
        description="Report a bug, ask about a plan, or request a feature on GitHub. You can also send a message to the platform administrators below. Do not include passwords, private management links, or file contents."
      />
      <div className="container-wide py-12 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[0.55fr_1fr] lg:gap-16">
          <div>
            <p className="eyebrow">GitHub</p>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">Get help on GitHub</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              The DropBin repository is public. Open an issue for bugs, access questions, or feature requests.
            </p>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary mt-4"
            >
              <Github className="size-4" />
              Open an issue
              <ArrowUpRight className="size-3.5" />
            </a>
            <a
              href={GITHUB_REPOSITORY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              View the repository
              <ArrowUpRight className="size-3.5" />
            </a>

            <div className="mt-8 divide-y border-y">
              {[
                ["What to include", "The page you were using, what you expected, and the approximate time of the issue."],
                ["What not to send", "Passwords, private management tokens, or file contents. GitHub issues and this form are not secure file channels."],
                ["Privacy", "Messages submitted through the form are stored in the application database for administrators to review. The form is rate limited."],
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
          <div>
            <div className="mb-4">
              <p className="eyebrow">Platform form</p>
              <h2 className="mt-2 text-lg font-semibold">Send a message to administrators</h2>
              <p className="mt-1 text-sm text-muted-foreground">Use this form for private operational questions that do not belong in a public issue.</p>
            </div>
            <ContactForm />
          </div>
        </div>
      </div>
    </>
  );
}
