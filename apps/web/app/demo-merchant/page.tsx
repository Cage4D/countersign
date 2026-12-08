import type { Metadata } from "next";
import { NorthwindSite } from "./northwind-site.tsx";

/** Northwind Hosting's own site: deliberately not Countersign (no top bar, no grid, nw-* tokens only). */
export const metadata: Metadata = { title: "Northwind Hosting" };

export default function DemoMerchantPage() {
  return <NorthwindSite />;
}
