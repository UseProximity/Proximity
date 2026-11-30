/*
 * Page body shared by /frontdesk/terms and /frontdesk/privacy.
 */
import Link from "next/link";
import { appEnv } from "@/lib/appEnv";
import { BASE } from "./content";
import { FRONTDESK_LEGAL, legalPlaceholders } from "./legalContent";

export default function FrontDeskLegalPage({ slug }) {
  const doc = FRONTDESK_LEGAL[slug];
  const gaps = legalPlaceholders(doc);
  return (
    <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="border-b border-black/10 pb-8">
        <h1 className="text-[34px] font-normal leading-tight tracking-[-0.01em] text-[#101010] sm:text-[44px]">{doc.title}</h1>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-black/60">
          <span>Last updated: {doc.lastUpdated}</span>
          <Link href={`${BASE}/${doc.sibling.slug}`} className="text-[#0D3349] underline underline-offset-2">
            Read the {doc.sibling.label}
          </Link>
        </p>
      </header>
      {/* Loud outside production, invisible on the real site, like the main legal pages. */}
      {gaps.length > 0 && appEnv() !== "production" && (
        <div className="mt-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Draft. Not reviewed by a lawyer. Still to fill in: {gaps.join(", ")}</p>
          <p className="mt-1 text-xs text-amber-700">This warning is not shown in production.</p>
        </div>
      )}
      {doc.sections.map((s) => (
        <section key={s.h} className="mt-10">
          <h2 className="text-[22px] font-medium leading-[30px] text-[#0D3349]">{s.h}</h2>
          <p className="mt-3 text-[17px] leading-[28px] text-[#101010]/85">{s.p}</p>
        </section>
      ))}
    </div>
  );
}
