import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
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
    <div className="grid min-h-dvh place-items-center bg-muted/30 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Link href="/">
            <Logo />
          </Link>
        </div>
        <div className="card p-6 sm:p-8">
          <div className="mb-6 text-center">
            <span className="mx-auto grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck className="size-5" />
            </span>
            <h1 className="mt-3 text-xl font-semibold tracking-tight">Administrator sign in</h1>
            <p className="mt-1 text-sm text-muted-foreground">Restricted access to DropBin platform operations.</p>
          </div>
          <AdminLoginForm />
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            Back to DropBin
          </Link>
        </p>
      </div>
    </div>
  );
}
