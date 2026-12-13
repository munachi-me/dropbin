import Link from "next/link";
import { Logo } from "@/components/logo";
import { GITHUB_ISSUES_URL } from "@/lib/site-links";

const groups = [
  {
    title: "Product",
    links: [
      { href: "/features", label: "Features" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/pricing", label: "Pricing" },
      { href: "/drop", label: "Upload files" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/contact", label: "Contact" },
      { href: GITHUB_ISSUES_URL, label: "GitHub", external: true },
      { href: "/faq", label: "FAQ" },
      { href: "/admin/login", label: "Admin sign in" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="container-wide py-12 sm:py-16">
        <div className="grid gap-12 md:grid-cols-[1.6fr_repeat(3,0.7fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Guest-first file sharing. One public link to send, one private link to manage. No account required.
            </p>
            <p className="mt-8 text-[10px] uppercase tracking-[0.18em] text-muted-foreground mono">Built for the handoff.</p>
          </div>
          {groups.map((group) => (
            <div key={group.title}>
              <h3 className="eyebrow">{group.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {group.links.map((link) => (
                  <li key={link.href}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className="text-[13px] text-muted-foreground transition-colors hover:text-foreground">
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t pt-5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} DropBin</p>
          <p>Metadata in PostgreSQL · file objects in private S3-compatible storage</p>
        </div>
      </div>
    </footer>
  );
}
