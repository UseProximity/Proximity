/*
 * The live counts on /landlords: listings, landlords, student reviews and
 * conversations. Read with the service-role client; the page revalidates daily.
 * Any failure returns null for that count and the page hides the number, so
 * the page never shows a wrong or zero figure.
 */
import { unstable_cache } from "next/cache";
import supabase from "@/lib/supabase";

async function count(build) {
  try {
    const { count: n, error } = await build();
    if (error) throw error;
    return typeof n === "number" ? n : null;
  } catch (err) {
    console.error("[landlords/stats] count failed:", err?.code || err?.name);
    return null;
  }
}

function liveListings({ head = true } = {}) {
  return supabase
    .from("listings")
    .select("id", { count: "exact", head })
    .is("deleted_at", null)
    .not("published_at", "is", null)
    .or("unavailable.is.null,unavailable.eq.false")
    .or("review_sandbox.is.null,review_sandbox.eq.false");
}

async function liveLandlordCount() {
  try {
    const { data: listings, error } = await liveListings({ head: false }).limit(5000);
    if (error) throw error;
    const ids = (listings ?? []).map((l) => l.id);
    if (!ids.length) return null;
    const { data: links, error: linkErr } = await supabase
      .from("listing_landlords")
      .select("user_id")
      .in("listing_id", ids)
      .limit(20000);
    if (linkErr) throw linkErr;
    const n = new Set((links ?? []).map((l) => l.user_id)).size;
    return n || null;
  } catch (err) {
    console.error("[landlords/stats] landlords failed:", err?.code || err?.name);
    return null;
  }
}

async function loadLandlordPageStats() {
  const [listings, landlords, reviews, conversations] = await Promise.all([
    count(() => liveListings()),
    liveLandlordCount(),
    count(() =>
      supabase
        .from("listing_reviews")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("legitimacy", true),
    ),
    count(() => supabase.from("chat_threads").select("id", { count: "exact", head: true })),
  ]);
  return { listings, landlords, reviews, conversations };
}

// The site layout reads the session, so every page renders per request. Cache
// the counts for an hour so visitors do not each trigger four database counts.
export const getLandlordPageStats = unstable_cache(loadLandlordPageStats, ["landlord-page-stats"], { revalidate: 3600 });
