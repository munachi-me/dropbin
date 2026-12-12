import { redirect } from "next/navigation";
import Link from "next/link";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { Logo } from "@/components/logo";
import { getCurrentAdmin } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Admin sign in",
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLoginPage() {
  const admin = await getCurrentAdmin();
  if (admin) redirect("/admin");

  return (
    <div className="grid min-h-dvh lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-sidebar p-8 text-sidebar-foreground lg:flex">
        <Link href="/">
          <Logo inverted />
        </Link>
        <div className="max-w-sm">
          <p className="text-[10px] uppercase tracking-[0.18em] text-sidebar-muted">Platform operations</p>
          <h1 className="display mt-4 text-5xl">The other side of the handoff.</h1>
          <p className="mt-4 text-sm leading-relaxed text-sidebar-muted">
            Global file and collection management, cleanup recovery, plans, administrators, and audit history. Guest
            management links are not accepted here.
          </p>
        </div>
        <p className="text-[10px] uppercase tracking-[0.16em] text-sidebar-muted mono">DropBin / Admin</p>
      </aside>

      <main className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-16">
        <div className="w-full max-w-sm">
          <div className="lg:hidden">
            <Link href="/"><Logo /></Link>
          </div>
          <div className="mt-8 border-b pb-5 lg:mt-0">
            <p className="eyebrow">Administrator access</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em]">Sign in</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">Restricted to platform operations accounts.</p>
          </div>
          <div className="mt-5">
            <AdminLoginForm />
          </div>
          <p className="mt-5 text-center text-[11px] text-muted-foreground">
            <Link href="/" className="hover:text-foreground">Back to DropBin</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
