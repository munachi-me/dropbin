import { cn } from "@/lib/utils";

export function PageHero({
  eyebrow,
  title,
  description,
  children,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("border-b", className)}>
      <div className="container-wide py-12 sm:py-16 lg:py-20">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-4xl">
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            <h1 className="display mt-4 text-balance text-[clamp(2.7rem,7vw,5.6rem)]">{title}</h1>
            {description ? (
              <p className="mt-5 max-w-2xl text-balance text-sm leading-relaxed text-muted-foreground sm:text-base">
                {description}
              </p>
            ) : null}
          </div>
          {children ? <div className="flex flex-wrap gap-2 lg:justify-end">{children}</div> : null}
        </div>
      </div>
    </section>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "left",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "center" | "left";
}) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h2 className="display mt-3 text-balance text-3xl sm:text-4xl">{title}</h2>
      {description ? <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">{description}</p> : null}
    </div>
  );
}
