import type { Metadata } from "next";
import { Gallery } from "./gallery.tsx";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

export default function DevUi() {
  return <Gallery />;
}
