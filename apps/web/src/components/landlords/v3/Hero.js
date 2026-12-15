/*
 * /landlords hero. Layout follows a two-column product hero: breadcrumb
 * eyebrow, two-line headline, one line, an inline address bar, a trust row,
 * and a rounded photo with two floating UI cards.
 *
 * The address bar is a plain GET form to /landlords#get-listed, so it works
 * without JavaScript; LeadForm reads ?address= on mount and prefills it.
 */
import Image from "next/image";
import Link from "next/link";
import { CONTACT } from "@/components/landlords/content";
import {
  CheckIcon,
  HeroBackdrop,
  InquiryCard,
  PinIcon,
  StatusCard,
} from "@/components/landlords/v3/HeroParts";

// Fixed trust row. The live student numbers appear once, in Pricing, so the
// hero no longer reads stats.
const TRUST = ["Free to list", "No subscription", "Non-exclusive"];

export default function Hero() {
  return (
    <section id="hero" className="relative isolate overflow-hidden">
      <HeroBackdrop />

      <div className="relative mx-auto w-full max-w-[1280px] px-5 pb-16 pt-10 sm:px-8 sm:pt-16 lg:px-10 lg:pb-14 lg:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-12">
          {/* Left: copy and capture */}
          <div className="max-w-[680px]">
            <nav aria-label="Breadcrumb" className="mb-5 sm:mb-6">
              <ol className="flex items-center text-[14px] font-medium leading-[18px] text-black/70">
                <li className="border-r border-black/25 pr-3">
                  <Link
                    href="/"
                    className="transition-colors duration-300 [@media(hover:hover)]:hover:text-[#E82027]"
                  >
                    Home
                  </Link>
                </li>
                <li className="pl-3" aria-current="page">
                  For landlords near WashU
                </li>
              </ol>
            </nav>

            <h1 className="text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-[50px] lg:text-[52px] xl:text-[56px]">
              <span className="sm:block sm:whitespace-nowrap">Rent to WashU students.</span>{" "}
              <span className="text-[#E82027] sm:block sm:whitespace-nowrap">Pay only when one signs.</span>
            </h1>

            <p className="mt-5 max-w-[34rem] text-[18px] leading-[1.5] text-black/70 sm:text-[20px]">
              We build your listing for free. Students message you.
            </p>

            <form action="/landlords#get-listed" method="get" className="mt-8 sm:mt-9">
              <div className="flex flex-col gap-2.5 sm:h-14 sm:flex-row sm:gap-0 sm:rounded-[10px] sm:bg-white sm:shadow-[0_10px_30px_-12px_rgba(120,20,24,0.22)] sm:ring-1 sm:ring-black/[0.06]">
                <label htmlFor="hero-address" className="sr-only">
                  Property address
                </label>
                <div className="flex h-14 items-center gap-3 rounded-[10px] bg-white pl-4 pr-3 shadow-[0_10px_30px_-12px_rgba(120,20,24,0.22)] ring-1 ring-black/[0.06] sm:h-full sm:flex-1 sm:rounded-none sm:rounded-l-[10px] sm:bg-transparent sm:shadow-none sm:ring-0">
                  <PinIcon className="h-5 w-5 shrink-0 text-black/50" />
                  <input
                    id="hero-address"
                    name="address"
                    type="text"
                    required
                    autoComplete="street-address"
                    placeholder="Property address"
                    className="h-full w-full min-w-0 bg-transparent text-[16px] text-[#0A0A0A] placeholder:text-black/60 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="h-14 shrink-0 rounded-[10px] bg-[#E82027] px-6 text-[16px] font-bold text-white transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E82027] sm:h-full sm:rounded-none sm:rounded-r-[10px] sm:px-7 [@media(hover:hover)]:hover:bg-[#C0181E]"
                >
                  Get listed free
                </button>
              </div>
            </form>

            <p className="mt-3.5 text-[14px] text-black/70">
              <a
                href={CONTACT.calendly}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline decoration-black/25 underline-offset-4 transition-colors duration-300 [@media(hover:hover)]:hover:text-[#E82027] [@media(hover:hover)]:hover:decoration-[#E82027]"
              >
                or book a call
              </a>
            </p>

            <ul className="mt-8 grid grid-cols-1 gap-2 sm:mt-10 sm:flex sm:flex-wrap sm:gap-x-6 sm:gap-y-3">
              {TRUST.map((t) => (
                <li key={t} className="flex items-center gap-2 text-[15px] font-semibold text-[#0A0A0A]">
                  <CheckIcon className="h-[18px] w-[18px] shrink-0 text-[#E82027]" />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          {/* Right: photo with floating cards */}
          <figure className="mx-auto w-full max-w-[420px] sm:px-10 lg:mr-0 lg:px-0">
            <div className="relative">
              <div className="relative ml-auto aspect-[4/5] w-full overflow-hidden rounded-[20px] bg-[#F7F7F7] shadow-[0_24px_60px_-24px_rgba(10,10,10,0.35)] sm:max-w-[345px]">
                <Image
                  src="/landlords/hero-landlord.jpg"
                  alt="A property owner holding a phone outside a red-brick apartment building"
                  fill
                  priority
                  sizes="(min-width: 640px) 345px, 100vw"
                  className="object-cover object-[55%_center]"
                />
              </div>

              <InquiryCard className="relative -mt-16 ml-4 w-[240px] sm:absolute sm:left-0 sm:top-[6%] sm:ml-0 sm:mt-0 sm:w-[232px] lg:-left-[64px] lg:top-[12%]" />
              <StatusCard className="relative ml-auto mr-2 mt-3 w-[230px] sm:absolute sm:bottom-[9%] sm:right-0 sm:mr-0 sm:mt-0 sm:w-[212px] lg:-right-12 lg:w-[240px]" />
            </div>

            <figcaption className="mt-3 text-right text-[12px] text-black/60">
              Example inquiry. Names are illustrative.
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
