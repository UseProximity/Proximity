/*
 * The /landlords page sections. Server components; the form and the FAQ
 * accordion are the only client pieces. All wording is in ./content.js and the
 * product graphics are in ./Visuals.js.
 *
 * Layout: a centered headline over one big product graphic, three illustrated
 * steps, one number, two feature rows, FAQ, form. Light backgrounds only; red
 * is used for the pricing band and the final call to action (Ben 2026-12-14).
 * Only the h1 and the final title get the red accent word.
 */
import Image from "next/image";
import { marketingFee } from "@/lib/landlords/fee";
import { CONTACT, FEATURES, FINAL, HERO, LEGAL, MONEY, STATS_LABELS, STEPS } from "./content";
import LeadForm from "./LeadForm";
import { HeroVisual, LeadsVisual, ProxyVisual, StepAddress, StepInbox, StepListing } from "./Visuals";
import { Accent, Check, Heading, Label, NumberBox, PANEL, PillButton, Section } from "./ui";

const usd = (n) => `$${n.toLocaleString("en-US")}`;

export function Hero() {
  return (
    <section className="px-5 pb-6 pt-10 sm:px-8 md:pt-14">
      <div className="mx-auto w-full max-w-6xl text-center">
        <ul className="flex flex-wrap justify-center gap-1 sm:gap-1.5">
          {HERO.chips.map((c) => (
            <li key={c} className="rounded-full bg-[#FDECEC] px-2.5 py-1 text-[11.5px] font-semibold text-[#C0181E] sm:px-3 sm:text-[13px]">
              {c}
            </li>
          ))}
        </ul>
        <Heading
          as="h1"
          className="mx-auto mt-6 max-w-4xl text-[44px] leading-[1.02] md:text-[76px] md:tracking-[-0.035em]"
        >
          {HERO.title[0]}
          <Accent>{HERO.title[1]}</Accent>
          {HERO.title[2]}
        </Heading>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-black/65 md:text-xl">{HERO.body}</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <PillButton href="#get-listed" size="lg" className="w-full max-w-xs sm:w-auto">
            {HERO.cta}
          </PillButton>
          <PillButton href={CONTACT.calendly} external look="outline" size="lg" className="w-full max-w-xs sm:w-auto">
            {HERO.secondary}
          </PillButton>
        </div>
      </div>
      <figure className="mx-auto mt-10 w-full max-w-6xl">
        <div aria-hidden className="overflow-hidden rounded-[28px] bg-[#FDECEC]">
          <HeroVisual />
        </div>
        <figcaption className="mt-3 text-center text-xs text-black/60">Example listing and messages.</figcaption>
      </figure>
    </section>
  );
}

const STAT_FLOORS = { listings: 50, reviews: 100, conversations: 100 };
const STAT_COLS = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

