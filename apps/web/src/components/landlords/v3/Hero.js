/*
 * /landlords hero: breadcrumb, two-line headline, the monthly student number,
 * one "Get listed free" button, and a photo with two floating UI cards.
 * 1,700+ monthly students is Ben's figure (2026-12-17); campus chips below it.
 */
import Image from "next/image";
import Link from "next/link";
import GetListed from "@/components/landlords/v3/GetListed";
import { HeroBackdrop, InquiryCard, StatusCard } from "@/components/landlords/v3/HeroParts";

// SLU treated as live (Ben, 2026-12-18). Grad, med and PhD students are covered in the FAQ.
const CAMPUSES = ["WashU", "WashU Medicine", "SLU", "SLU Medicine"];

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
                  For landlords
                </li>
              </ol>
            </nav>

            <h1 className="text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-[50px] lg:text-[52px] xl:text-[56px]">
              <span className="block">
                Rent to WashU <br className="hidden sm:block" />
                and SLU students.
              </span>{" "}
              <span className="block text-[#E82027] lg:whitespace-nowrap">Pay only when one signs.</span>
            </h1>

            <p className="mt-5 max-w-[40rem] text-[18px] leading-[1.5] text-black/70 sm:text-[20px]">
              <strong className="font-bold text-[#0A0A0A]">1,700+ students</strong> search Proximity every month.
              Free to list.
            </p>

            <ul aria-label="Campuses" className="mt-5 flex flex-wrap gap-2">
              {CAMPUSES.map((c) => (
                <li key={c} className="rounded-full bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#0A0A0A] ring-1 ring-black/[0.08]">
                  {c}
                </li>
              ))}
            </ul>

            <GetListed className="mt-8 w-full sm:mt-10 sm:w-auto" />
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
