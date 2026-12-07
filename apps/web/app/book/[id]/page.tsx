import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { BookView } from "./book-view.tsx";

export const metadata: Metadata = { title: "Your cheque book" };

export default async function BookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ warn?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return (
    <SiteFrame>
      <BookView id={id} lowBalance={sp.warn === "low"} />
    </SiteFrame>
  );
}