export function StatsStrip({ stats }) {
  // A small number undersells; show each count only once it is impressive.
  const items = Object.entries(STAT_FLOORS)
    .map(([key, floor]) => [key, stats?.[key], floor])
    .filter(([, n, floor]) => typeof n === "number" && n >= floor);
  if (!items.length) return null;
  return (
    <section className="px-5 pt-8 sm:px-8">
      <dl className={`mx-auto grid w-full max-w-4xl gap-4 ${STAT_COLS[items.length]} border-y border-black/10 py-8 text-center`}>
        {items.map(([key, n]) => (
          <div key={key} className="flex flex-col-reverse">
            <dt className="mt-1 text-[13px] text-black/60 md:text-sm">{STATS_LABELS[key]}</dt>
            <dd className="text-3xl font-extrabold tabular-nums text-[#0A0A0A] md:text-5xl">{n.toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const STEP_VISUALS = [StepAddress, StepListing, StepInbox];

export function HowItWorks() {
  return (
    <Section id="how-it-works">
      <Label>{STEPS.label}</Label>
      <Heading className="max-w-3xl">{STEPS.title}</Heading>
      <ol className="mt-12 grid gap-12 md:grid-cols-3 md:gap-6">
        {STEPS.items.map((s, i) => {
          const Visual = STEP_VISUALS[i];
          return (
            <li key={s.title}>
              <div aria-hidden className={`flex h-[300px] items-center justify-center px-6 ${PANEL}`}>
                <Visual />
              </div>
              <div className="mt-6 flex items-start gap-4">
                <NumberBox n={i + 1} className="h-9 w-9 text-sm" />
                <div>
                  <h3 className="text-xl font-bold text-[#0A0A0A]">{s.title}</h3>
                  <p className="mt-1.5 text-base leading-7 text-black/65">{s.body}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

export function TheMoney() {
  const fee = marketingFee(MONEY.rent, MONEY.months);
  return (
    <section id="pricing" className="scroll-mt-28 bg-[#E82027] px-5 py-14 sm:px-8 md:py-16">
      <div className="mx-auto w-full max-w-4xl rounded-3xl bg-white px-7 py-10 text-center md:px-14 md:py-14">
        <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-[#0A0A0A] md:text-[32px]">{MONEY.lead}</h2>
        <p className="mt-2 text-[88px] font-extrabold leading-none tracking-[-0.045em] text-[#E82027] md:text-[128px]">
          {usd(fee)}
        </p>
        <p className="mt-3 text-xl font-bold text-[#0A0A0A]">{MONEY.after}</p>
        <p className="mx-auto mt-4 max-w-lg text-base leading-7 text-black/65">{MONEY.agent}</p>
        <p className="mx-auto mt-8 max-w-2xl border-t border-black/10 pt-6 text-sm leading-6 text-black/60">{MONEY.tiers}</p>
      </div>
    </section>
  );
}

const FEATURE_VISUALS = { leads: LeadsVisual, proxy: ProxyVisual };

export function Features() {
  return (
    <Section>
      <div className="space-y-20">
        {FEATURES.map((f, i) => {
          const Visual = FEATURE_VISUALS[f.key];
          const flip = i % 2 === 1;
          return (
            <div key={f.key} className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
              <div className={flip ? "md:order-2" : ""}>
                <Label>{f.label}</Label>
                <Heading>{f.title}</Heading>
                <p className="mt-5 max-w-md text-[17px] leading-7 text-black/65">{f.body}</p>
                <ul className="mt-6 space-y-3">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-start gap-3 text-base text-[#0A0A0A]">
                      <Check className="mt-1 text-[#E82027]" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div aria-hidden className={`flex justify-center px-5 py-10 md:py-14 ${PANEL}`}>
                <Visual />
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

export function FinalCta() {
  return (
    <section id="get-listed" className="scroll-mt-28 bg-[#E82027] px-5 py-14 sm:px-8 md:py-20">
      <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-2 md:items-start md:gap-16">
        <div className="text-white md:sticky md:top-28 md:pt-6">
          <h2 className="text-[36px] font-extrabold leading-[1.05] tracking-[-0.02em] md:text-[52px]">{FINAL.title}</h2>
          <p className="mt-5 max-w-md text-lg leading-8 text-white/90">{FINAL.body}</p>
          <p className="mt-6 text-base text-white/90">
            Managing 25 or more units?{" "}
            <a href={CONTACT.calendly} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
              Book a call
            </a>
          </p>
          <p className="mt-2 text-base text-white/90">
            Or call or text{" "}
            <a href={CONTACT.phoneHref} className="font-semibold underline underline-offset-4">
              {CONTACT.phoneDisplay}
            </a>
          </p>
        </div>
        <div className="rounded-3xl bg-white p-6 md:p-8">
          <LeadForm idPrefix="final" />
        </div>
      </div>
    </section>
  );
}

export function LegalLine() {
  return (
    <section className="px-5 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-4 text-xs leading-5 text-black/60">
        <Image
          src="/assets/equal-housing-opportunity.png"
          alt="Equal Housing Opportunity"
          width={149}
          height={160}
          className="h-9 w-auto flex-none"
        />
        <p className="max-w-3xl">{LEGAL}</p>
      </div>
    </section>
  );
}
