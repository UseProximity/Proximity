import { Suspense } from "react";
import BrowseContent from "@/components/listings/BrowseContent";
import { auth } from "@/auth";
import { getCachedListings } from "@/lib/listings/queryListings";

export const metadata = {
  title: "Browse Off-Campus Apartments Near WashU | Proximity",
  description:
    "Browse every off-campus apartment and rental near WashU with rent, bedrooms, walk times to campus, and honest reviews from WashU students.",
  alternates: { canonical: "/browse" },
};

export default async function Browse() {
  const session = await auth();
  // Server-fetched so the first HTML contains real listing cards (and their
  // crawlable /listings/[id] anchors) instead of a loading state.
  const initialListings = await getCachedListings();
  return (
    <>
      {/* The page's one heading, for search engines and screen readers. Not
          shown: /browse is a full-height map and list with no title row, and a
          visible one would push the first cards down on a phone. "Near WashU",
          not "WashU housing" (#499). */}
      <h1 className="sr-only">Off-campus apartments near WashU</h1>
      <Suspense fallback={<div></div>}>
        <BrowseContent session={session} initialListings={initialListings} />
      </Suspense>
    </>
  );
}
