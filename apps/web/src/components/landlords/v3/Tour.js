/*
 * /landlords product tour. Port of Guesty's "core features" tabbed block:
 * eyebrow + headline, a row of tabs, and a big panel on a tinted canvas that
 * swaps per tab. One job: show the two products a landlord gets, the listing
 * students see and the dashboard the landlord sees. Proxy and inquiries live
 * in Leads. Tabs and motion live in TourParts.js (client); the mocks below are
 * drawn in Tailwind and rendered here on the server.
 *
 * Listing details, the review and the numbers are examples and the caption
 * under the canvas says so.
 */
import Image from "next/image";
import TourTabs from "@/components/landlords/v3/TourParts";

/* Shared with the other /landlords mocks: one radius, one ring, one badge. */
const CARD =
  "rounded-[14px] bg-white ring-1 ring-black/[0.06] shadow-[0_30px_60px_-24px_rgba(192,24,30,0.28),0_2px_6px_rgba(10,10,10,0.05)]";
const FLOAT =
  "rounded-[14px] bg-white ring-1 ring-black/[0.06] shadow-[0_18px_40px_-12px_rgba(10,10,10,0.22)]";
const BADGE = "rounded-full bg-[#FDECEC] px-2 py-0.5 text-[11px] font-bold text-[#C0181E]";

function Dots() {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      <span className="h-2 w-2 rounded-full bg-black/10" />
      <span className="h-2 w-2 rounded-full bg-black/10" />
      <span className="h-2 w-2 rounded-full bg-black/10" />
    </div>
  );
}

function Chrome({ title, right }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-2.5">
      <Dots />
      <span className="truncate text-[11px] font-semibold text-black/60">{title}</span>
      <span className="text-[11px] font-semibold text-black/60">{right}</span>
    </div>
  );
}

function Pin() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <path
        fill="currentColor"
        d="M9.5 2.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM7 5h2l2 3-1 .6L8.6 6.8 8.3 9l2 2.2V15H9v-3.2L7.6 10.4 6.6 15H5.3l1.3-6.2-.9.9V12H4.5V9.2L7 5Z"
      />
    </svg>
  );
}

function Star() {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" aria-hidden="true">
      <path
        fill="currentColor"
        d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8L10 1.8Z"
      />
    </svg>
  );
}

/* 01: how students see a listing. Same card language as the Leads unit card:
   photo first, "Your unit" chip, price badge, blush pills. */
function ListingMock() {
  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      <div className={`${CARD} overflow-hidden`}>
        <Chrome title="useproximity.org/listing" right="Save" />
        <div className="grid grid-cols-3 gap-1 p-1">
          <div className="relative col-span-2 aspect-[4/3] overflow-hidden rounded-l-[10px]">
            <Image
              src="/landlords/building.jpg"
              alt="Red-brick apartment building"
              fill
              sizes="(min-width: 1024px) 360px, 60vw"
              className="object-cover"
            />
            <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#0A0A0A]">
              Your unit
            </span>
            <span className="absolute bottom-2.5 right-2.5 rounded-full bg-white px-2.5 py-1 text-[13px] font-extrabold tracking-tight text-[#0A0A0A] shadow-[0_6px_16px_-6px_rgba(10,10,10,0.35)]">
              $1,950<span className="text-[11px] font-semibold text-black/60">/mo</span>
            </span>
          </div>
          <div className="relative overflow-hidden rounded-r-[10px]">
            <Image
              src="/landlords/living-room.jpg"
              alt="Bright living room with brick walls"
              fill
              sizes="(min-width: 1024px) 180px, 30vw"
              className="object-cover"
            />
            <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white">
              +14 photos
            </span>
          </div>
        </div>
        <div className="px-4 pb-4 pt-3 sm:px-5">
          <p className="truncate text-[15px] font-extrabold tracking-[-0.01em] text-[#0A0A0A] sm:text-[17px]">
            Sunny 3BR near campus
          </p>
          <p className="text-[12px] text-black/60">3 bed · 2 bath · Available Aug</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className={`${BADGE} inline-flex items-center gap-1`}>
              <Pin /> 9 min walk
            </span>
            <span className={`${BADGE} inline-flex items-center gap-1`}>
              <Star /> 4.8 · 12 student reviews
            </span>
            <span className={`${BADGE} hidden sm:inline-flex`}>Semester lease OK</span>
          </div>
        </div>
      </div>

      {/* Floating review card, overlapping like the reference stacked UI. Hidden on phones, where it would cover the photo; the review pill carries it. */}
      <div className={`${FLOAT} absolute hidden sm:-left-8 sm:block sm:top-[46%] sm:w-[250px] sm:p-3.5 lg:-left-10`}>
        <div className="flex items-center gap-1 text-[#E82027]" aria-label="5 out of 5 stars">
          <Star />
          <Star />
          <Star />
          <Star />
          <Star />
        </div>
        <p className="mt-2 text-[12px] font-medium leading-[1.45] text-[#0A0A0A]">
          &ldquo;Quiet street, fast repairs. Would sign again.&rdquo;
        </p>
        <p className="mt-2 text-[11px] text-black/60">Student review · WashU</p>
      </div>
    </div>
  );
}

