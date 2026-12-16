import { Mail } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, EmptyState, Pagination } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { listContactMessages } from "@/lib/services/contact";
import { getClearCounts } from "@/lib/services/records";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contact messages" };

export default async function AdminContactPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const admin = await requirePageAdmin("contact.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const [result, counts] = await Promise.all([listContactMessages(page, 25), getClearCounts("contact")]);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Contact messages"
        description="Messages submitted through the public contact form. Never send passwords or private links through this form."
        actions={
          <ClearRecordsButton
            endpoint="/api/admin/contact/clear"
            recordLabel="contact messages"
            description="All contact form messages will be permanently removed. Uploads, files, share links, download events and audit records are not affected."
            scopes={["all"]}
            counts={{ filtered: counts.eligible, all: counts.eligible }}
            canClear={admin.permissions.includes("records.clear")}
          />
        }
      />
      <section className="border overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Inbox</h2>
            <p className="text-xs text-muted-foreground">{result.total} messages</p>
          </div>
        </div>
        {result.messages.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<Mail className="size-5" />} title="No messages" description="Contact form submissions will appear here." />
          </div>
        ) : (
          <>
            <ul className="divide-y">
              {result.messages.map((message) => (
                <li key={message.id} className="p-4">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium">{message.subject}</p>
                      <p className="text-xs text-muted-foreground">
                        {message.name} ·{" "}
                        <a href={`mailto:${message.email}`} className="link">
                          {message.email}
                        </a>
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">{formatDate(message.createdAt)}</p>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{message.message}</p>
                </li>
              ))}
            </ul>
            <Pagination basePath="/admin/contact" page={result.page} pageSize={result.pageSize} total={result.total} />
          </>
        )}
      </section>
    </div>
  );
}
