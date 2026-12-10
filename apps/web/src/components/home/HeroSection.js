"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useSession } from "next-auth/react";
import MatchBar from "@/components/home/MatchBar";
import ListingDeck from "@/components/home/ListingDeck";
import { trackEvent, setListingSource } from "@/utils/analytics";

/*
 * The homepage hero: the headline and the Find Your Place bar on the left, the
 * rotating listing cards on the right (underneath on a phone).
 *
 * Whose cards (Wyatt, 2026-11-24):
 *   - a signed-in landlord sees their own live listings ("Your listings");
 *   - a signed-in student with enough activity gets "Suggested for you" (the
 *     same 2 or 4 picks as the /browse strip). A student who posted a sublease
 *     still gets this, never their own sublease as "Your listings";
 *   - everyone else, and anyone the personal answer comes back empty for,
 *     gets Popular.
 * The session is server-provided, so signed-out visitors and crawlers get
 * Popular in the first HTML. Landlords and students see a placeholder until
 * their answer arrives, never Popular flashing into something else; admins
 * and other roles get Popular at once.
 */

// Most cards a landlord's own deck rotates through.
const MAX_OWN = 6;

/*
 * The given listings from the public feed, in the order asked for. Only these
 * few are fetched, so the homepage never ships the whole listing set (it used
 * to, for every visitor, just to look these up). Being the public feed, drafts,
 * hidden and deleted listings never come back.
 */
function fetchCards(ids) {
  const wanted = ids.map(String);
  if (!wanted.length) return Promise.resolve([]);
  return fetch(`/api/listings?ids=${wanted.map(encodeURIComponent).join(",")}`)
    .then((r) => (r.ok ? r.json() : []))
    .then((rows) => {
      const byId = new Map((Array.isArray(rows) ? rows : []).map((l) => [String(l._id), l]));
      return wanted.map((id) => byId.get(id)).filter(Boolean);
    });
}

export default function HeroSection({ sideMargin, initialPopular = null, onBarEngage = null }) {
  // Server-seeded so the ranked cards (and their crawlable /listings/[id]
  // anchors) are in the first HTML; the mount fetch refreshes the ranking.
  const [popular, setPopular] = useState(initialPopular ?? []);
  const [loading, setLoading] = useState(!(initialPopular && initialPopular.length));
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const role = session?.user?.role;
  // "mine" for a landlord, "suggested" for a student, null for everyone else.
  const kind = !userId ? null : role === "landlord" ? "mine" : role === "student" ? "suggested" : null;
  // null = still asking; [] = none, show Popular.
  const [suggested, setSuggested] = useState(kind ? null : []);
  const showSuggested = kind === "suggested" && !!suggested?.length;
  const showMine = kind === "mine" && !!suggested?.length;

  useEffect(() => {
    if (!kind) {
      setSuggested([]);
      return;
    }
    setSuggested(null);
    // Looked up in the public feed, so drafts, hidden and deleted listings
    // never show; a landlord with nothing live gets Popular.
    const request =
      kind === "mine"
        ? fetch("/api/landlord/listings")
            .then((r) => (r.ok ? r.json() : []))
            // Every id is looked up (not just the first few), since a draft
            // among them comes back empty and the deck should still fill.
            .then((rows) => fetchCards((Array.isArray(rows) ? rows : []).map((row) => row.id)))
            .then((found) => found.slice(0, MAX_OWN))
        : fetch("/api/listings/suggested")
            .then((r) => (r.ok ? r.json() : { ids: [] }))
            .then((data) => fetchCards(data?.ids ?? []))
            .then((found) => {
              // Even count only (0, 2 or 4), matching the browse strip.
              return found.slice(0, found.length - (found.length % 2));
            });
    request.then(setSuggested).catch(() => setSuggested([]));
  }, [userId, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!showSuggested) return;
    trackEvent("suggested_impression", { surface: "home", count: suggested.length });
  }, [showSuggested]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Server ranks these by recent saves + contacts (last week, month, all
    // time), so they are shown as-is rather than re-sorted here.
    fetch("/api/listings/popular")
      .then((r) => r.json())
      .then((data) => {
        const all = Array.isArray(data) ? data : Array.isArray(data?.listings) ? data.listings : [];
        // Keep the server-rendered cards if the refresh comes back empty (a
        // 500 returns {error}, which parses to []).
        if (all.length) setPopular(all.slice(0, 6));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const deck = suggested === null ? null : showSuggested || showMine ? suggested : loading && !popular.length ? null : popular;
  // Nothing to show at all (both sources empty): the headline takes the row.
  const empty = deck !== null && deck.length === 0;

  return (
    <section className="relative overflow-x-clip bg-gradient-to-t from-red-100 via-red-50/60 to-white">
      <div
        className={`mx-auto grid w-full max-w-[1440px] items-center gap-12 ${sideMargin} pb-14 pt-10 sm:pt-14 xl:gap-12 xl:pb-20 xl:pt-16 ${
          empty ? "" : "min-[1280px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
        }`}
      >
        {/* Sized by its own column (container query units) so the headline is
            always exactly two lines, shrinking rather than wrapping. */}
        <div className="relative z-20 min-w-0 [container-type:inline-size]">
          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.05 }}
            className="whitespace-nowrap text-[length:min(4.5rem,9.4cqw)] font-bold leading-[1.05] tracking-tight text-gray-950"
          >
            <span className="block">Find Your Perfect</span>
            <span className="block">
              Housing <span className="text-red-600">Near WashU.</span>
            </span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.14 }}
            className="mt-6 text-lg font-bold leading-snug text-gray-800 sm:text-xl"
          >
            Better apartments. <span className="text-red-600">Honest reviews.</span> Zero stress.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.22 }}
            className="mt-10 sm:mt-14 md:-ml-3"
          >
            <MatchBar onEngage={onBarEngage} />
          </motion.div>
        </div>

        {!empty && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.18 }}
            className="relative z-10 mx-auto w-full min-w-0 max-w-[600px] pr-[5%] pt-4 min-[1280px]:pt-0"
          >
            <ListingDeck
              listings={deck}
              tag={showMine ? "Your listings" : showSuggested ? "Suggested for you" : "Popular"}
              onOpenListing={
                showSuggested
                  ? (listing, i) => {
                      trackEvent("suggested_click", {
                        surface: "home",
                        listing_id: String(listing._id),
                        position: i + 1,
                      });
                      setListingSource(listing._id, "suggested");
                    }
                  : null
              }
            />
          </motion.div>
        )}
      </div>
    </section>
  );
}
