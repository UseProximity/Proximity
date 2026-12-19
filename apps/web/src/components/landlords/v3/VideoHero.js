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
      <div className="relative mx-auto w-full max-w-[var(--lp-max,1200px)] px-5 2xl:group-data-[wide]/lp:grid 2xl:group-data-[wide]/lp:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] 2xl:group-data-[wide]/lp:items-center 2xl:group-data-[wide]/lp:gap-16 2xl:group-data-[wide]/lp:px-0 pb-12 pt-10 sm:px-8 sm:pt-14 lg:px-10 lg:pb-16 lg:pt-14">
        <div className="mx-auto max-w-[820px] lg:max-w-none text-center 2xl:group-data-[wide]/lp:mx-0 2xl:group-data-[wide]/lp:max-w-none 2xl:group-data-[wide]/lp:text-left">
          <h1 className="text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#0A0A0A] sm:text-[52px] lg:text-[length:var(--lp-h1,60px)] 2xl:group-data-[wide]/lp:text-[length:var(--lp-h1-side,60px)]">
            <span className="block text-balance">
              Rent to St.&nbsp;Louis students.
            </span>{" "}
            <span className="block text-balance text-[#E82027]">
              Pay only when one signs.
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-[40rem] 2xl:group-data-[wide]/lp:mx-0 text-[18px] leading-[1.5] text-black/70 sm:text-[20px]">
            <strong className="font-bold text-[#0A0A0A]">
              1,700+ WashU and SLU students
            </strong>{" "}
            search Proximity every month.
          </p>
          <GetListed className="mt-8 w-full sm:w-auto" />
        </div>

        <div className="relative mx-auto mt-12 max-w-[var(--lp-video,840px)] lg:mt-14 2xl:group-data-[wide]/lp:mx-0 2xl:group-data-[wide]/lp:mt-0 2xl:group-data-[wide]/lp:w-full 2xl:group-data-[wide]/lp:max-w-none">
          {video}
        </div>
      </div>
    </section>
  );
}
