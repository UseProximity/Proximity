/*
 * The /landlords page sections. Server components; the form, calculator and
 * FAQ accordion are the only client pieces. All wording is in ./content.js.
 */
import Image from "next/image";
import {
  CALENDAR,
  COMPARE,
  CONTACT,
  FINAL,
  HERO,
  IN_SHORT,
  LEADS,
  LEGAL,
  MATH,
  STATS_LABELS,
  STEPS,
  UPDATED,
  WHAT_WE_DO,
} from "./content";
import LeadForm from "./LeadForm";
import FeeCalculator from "./FeeCalculator";
import { Accent, Badge, Check, Cross, Heading, Label, NumberBox, PillButton, Section } from "./ui";

function Title({ parts, className = "" }) {
  return (
    <Heading className={className}>
      {parts[0]}
      <Accent>{parts[1]}</Accent>
      {parts[2]}
    </Heading>
  );
}

function ContactLine({ dark = false }) {
  const muted = dark ? "text-white/70" : "text-black/60";
  const link = dark ? "text-white" : "text-[#0A0A0A]";
  return (
    <p className={`text-sm ${muted}`}>
      Rather talk?{" "}
      <a href={CONTACT.smsHref} className={`font-semibold underline-offset-4 hover:underline ${link}`}>
        Call or text {CONTACT.phoneDisplay}
      </a>{" "}
      or{" "}
      <a
        href={CONTACT.calendly}
        target="_blank"
        rel="noopener noreferrer"
        className={`font-semibold underline-offset-4 hover:underline ${link}`}
      >
        book a 30 minute call
      </a>
      .
    </p>
  );
}

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-[#0A0A0A] px-5 pb-16 pt-12 text-white sm:px-8 md:pb-24 md:pt-20">
      <div className="mx-auto grid w-full max-w-6xl items-start gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div>
          <Badge>{HERO.badge}</Badge>
          <h1 className="mt-6 text-[40px] font-extrabold uppercase leading-[0.98] tracking-[-0.02em] md:text-[64px]">
            Rent to WashU students. <span className="text-[#E82027]">Pay nothing until one signs.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-white/80">{HERO.body}</p>
          <ul className="mt-8 flex flex-wrap gap-3">
            {HERO.chips.map((c) => (
              <li
                key={c}
                className="flex items-center gap-2 rounded-full border border-white/25 px-4 py-2 text-sm font-semibold"
              >
                <Check className="text-[#E82027]" />
                {c}
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <ContactLine dark />
          </div>
        </div>
        <div id="get-listed" className="scroll-mt-28 rounded-3xl bg-white p-6 text-[#0A0A0A] shadow-xl md:p-8">
          <p className="text-2xl font-extrabold">{HERO.formTitle}</p>
          <p className="mb-6 mt-2 text-sm leading-6 text-black/60">{HERO.formBody}</p>
          <LeadForm idPrefix="hero" />
        </div>
      </div>
    </section>
  );
}

export function StatsStrip({ stats }) {
  const items = [
    ["listings", stats.listings],
    ["landlords", stats.landlords],
    ["reviews", stats.reviews],
    ["conversations", stats.conversations],
  ].filter(([, n]) => typeof n === "number" && n > 0);
  if (!items.length) return null;
  return (
    <section className="border-b border-black/10 bg-white px-5 py-10 sm:px-8">
      <dl className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-8 md:grid-cols-4">
        {items.map(([key, n]) => (
          <div key={key}>
            <dt className="sr-only">{STATS_LABELS[key]}</dt>
            <dd>
              <p className="text-4xl font-extrabold tabular-nums text-[#0A0A0A] md:text-5xl">{n.toLocaleString("en-US")}</p>
              <p className="mt-1 text-sm leading-5 text-black/60">{STATS_LABELS[key]}</p>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function InShort() {
  return (
    <Section className="bg-white !pb-0">
      <div className="max-w-3xl border-l-4 border-[#E82027] pl-6">
        <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-[#E82027]">{IN_SHORT.title}</h2>
        <p className="mt-3 text-lg leading-8 text-[#0A0A0A]">{IN_SHORT.body}</p>
        <p className="mt-3 text-xs text-black/45">Updated {UPDATED}</p>
      </div>
    </Section>
  );
}

export function TheMath() {
  return (
    <Section id="cost" className="bg-[#F7F5F5]">
      <Label>{MATH.label}</Label>
      <Title parts={MATH.title} className="max-w-3xl" />
      <p className="mb-10 mt-5 max-w-2xl text-lg leading-8 text-black/70">{MATH.body}</p>
      <FeeCalculator />
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          ["10 months or longer", "25% of one month", "$300 minimum"],
          ["5 to 10 months", "20% of one month", "$240 minimum"],
          ["Under 5 months", "15% of one month", "$180 minimum"],
        ].map(([lease, rate, min]) => (
          <div key={lease} className="rounded-2xl bg-white p-5 ring-1 ring-black/5">
            <p className="text-sm font-semibold text-black/60">{lease}</p>
            <p className="mt-1 text-xl font-extrabold text-[#0A0A0A]">{rate}</p>
            <p className="text-sm text-black/60">{min}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 max-w-3xl text-xs leading-5 text-black/50">
        No fee on renewals. No monthly fee. {MATH.footnote}
      </p>
    </Section>
  );
}

export function HowItWorks() {
  return (
    <Section id="how-it-works" className="bg-white">
      <Label>{STEPS.label}</Label>
      <Title parts={STEPS.title} className="max-w-3xl" />
      <ol className="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
        {STEPS.items.map((step, i) => (
          <li key={step.title} className="flex flex-col gap-4">
            <NumberBox n={i + 1} />
            <h3 className="text-xl font-extrabold text-[#0A0A0A]">{step.title}</h3>
            <p className="text-base leading-7 text-black/70">{step.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function StudentMessageCard() {
  const c = LEADS.card;
  return (
    <figure className="rounded-3xl bg-[#0A0A0A] p-6 text-white md:p-8">
      <figcaption className="text-xs font-bold uppercase tracking-[0.12em] text-white/50">{c.caption}</figcaption>
      <div className="mt-6 rounded-2xl bg-white p-5 text-[#0A0A0A]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E82027] text-sm font-extrabold text-white">
            JL
          </span>
          <div>
            <p className="font-bold">{c.from}</p>
            <p className="text-sm text-black/55">{c.school}</p>
          </div>
        </div>
        <p className="mt-4 text-[15px] leading-6">{c.message}</p>
        <p className="mt-4 rounded-lg bg-black/[0.04] px-3 py-2 text-sm text-black/60">About: {c.unit}</p>
      </div>
      <p className="mt-4 flex items-center gap-2 text-sm text-white/75">
        <Check className="text-[#E82027]" />
        {c.proxy}
      </p>
      <p className="mt-2 text-xs text-white/40">Example message. Names changed.</p>
    </figure>
  );
}

export function LeadQuality() {
  return (
    <Section id="leads" className="bg-[#F7F5F5]">
      <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <Label>{LEADS.label}</Label>
          <Title parts={LEADS.title} />
          <p className="mt-5 max-w-xl text-lg leading-8 text-black/70">{LEADS.body}</p>
          <ul className="mt-10 space-y-7">
            {LEADS.points.map((p, i) => (
              <li key={p.title} className="flex gap-4">
                <NumberBox n={i + 1} />
                <div>
                  <h3 className="text-lg font-extrabold text-[#0A0A0A]">{p.title}</h3>
                  <p className="mt-1 text-base leading-7 text-black/70">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <StudentMessageCard />
      </div>
    </Section>
  );
}

export function Compare() {
  return (
    <Section id="compare" className="bg-white">
      <Label>{COMPARE.label}</Label>
      <Title parts={COMPARE.title} className="max-w-3xl" />
      <p className="mt-5 max-w-2xl text-lg leading-8 text-black/70">{COMPARE.body}</p>
      <div className="mt-10 overflow-x-auto rounded-2xl ring-1 ring-black/10">
        <table className="w-full min-w-[760px] border-collapse text-left text-[15px]">
          <caption className="sr-only">
            Cost of listing a rental near WashU: Proximity, WashU&apos;s off-campus housing site, student listing sites and a St. Louis leasing agent
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-[18%] bg-[#F7F5F5] p-4 text-xs font-bold uppercase tracking-[0.08em] text-black/50">
                <span className="sr-only">Feature</span>
              </th>
              {COMPARE.columns.map((col, i) => (
                <th
                  key={col}
                  scope="col"
                  className={`p-4 text-sm font-extrabold ${i === 0 ? "bg-[#E82027] text-white" : "bg-[#F7F5F5] text-[#0A0A0A]"}`}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARE.rows.map((row) => (
              <tr key={row.label} className="border-t border-black/10">
                <th scope="row" className="p-4 text-sm font-bold text-[#0A0A0A]">
                  {row.label}
                </th>
                {row.cells.map((cell, i) => (
                  <td key={i} className={`p-4 align-top ${i === 0 ? "bg-[#E82027]/[0.06] font-semibold text-[#0A0A0A]" : "text-black/70"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 max-w-3xl text-xs leading-5 text-black/50">{COMPARE.footnote}</p>
    </Section>
  );
}

export function Calendar() {
  return (
    <Section id="when" className="bg-[#0A0A0A] text-white">
      <Label>{CALENDAR.label}</Label>
      <Heading className="max-w-3xl !text-white">
        {CALENDAR.title[0]}
        <Accent>{CALENDAR.title[1]}</Accent>
        {CALENDAR.title[2]}
      </Heading>
      <p className="mt-5 max-w-2xl text-lg leading-8 text-white/75">{CALENDAR.body}</p>
      <ol className="mt-10 grid gap-4 md:grid-cols-4">
        {CALENDAR.months.map((m) => (
          <li
            key={m.name}
            className={`rounded-2xl p-5 ${m.peak ? "bg-[#E82027] text-white" : "bg-white/[0.06] text-white"}`}
          >
            <p className="text-lg font-extrabold">{m.name}</p>
            <p className={`mt-2 text-sm leading-6 ${m.peak ? "text-white" : "text-white/70"}`}>{m.text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-10">
        <PillButton href="#get-listed" size="lg">
          Get listed for this signing season
        </PillButton>
      </div>
    </Section>
  );
}

export function WhatWeDo() {
  return (
    <Section id="what-we-do" className="bg-white">
      <Label>{WHAT_WE_DO.label}</Label>
      <Title parts={WHAT_WE_DO.title} className="max-w-3xl" />
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl bg-[#F7F5F5] p-6 md:p-8">
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">We do</h3>
          <ul className="mt-5 space-y-3">
            {WHAT_WE_DO.do.map((t) => (
              <li key={t} className="flex gap-3 text-base leading-7 text-black/80">
                <Check className="mt-1.5 text-[#E82027]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-[#F7F5F5] p-6 md:p-8">
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">We don&apos;t</h3>
          <ul className="mt-5 space-y-3">
            {WHAT_WE_DO.dont.map((t) => (
              <li key={t} className="flex gap-3 text-base leading-7 text-black/80">
                <Cross className="mt-1.5 text-black/40" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

export function FinalCta() {
  return (
    <section className="bg-[#E82027] px-5 py-16 text-white sm:px-8 md:py-24">
      <div className="mx-auto grid w-full max-w-6xl items-start gap-10 lg:grid-cols-2">
        <div>
          <h2 className="text-[36px] font-extrabold uppercase leading-[1] tracking-[-0.02em] md:text-[52px]">{FINAL.title}</h2>
          <p className="mt-5 max-w-lg text-lg leading-8 text-white/90">{FINAL.body}</p>
          <div className="mt-8">
            <ContactLine dark />
          </div>
        </div>
        <div className="rounded-3xl bg-white p-6 text-[#0A0A0A] md:p-8">
          <LeadForm idPrefix="final" />
        </div>
      </div>
    </section>
  );
}

export function LegalLine() {
  return (
    <section className="bg-white px-5 py-10 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 text-xs leading-5 text-black/55 md:flex-row md:items-center">
        <Image
          src="/assets/equal-housing-opportunity.png"
          alt="Equal Housing Opportunity"
          width={149}
          height={160}
          className="h-10 w-auto flex-none"
        />
        <p className="max-w-3xl">{LEGAL}</p>
      </div>
    </section>
  );
}
