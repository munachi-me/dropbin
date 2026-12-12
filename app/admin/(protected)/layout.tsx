import { AdminShell } from "@/components/admin/admin-shell";
import { requirePageAdmin } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";
export const metadata = {
  robots: { index: false, follow: false, nocache: true },
};

export default async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePageAdmin();
  return <AdminShell admin={admin}>{children}</AdminShell>;
}
