import { notFound } from "next/navigation";
import { SharePage } from "@/components/share/share-page";
import { getPublicShareInfo } from "@/lib/services/shares";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await getPublicShareInfo(token);
  const title = !info
    ? "Link unavailable"
    : info.locked
      ? "Protected link"
      : !info.available
        ? "Link unavailable"
        : info.title ?? "Shared collection";
  return { title, robots: { index: false, follow: false } };
}

export default async function SharedCollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const info = await getPublicShareInfo(token);
  if (!info) notFound();
  return <SharePage info={info} errorCode={error} />;
}
