/*
 * /landlords hero: breadcrumb, a two-line headline, one line naming the
 * schools and the monthly student number, one "Get listed free" button, and a
 * photo with two floating UI cards. Ben chose option A on 2026-12-17: short
 * headline, schools in the line below, no campus chips. 1,700+ monthly
 * students is Ben's figure. Grad, med and PhD students are covered in the FAQ.
 */
import Image from "next/image";
import Link from "next/link";
import GetListed from "@/components/landlords/v3/GetListed";
import { HeroBackdrop, InquiryCard, PhotoPanel, StatusCard } from "@/components/landlords/v3/HeroParts";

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

            <h1 className="text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-[50px] lg:text-[40px] xl:text-[52px]">
              <span className="block text-balance">Rent to St.&nbsp;Louis students.</span>{" "}
              <span className="block text-balance text-[#E82027]">Pay only when one signs.</span>
            </h1>

            <p className="mt-5 max-w-[40rem] text-[18px] leading-[1.5] text-black/70 sm:text-[20px]">
              <strong className="font-bold text-[#0A0A0A]">1,700+ WashU and SLU students</strong> search Proximity every
              month.
            </p>

            <GetListed className="mt-8 w-full sm:mt-10 sm:w-auto" />
          </div>

          {/* Right: photo with floating cards */}
          <figure className="mx-auto w-full max-w-[420px] sm:px-10 lg:mr-0 lg:px-0">
            <div className="relative">
              <PhotoPanel />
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

          </figure>
        </div>
      </div>
    </section>
  );
}
