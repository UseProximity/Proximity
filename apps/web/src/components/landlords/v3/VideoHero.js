/*
 * /landlords hero since 2026-12-18 (Ben picked "plan 2"): headline, one line
 * naming the schools and the monthly student number, one "Get listed free"
 * button, and the video sales letter right under them. The earlier photo hero
 * (photo, Maya P. and Proxy cards, pink logo panel) is kept in Hero.js for reuse.
 */
import GetListed from "@/components/landlords/v3/GetListed";
import VideoPlaceholder from "@/components/landlords/v3/VideoPlaceholder";

export default function VideoHero({ video = <VideoPlaceholder /> }) {
  return (
    <section id="hero" className="relative isolate overflow-hidden bg-white">
      <div className="relative mx-auto w-full max-w-[1200px] px-5 pb-12 pt-10 sm:px-8 sm:pt-14 lg:px-10 lg:pb-16 lg:pt-14">
        <div className="mx-auto max-w-[820px] text-center">
          <h1 className="text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-[52px] lg:text-[60px]">
            <span className="block text-balance">Rent to St.&nbsp;Louis students.</span>{" "}
            <span className="block text-balance text-[#E82027]">Pay only when one signs.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-[40rem] text-[18px] leading-[1.5] text-black/70 sm:text-[20px]">
            <strong className="font-bold text-[#0A0A0A]">1,700+ WashU and SLU students</strong> search Proximity every
            month.
          </p>
          <GetListed className="mt-8 w-full sm:w-auto" />
        </div>

        <div className="relative mx-auto mt-12 max-w-[840px] lg:mt-14">
          {video}
        </div>
      </div>
    </section>
  );
}
