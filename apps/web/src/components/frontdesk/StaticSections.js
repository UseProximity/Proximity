/*
 * The Front Desk page sections that need no interaction: hero, AI modes, leasing,
 * the assistant, business phone, signs (hover is pure CSS) and pricing.
 * Layouts follow the internal reference kit, recolored to Front Desk.
 */
import Image from "next/image";
import {
  ASSISTANT_SECTION,
  BASE,
  HERO,
  LEASING,
  MODES,
  PHONE,
  PRICING,
  SIGNS,
} from "./content";
import { Check, Heading, Label, PillButton, Section } from "./ui";

function Shot({ image, className = "", priority = false }) {
  return (
    <Image
      src={image.src}
      width={image.width}
      height={image.height}
      alt=""
      priority={priority}
      className={`h-auto w-full ${className}`}
    />
  );
}

export function Hero() {
  return (
    <section className="px-5 pb-10 pt-14 sm:px-8 md:pt-20">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col items-center text-center">
        <ul className="mb-7 flex flex-wrap justify-center gap-2">
          {HERO.tags.map((t) => (
            <li key={t} className="rounded border border-[#0D3349]/60 px-2.5 py-1 text-base text-[#0D3349]">
              {t}
            </li>
          ))}
        </ul>
        <h1 className="text-[38px] font-normal leading-[1.15] tracking-[-0.01em] text-[#101010] md:text-[56px] md:leading-[1.2]">
          {HERO.title}
        </h1>
        <p className="mt-6 max-w-[780px] text-[17px] leading-[26px] text-[#101010] md:text-[22px] md:leading-[30px]">
          {HERO.body}
        </p>
        <PillButton href={`${BASE}#waitlist`} size="lg" className="mt-9">
          {HERO.cta}
        </PillButton>
      </div>
      <div className="mx-auto mt-12 w-full max-w-[1312px] overflow-hidden rounded-2xl bg-gradient-to-b from-[#EEF3F5] to-[#FDECEC] px-6 pt-10 md:px-16 md:pt-16">
        <Shot image={HERO.image} priority className="mx-auto max-w-[640px]" />
      </div>
    </section>
  );
}

