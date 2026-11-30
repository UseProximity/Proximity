"use client";
/*
 * Top navigation for the Front Desk pages. Front Desk is its own section with its
 * own nav: the student marketplace header is hidden under /frontdesk.
 */
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { BASE, NAV_LINKS, PRODUCT_SHORT, COMPANY } from "./content";
import { PillButton } from "./ui";

export default function FrontDeskNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-black/5 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between px-5 sm:px-8">
        <Link href={BASE} className="flex items-center gap-2 text-[#0D3349]">
          <Image src="/logo.svg" alt="" width={28} height={28} />
          <span className="text-[17px] font-semibold tracking-tight">
            {COMPANY} <span className="font-normal">{PRODUCT_SHORT}</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Front Desk">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-[15px] text-[#101010] hover:text-[#EF4444]">
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <PillButton href={`${BASE}#waitlist`} look="soft" size="sm" className="hidden sm:inline-flex">
            Join the waitlist
          </PillButton>
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#0D3349] lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
              {open ? <path d="M4 4l12 12M16 4L4 16" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <nav className="border-t border-black/5 bg-white px-5 pb-5 pt-2 lg:hidden" aria-label="Front Desk menu">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="block border-b border-black/5 py-3 text-[17px] text-[#101010]"
            >
              {l.label}
            </Link>
          ))}
          <PillButton href={`${BASE}#waitlist`} className="mt-4 w-full" onClick={() => setOpen(false)}>
            Join the waitlist
          </PillButton>
        </nav>
      )}
    </header>
  );
}
