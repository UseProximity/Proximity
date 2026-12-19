import { FAQ } from "@/components/landlords/content";
import FaqItem from "@/components/landlords/v3/FaqParts";
import Reveal from "@/components/landlords/v3/Reveal";

// FAQ, ported from Guesty's FAQ block: small uppercase label and a big headline
// with one accent phrase in a sticky left column, hairline rows with plus icons
// on the right. Shares the page's 1200px wrapper and h2 type scale.
export default function Faq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="bg-white px-5 pb-20 pt-8 sm:px-8 lg:pb-16 lg:pt-12"
    >
      <div className="mx-auto max-w-[var(--lp-max,1200px)] lg:grid lg:grid-cols-[var(--lp-faq,360px)_minmax(0,1fr)] lg:items-start lg:gap-16">
        <Reveal className="lg:sticky lg:top-28">
          <p className="mb-3.5 text-sm font-semibold uppercase tracking-[0.08em] text-[#C0181E] lg:mb-2.5 lg:text-lg lg:leading-[26px]">
            {FAQ.label}
          </p>
          <h2
            id="faq-title"
            className="text-balance text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] lg:text-[length:var(--lp-h2,56px)]"
          >
            Questions? <span className="text-[#E82027]">Answered.</span>
          </h2>
        </Reveal>

        <Reveal delay={120} className="mt-10 border-t border-black/20 lg:mt-0">
          {FAQ.items.map((item, i) => (
            <FaqItem key={item.q} index={i} q={item.q} a={item.a} />
          ))}
        </Reveal>
      </div>
    </section>
  );
}
