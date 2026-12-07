import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { BooksView } from "./books-view.tsx";

export const metadata: Metadata = { title: "Your cheque books" };

export default function BooksPage() {
  return <SiteFrame><BooksView /></SiteFrame>;
}