export function AiModes() {
  return (
    <Section id="modes">
      <div className="max-w-[820px]">
        <Heading>{MODES.title}</Heading>
        <p className="mt-4 text-[17px] leading-[26px] text-[#101010]">{MODES.body}</p>
      </div>
      <div className="mt-12 grid gap-8 md:grid-cols-3">
        {MODES.cards.map((c) => (
          <article key={c.name}>
            <div className={`flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl p-8 ${c.tone}`}>
              <Shot image={c.image} className="rounded-lg shadow-xl" />
            </div>
            <p className="mt-6 text-xs font-medium uppercase tracking-[0.08em] text-[#EF4444]">{c.name}</p>
            <h3 className="mt-2 text-2xl font-normal leading-tight text-[#101010]">{c.title}</h3>
            <p className="mt-3 text-[17px] leading-[26px] text-[#101010]/80">{c.body}</p>
          </article>
        ))}
      </div>
      <ul className="mt-12 grid gap-4 md:grid-cols-2">
        {MODES.extras.map((e) => (
          <li key={e.title} className="flex items-start gap-4 rounded-2xl border border-black/10 p-6">
            <Check className="mt-1 text-[#EF4444]" />
            <div>
              <p className="text-lg text-[#101010]">
                {e.title}
                {e.soon && (
                  <span className="ml-2 rounded-full bg-[#E6EEF2] px-2.5 py-0.5 align-middle text-xs font-medium text-[#0D3349]">
                    Soon
                  </span>
                )}
              </p>
              <p className="mt-1 text-[15px] text-[#101010]/70">{e.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ImageCard({ card, tone = "bg-[#EEF3F5]" }) {
  return (
    <article>
      <div className={`overflow-hidden rounded-2xl ${card.tone || tone}`}>
        <Shot image={card.image} />
      </div>
      <h3 className="mt-6 text-2xl font-normal leading-tight text-[#101010]">{card.title}</h3>
      <p className="mt-3 text-[17px] leading-[26px] text-[#101010]/80">{card.body}</p>
    </article>
  );
}

export function Leasing() {
  return (
    <Section id="leasing" className="bg-[#F4F6F7]">
      <div className="mx-auto max-w-[820px] text-center">
        <Heading>{LEASING.title}</Heading>
        <p className="mt-4 text-[17px] leading-[26px] text-[#101010]">{LEASING.body}</p>
        <PillButton href={`${BASE}#waitlist`} className="mt-8">
          Join the waitlist
        </PillButton>
      </div>
      <div className="mt-14 grid gap-x-10 gap-y-16 md:grid-cols-2">
        {LEASING.cards.map((c) => (
          <ImageCard key={c.title} card={c} />
        ))}
      </div>
    </Section>
  );
}

export function AssistantSection() {
  const a = ASSISTANT_SECTION;
  return (
    <Section id="assistant">
      <div className="grid items-center gap-10 overflow-hidden rounded-2xl bg-[#0D3349] p-8 text-white md:grid-cols-2 md:p-16">
        <div>
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.08em] text-white/70">{a.label}</p>
          <h2 className="text-[34px] font-normal leading-[1.15] md:text-[48px]">{a.title}</h2>
          <p className="mt-5 max-w-md text-[17px] leading-[26px] text-white/85">{a.body}</p>
          <PillButton href={`${BASE}#waitlist`} className="mt-8">
            Join the waitlist
          </PillButton>
        </div>
        <Shot image={a.image} className="rounded-xl" />
      </div>

      <div className="mt-16 grid gap-x-10 gap-y-16 md:grid-cols-2">
        {a.cards.map((c) => (
          <ImageCard key={c.title} card={c} tone="bg-[#FDECEC]" />
        ))}
      </div>

      <div className="mt-16 grid items-center gap-10 rounded-2xl bg-[#F4F6F7] p-8 md:grid-cols-2 md:p-16">
        <div>
          <Label>{a.control.label}</Label>
          <Heading as="h3">{a.control.title}</Heading>
          <ul className="mt-8 space-y-5">
            {a.control.points.map((p) => (
              <li key={p} className="flex items-start gap-4 text-lg leading-7 text-[#101010]">
                <span className="mt-1 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#EF4444] text-white">
                  <Check className="h-3.5 w-3.5" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <Shot image={a.control.image} className="rounded-xl" />
      </div>
    </Section>
  );
}

export function BusinessPhone() {
  return (
    <Section id="phone" className="bg-[#F4F6F7]">
      <div className="max-w-[820px]">
        <Label>Business phone</Label>
        <Heading>{PHONE.title}</Heading>
        <p className="mt-4 text-[17px] leading-[26px] text-[#101010]">{PHONE.body}</p>
      </div>
      <div className="mt-12 grid gap-8 md:grid-cols-3">
        {PHONE.cards.map((c) => (
          <ImageCard key={c.title} card={c} tone="bg-white" />
        ))}
      </div>
    </Section>
  );
}

const SIGN_LOOKS = {
  teal: "bg-[#0D3349] text-[#E6EEF2]",
  red: "bg-[#EF4444] text-white",
  blush: "bg-[#F9D5D5] text-[#0D3349]",
  photo: "text-white",
};

// Hovering (or focusing) a card swaps in the answer. On touch screens the answer
// shows under the sign instead, because nothing may be hover-only.
export function Signs() {
  return (
    <Section id="signs">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <Label>{SIGNS.label}</Label>
          <Heading>{SIGNS.title}</Heading>
        </div>
        <PillButton href={`${BASE}#waitlist`}>{SIGNS.cta}</PillButton>
      </div>
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {SIGNS.cards.map((c) => (
          <article
            key={c.sign}
            tabIndex={0}
            className={`group relative min-h-[332px] overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${SIGN_LOOKS[c.look]}`}
          >
            {c.photo && (
              <>
                <Image src={c.photo} alt="" fill sizes="(min-width:1024px) 33vw, 100vw" className="object-cover" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/45 to-transparent" />
              </>
            )}
            <div className="relative flex h-full min-h-[332px] flex-col justify-between p-6">
              <h3 className="max-w-[300px] text-[22px] font-normal leading-[30px]">{c.sign}</h3>
              <svg aria-hidden viewBox="0 0 32 32" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="16" cy="16" r="14" />
                <path d="M10 16.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="absolute inset-0 flex flex-col bg-[#F4F6F7] text-[#101010] opacity-0 transition-opacity duration-300 group-focus:opacity-100 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:none)]:relative [@media(hover:none)]:opacity-100">
              <div className="flex h-[55%] items-center justify-center bg-[#0D3349] p-6 [@media(hover:none)]:hidden">
                <Image src={c.hover} alt="" width={456} height={224} className="max-h-full w-auto rounded-md" />
              </div>
              <div className="p-5">
                <p className="text-lg font-medium">{c.title}</p>
                <p className="mt-1 text-[15px] leading-6 text-[#101010]/80">{c.body}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </Section>
  );
}

export function Pricing() {
  return (
    <Section id="pricing" className="bg-[#F4F6F7]">
      <div className="text-center">
        <Heading>{PRICING.title}</Heading>
        <p className="mt-3 text-[17px] leading-[26px] text-[#101010]">{PRICING.body}</p>
      </div>
      <div className="mx-auto mt-12 grid max-w-[1100px] gap-6 md:grid-cols-3">
        {PRICING.plans.map((p) => (
          <article key={p.name} className="flex flex-col overflow-hidden rounded-lg bg-white">
            <div className={`h-1.5 ${p.bar}`} />
            <div className="flex flex-1 flex-col p-7">
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-[#0D3349]/70">
                {p.name}
              </p>
              <h3 className="mt-2 min-h-[56px] text-[22px] font-normal leading-7 text-[#0D3349]">{p.who}</h3>
              <p className="mt-5 flex items-baseline gap-1 text-[#101010]">
                <span className="text-[40px] font-medium leading-none">{p.price}</span>
                <span className="text-base text-black/60">{p.per}</span>
              </p>
              <PillButton href={`${BASE}#waitlist`} look={p.featured ? "primary" : "soft"} className="mt-6 w-full">
                {p.cta}
              </PillButton>
              <p className="mt-7 text-[15px] font-medium text-[#101010]">Includes:</p>
              <ul className="mt-3 space-y-2.5">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-[15px] leading-6 text-[#101010]/85">
                    <Check className="mt-1 text-[#0D3349]" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
      <p className="mx-auto mt-8 max-w-[720px] text-center text-sm text-black/60">{PRICING.note}</p>
    </Section>
  );
}