/* 02: landlord dashboard counts. */
function DashboardMock() {
  const bars = [34, 46, 40, 58, 52, 70, 64, 88];
  const kpis = [
    { k: "Views", v: "1,284", d: "+18%" },
    { k: "Messages", v: "37", d: "+6" },
    { k: "Tour requests", v: "9", d: "+3" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-[600px] pt-10 sm:pt-6">
      <div className={`${CARD} overflow-hidden`}>
        <Chrome title="Dashboard" right="Last 8 weeks" />
        <div className="p-3 sm:p-4">
          <div className="grid grid-cols-3 gap-2">
            {kpis.map((x) => (
              <div key={x.k} className="rounded-[10px] bg-[#F7F7F7] p-2.5 sm:p-3">
                <p className="truncate text-[10.5px] font-semibold text-black/60 sm:text-[11px]">{x.k}</p>
                <p className="mt-1 text-[20px] font-extrabold leading-none tracking-[-0.02em] text-[#0A0A0A] sm:text-[26px]">
                  {x.v}
                </p>
                <p className={`${BADGE} mt-1.5 inline-block`}>{x.d}</p>
              </div>
            ))}
          </div>
          <div className="mt-2 rounded-[10px] border border-black/[0.06] p-3">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-bold text-[#0A0A0A]">Weekly views</p>
              <p className="text-[11px] text-black/60">8 weeks</p>
            </div>
            <div className="mt-3 flex h-[96px] items-end gap-1.5 sm:h-[110px] sm:gap-2" aria-hidden="true">
              {bars.map((h, i) => (
                <span
                  key={i}
                  className={`flex-1 rounded-t-md ${i === bars.length - 1 ? "bg-[#E82027]" : "bg-[#F5C5C5]"}`}
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
          </div>
          <ul className="mt-2 divide-y divide-black/[0.06] rounded-[10px] border border-black/[0.06]">
            {[
              { n: "Sunny 3BR near campus", v: "612", q: "19" },
              { n: "Studio with bay windows", v: "418", q: "11" },
            ].map((r) => (
              <li key={r.n} className="flex items-center gap-3 px-3 py-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#E82027]" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[#0A0A0A]">{r.n}</span>
                <span className="text-[11px] text-black/60">{r.v} views</span>
                <span className="hidden text-[11px] text-black/60 sm:inline">{r.q} messages</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={`${FLOAT} absolute left-2 top-0 flex items-center gap-2.5 py-2.5 pl-3 pr-4 sm:-left-8 sm:-top-5`}>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E82027] text-white" aria-hidden="true">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5">
            <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </span>
        <div>
          <p className="text-[12px] font-bold text-[#0A0A0A]">Tour request</p>
          <p className="text-[11px] text-black/60">Sat · 2:00 PM</p>
        </div>
      </div>
    </div>
  );
}

const TABS = [
  {
    id: "listing",
    label: "Your listing",
    title: "What students see.",
    line: "Photos, walk time and student reviews. Up front.",
    mock: <ListingMock />,
  },
  {
    id: "dashboard",
    label: "Dashboard",
    title: "What you see.",
    line: "Views and messages, per listing.",
    mock: <DashboardMock />,
  },
];

export default function Tour() {
  return (
    <section id="tour" aria-labelledby="tour-heading" className="bg-white pt-16 lg:pt-24">
      <div className="mb-10 px-[5%] lg:mb-14">
        <div className="mx-auto w-full max-w-[1200px]">
          <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E] lg:text-[14px]">
            The product
          </p>
          <h2
            id="tour-heading"
            className="mt-3 text-[38px] font-extrabold leading-[1.02] tracking-[-0.035em] text-[#0A0A0A] lg:mt-2.5 lg:text-[60px]"
          >
            What students see. <span className="text-[#E82027]">What you see.</span>
          </h2>
        </div>
      </div>

      <TourTabs tabs={TABS} caption="Example listing, review and numbers, for illustration." />
    </section>
  );
}
