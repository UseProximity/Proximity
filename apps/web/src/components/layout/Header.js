/*
 * Site-wide navigation header rendered on every page by the root layout. Receives the
 * server-side session and adapts its UI to auth state: unauthenticated users see Sign In,
 * authenticated users see messages (unread badge), their dashboard link, and a sign-out
 * option. Contains an expandable address search bar (using AddressSearchInput) that routes
 * to /browse?search= on submit, and a slide-in mobile menu that auto-closes on route
 * change. Search/menu state is local; unread count comes from MessagesContext.
 */
"use client";

import { useState, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
const Logo = "/logo.svg";
import { Search, X, Menu, ChevronDown, MessageCircle } from "lucide-react";
import AddressSearchInput from "@/components/listings/AddressSearchInput";
import { signOut } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import { recordPageVisit } from "@/utils/analytics";
import { useMessages } from "@/context/MessagesContext";
import { withMessages } from "@/lib/chat/messagesUrl";

export function Header({ session }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const inputRef = useRef(null);
  const smallInputRef = useRef(null);
  const moreRef = useRef(null);
  const router = useRouter();
  const pathname = usePathname();
  const { unreadCount } = useMessages();

  /*
   * Messages is an overlay driven by ?messages=1, not a page, so this adds a
   * parameter instead of navigating. Read from window.location rather than
   * useSearchParams: the header renders in the root layout, and subscribing to
   * search params there would opt every page out of static rendering. A click
   * handler can read the live URL directly.
   */
  function openInbox() {
    setMobileMenuOpen(false);
    const current = new URLSearchParams(
      typeof window === "undefined" ? "" : window.location.search
    );
    router.push(pathname + withMessages(current), { scroll: false });
  }

  // Two search forms are mounted while the search is open: the desktop one and
  // the one used below 1280px. Only one is on screen, and focusing a hidden
  // field does nothing, so fall back to the small-screen field.
  useEffect(() => {
    if (!searchOpen) return;
    inputRef.current?.focus();
    if (document.activeElement !== inputRef.current) {
      smallInputRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMoreOpen(false);
    setMobileMoreOpen(false);
  }, [pathname]);

  // The header renders on every page, so it doubles as the route tracker that
  // lets analytics answer "which page did the user come from?".
  useEffect(() => {
    recordPageVisit(pathname);
  }, [pathname]);

  // Close the desktop "More" dropdown when clicking outside of it.
  useEffect(() => {
    if (!moreOpen) return;
    const handleClick = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [moreOpen]);

  // Build a /browse URL from the given params, preserving the current map/list
  // view when the user searches while already on the browse page — otherwise a
  // search from map view would bounce them back to the list view on mobile.
  const buildBrowseUrl = (params) => {
    const search = new URLSearchParams(params);
    if (pathname === "/browse" && typeof window !== "undefined") {
      const view = new URLSearchParams(window.location.search).get("view");
      if (view) search.set("view", view);
    }
    return `/browse?${search.toString()}`;
  };

  const submitSearch = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(buildBrowseUrl({ search: query.trim() }));
    setSearchOpen(false);
    setQuery("");
  };

  const handleSuggestionSelect = (feature) => {
    const [lng, lat] = feature.center;
    router.push(buildBrowseUrl({ lat, lng }));
    setSearchOpen(false);
    setQuery("");
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setQuery("");
  };

  const isActive = (path) => {
    if (path === "/") return pathname === "/";
    return pathname === path || pathname.startsWith(`${path}/`);
  };

  // Adaptive "Add" CTA: landlords/super post full listings, everyone else posts
  // subleases. Logged-out users go to /add-listing, which lets them fill the whole
  // form and asks for an account only when they publish.
  const isLandlordType =
    session?.user?.role === "landlord" || session?.user?.role === "super";
  const addHref =
    session?.user?.id && !isLandlordType ? "/add-sublease" : "/add-listing";
  const addLabel =
    session?.user?.id && !isLandlordType ? "Add Sublease" : "Add Listing";

  // Primary links live inline in the bar; secondary links are tucked under "More".
  // The tabs depend on who is looking (Wyatt, 2026-11-23). A signed-in landlord
  // gets Browse Listings and Add Listing. Everyone else (students, admins and
  // logged-out visitors) gets the student tabs, led by Find Your Place. Whatever
  // leaves the bar for one audience moves into "More", so no link is lost.
  const isLandlord = session?.user?.role === "landlord";
  const findLink = { href: "/find-your-place", label: "Find Your Place" };
  const browseLink = { href: "/browse", label: "Browse Listings" };
  const addLink = { href: addHref, label: addLabel };
  const leaseLink = { href: "/lease-check", label: "Lease Check" };
  const primaryLinks = isLandlord
    ? [browseLink, addLink]
    : [findLink, browseLink, leaseLink];
  const moreLinks = [
    ...(isLandlord ? [findLink, leaseLink] : [addLink]),
    { href: "/about", label: "Meet the Founder" },
    { href: "/CampusHub", label: "On Campus Hub" },
    { href: "/review", label: "Add a Review" },
    { href: "/guides", label: "Guides" },
  ];
  const moreActive = moreLinks.some(({ href }) => isActive(href));

  // Front Desk (/frontdesk) is its own section with its own nav.
  if (pathname === "/frontdesk" || pathname?.startsWith("/frontdesk/")) return null;

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-lg border-b border-gray-100">
      <div className="relative w-full flex items-center justify-between h-[83px] md:h-[104px] px-4 sm:px-8 md:px-12">
        {/* ── Left: Logo + Nav ── */}
        <div
          className={`flex items-center gap-10 flex-shrink-0 ${
            searchOpen ? "hidden xl:flex" : ""
          }`}
        >
          {/* Below 360px the brand tightens so logo, wordmark and three icon buttons fit a 320px phone. */}
          <Link href="/" className="flex items-center gap-5 max-[359px]:gap-2 flex-shrink-0">
            <div className="h-[56px] max-[359px]:h-11 w-auto">
              <Image
                src={Logo}
                alt="Proximity"
                width={56}
                height={56}
                className="h-full w-auto object-contain"
                priority
              />
            </div>
            <span className="text-[26px] max-[359px]:text-[22px] font-bold text-gray-900 tracking-tight">
              Proximity
            </span>
          </Link>
          <nav className="hidden xl:flex items-center gap-1">
            {primaryLinks.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className={`px-4 py-2.5 rounded-lg text-[17px] font-medium transition-all duration-150 whitespace-nowrap ${
                  isActive(href)
                    ? "text-red-500 bg-red-50/80"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                }`}
              >
                {label}
              </Link>
            ))}

            {/* "More" dropdown — secondary links */}
            <div className="relative" ref={moreRef}>
              <button
                onClick={() => setMoreOpen((v) => !v)}
                aria-haspopup="true"
                aria-expanded={moreOpen}
                className={`flex items-center gap-1 px-4 py-2.5 rounded-lg text-[17px] font-medium transition-all duration-150 whitespace-nowrap ${
                  moreActive || moreOpen
                    ? "text-red-500 bg-red-50/80"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                }`}
              >
                More
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${
                    moreOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-full mt-2 min-w-[220px] rounded-xl border border-gray-100 bg-white shadow-xl py-2 z-50">
                  {moreLinks.map(({ href, label }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMoreOpen(false)}
                      className={`block px-4 py-2.5 text-[16px] font-medium transition-all ${
                        isActive(href)
                          ? "text-red-500 bg-red-50/80"
                          : "text-gray-700 hover:text-gray-900 hover:bg-gray-50"
                      }`}
                    >
                      {label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Mobile search bar — full width, positioned relative to wrapper */}
        {searchOpen && (
          <form
            onSubmit={submitSearch}
            className="xl:hidden absolute left-4 right-4 sm:left-8 sm:right-8 md:left-12 md:right-12 top-1/2 -translate-y-1/2 flex items-center gap-2 z-10 bg-white"
          >
            <AddressSearchInput
              ref={smallInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              onSelectSuggestion={handleSuggestionSelect}
              placeholder="Search by title or address..."
              className="w-full px-4 py-2.5 text-[17px] bg-gray-50 border border-gray-200 focus:border-red-300 focus:bg-white rounded-xl outline-none transition-all duration-200"
            />
            <button
              type="button"
              onClick={closeSearch}
              className="flex-shrink-0 p-2.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
              aria-label="Close search"
            >
              <X className="h-6 w-6" />
            </button>
          </form>
        )}

        {/* ── Right: Search + Auth + Hamburger ── */}
        <div className="flex items-center gap-2">
          {/* Search */}
          <div className="relative flex-shrink-0">
            {searchOpen ? (
              <>
                {/* Spacer keeps the close-button slot in flow so auth buttons don't shift */}
                <div
                  className="w-11 h-11 opacity-0 pointer-events-none"
                  aria-hidden="true"
                />
                <form
                  onSubmit={submitSearch}
                  className="hidden xl:flex absolute right-0 top-1/2 -translate-y-1/2 items-center gap-2 w-[480px]"
                >
                  <AddressSearchInput
                    ref={inputRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && closeSearch()}
                    onSelectSuggestion={handleSuggestionSelect}
                    placeholder="Search by title or address..."
                    className="w-full px-4 py-2.5 text-[17px] bg-gray-50 border border-gray-200 focus:border-red-300 focus:bg-white rounded-xl outline-none transition-all duration-200"
                  />
                  <button
                    type="button"
                    onClick={closeSearch}
                    className="flex-shrink-0 p-2.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
                    aria-label="Close search"
                  >
                    <X className="h-6 w-6" />
                  </button>
                </form>
              </>
            ) : (
              <button
                onClick={() => setSearchOpen(true)}
                className="p-2.5 text-gray-500 hover:text-gray-800 hover:bg-gray-50 rounded-xl transition-all duration-150"
                aria-label="Search"
              >
                <Search className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Auth buttons — desktop only */}
          <div className="hidden xl:flex items-center gap-2.5 flex-shrink-0">
            {session?.user?.id ? (
              <>
                <button
                  type="button"
                  onClick={openInbox}
                  className="relative p-2.5 text-gray-500 hover:text-gray-800 hover:bg-gray-50 rounded-xl transition-all duration-150"
                  aria-label={
                    unreadCount > 0
                      ? `Messages, ${unreadCount} unread`
                      : "Messages"
                  }
                >
                  <MessageCircle className="h-6 w-6" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[1rem] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
                <Link
                  href={
                    session.user.role === "landlord"
                      ? "/dashboard/landlord"
                      : "/dashboard/student"
                  }
                  className={`flex items-center gap-2 px-5 py-2.5 text-[17px] font-medium rounded-xl transition-all border ${
                    pathname.startsWith("/dashboard")
                      ? "text-red-500 bg-red-50/80 border-red-200 hover:bg-red-100/70"
                      : "text-gray-700 hover:text-gray-900 hover:bg-gray-50 border-gray-200"
                  }`}
                >
                  <Image
                    src={
                      pathname.startsWith("/dashboard")
                        ? "/assets/profile-icon-1.svg"
                        : "/assets/profile-icon.svg"
                    }
                    alt="Profile"
                    width={20}
                    height={20}
                    className="w-5 h-5"
                  />
                  Dashboard
                </Link>
                <button
                  onClick={() => signOut({ callbackUrl: "/" })}
                  className="px-5 py-2.5 text-[17px] font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-50 rounded-xl transition-all"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => router.push("/login")}
                  className="px-5 py-2.5 text-[17px] font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-50 rounded-xl border border-gray-200 transition-all duration-150"
                >
                  Log In
                </button>
                <button
                  onClick={() => router.push("/login?tab=signup")}
                  className="px-5 py-2.5 text-[17px] font-medium text-white bg-red-500 hover:bg-red-600 rounded-xl transition-all duration-150 shadow-sm shadow-red-400/25"
                >
                  Sign Up
                </button>
              </>
            )}
          </div>

          {/* Messages: mobile (badge visible without opening the menu) */}
          {session?.user && !searchOpen && (
            <button
              type="button"
              onClick={openInbox}
              className="xl:hidden relative flex-shrink-0 p-2.5 text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-xl transition-all"
              aria-label={
                unreadCount > 0
                  ? `Messages, ${unreadCount} unread`
                  : "Messages"
              }
            >
              <MessageCircle className="h-6 w-6" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[1rem] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
          )}

          {/* Mobile hamburger */}
          {!searchOpen && (
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="xl:hidden flex-shrink-0 p-2.5 text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-xl transition-all"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? (
                <X className="h-6 w-6" />
              ) : (
                <Menu className="h-6 w-6" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Mobile menu — absolute overlay so it doesn't push content down */}
      {mobileMenuOpen && (
        <div className="xl:hidden absolute top-full left-0 right-0 z-50 max-h-[calc(100dvh-var(--header-h))] overflow-y-auto border-t border-gray-100 bg-white/95 backdrop-blur-lg shadow-xl px-4 py-4 flex flex-col gap-1">
          {primaryLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMobileMenuOpen(false)}
              className={`px-4 py-3 rounded-xl text-[17px] font-medium transition-all ${
                isActive(href)
                  ? "text-red-500 bg-red-50/80"
                  : "text-gray-700 hover:bg-gray-50"
              }`}
            >
              {label}
            </Link>
          ))}

          {/* Collapsible "More" section */}
          <button
            onClick={() => setMobileMoreOpen((v) => !v)}
            aria-expanded={mobileMoreOpen}
            className={`flex items-center justify-between px-4 py-3 rounded-xl text-[17px] font-medium transition-all ${
              moreActive
                ? "text-red-500 bg-red-50/80"
                : "text-gray-700 hover:bg-gray-50"
            }`}
          >
            More
            <ChevronDown
              className={`h-5 w-5 transition-transform duration-200 ${
                mobileMoreOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {mobileMoreOpen &&
            moreLinks.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className={`px-4 py-3 pl-8 rounded-xl text-[16px] font-medium transition-all ${
                  isActive(href)
                    ? "text-red-500 bg-red-50/80"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                {label}
              </Link>
            ))}

          <div className="h-px bg-gray-100 my-2" />
          {session?.user?.id ? (
            <>
              <button
                type="button"
                onClick={openInbox}
                className="flex items-center justify-between px-4 py-3 rounded-xl text-[17px] font-medium text-gray-700 hover:bg-gray-50 transition-all text-left w-full"
              >
                <span className="flex items-center gap-2">
                  <MessageCircle className="h-5 w-5" />
                  Messages
                </span>
                {unreadCount > 0 && (
                  <span className="min-w-[1.25rem] h-5 px-1.5 bg-red-500 text-white text-[11px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>
              <Link
                href={
                  session.user.role === "landlord"
                    ? "/dashboard/landlord"
                    : "/dashboard/student"
                }
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-[17px] font-medium transition-all ${
                  pathname.startsWith("/dashboard")
                    ? "text-red-500 bg-red-50/80"
                    : "text-gray-700 hover:bg-gray-50"
                }`}
              >
                <Image
                  src={
                    pathname.startsWith("/dashboard")
                      ? "/assets/profile-icon-1.svg"
                      : "/assets/profile-icon.svg"
                  }
                  alt="Profile"
                  width={20}
                  height={20}
                  className="w-5 h-5"
                />
                Dashboard
              </Link>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  signOut({ callbackUrl: "/" });
                }}
                className="px-4 py-3 rounded-xl text-[17px] font-medium text-gray-600 hover:bg-gray-50 transition-all text-left"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              {/* Log In + Sign Up side by side */}
              <div className="flex gap-2 w-full">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    router.push("/login");
                  }}
                  className="flex-1 py-3 rounded-xl text-[16px] font-medium text-gray-900 bg-white border border-gray-200 hover:bg-gray-50 transition-all text-center"
                >
                  Log In
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    router.push("/login?tab=signup");
                  }}
                  className="flex-1 py-3 rounded-xl text-[16px] font-medium text-white bg-red-500 hover:bg-red-600 transition-all text-center"
                >
                  Sign Up
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </header>
  );
}
