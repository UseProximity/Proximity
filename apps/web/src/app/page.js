import HomeClient from "./HomeClient";
import { getCachedPopularListings } from "@/lib/listings/queryListings";

export const metadata = {
  title: "Off-Campus Housing Near WashU & Honest Peer Reviews | Proximity",
  description:
    "Find your off-campus apartment near WashU with honest peer reviews, verified listings, walk times to campus, and free personalized matchmaking. Built by students, for students.",
  alternates: { canonical: "/" },
};

// Server shell for the homepage: owns the page metadata and seeds the hero
// with the Popular cards so they (and their crawlable /listings/[id] anchors)
// are in the first HTML response. Only those few listings are sent: the full
// listing set made the page about 1.8 MB, which phones had to process before
// the page responded.
export default async function HomePage() {
  const initialPopular = await getCachedPopularListings();
  return <HomeClient initialPopular={initialPopular} />;
}
