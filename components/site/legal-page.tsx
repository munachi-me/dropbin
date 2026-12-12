import { PageHero } from "@/components/site/page-hero";

export interface LegalSection {
  title: string;
  body: string[];
}

export function LegalPage({
  eyebrow,
  title,
  description,
  updated,
  sections,
  footer,
}: {
  eyebrow: string;
  title: string;
  description: string;
  updated: string;
  sections: LegalSection[];
  footer?: React.ReactNode;
}) {
  return (
    <>
      <PageHero eyebrow={eyebrow} title={title} description={description} />
      <div className="container-wide">
        <div className="grid lg:grid-cols-[0.3fr_1fr]">
          <aside className="border-b py-8 lg:border-b-0 lg:border-r lg:pr-8">
            <div className="lg:sticky lg:top-24">
              <p className="eyebrow">On this page</p>
              <ol className="mt-4 space-y-2">
                {sections.map((section, index) => (
                  <li key={section.title}>
                    <a
                      href={`#section-${index + 1}`}
                      className="flex gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <span className="mono text-[10px]">{String(index + 1).padStart(2, "0")}</span>
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
              <p className="mt-8 border-t pt-4 text-[11px] text-muted-foreground">Last updated: {updated}</p>
            </div>
          </aside>
          <div className="divide-y">
            {sections.map((section, index) => (
              <section key={section.title} id={`section-${index + 1}`} className="grid gap-4 py-8 lg:grid-cols-[auto_1fr] lg:gap-8 lg:pl-10">
                <span className="mono text-[10px] text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
                  <div className="mt-2 space-y-3">
                    {section.body.map((paragraph) => (
                      <p key={paragraph} className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </div>
              </section>
            ))}
            {footer ? <div className="py-8 text-sm text-muted-foreground lg:pl-10">{footer}</div> : null}
          </div>
        </div>
      </div>
    </>
  );
}
