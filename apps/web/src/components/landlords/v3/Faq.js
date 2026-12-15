import { CONTACT, FAQ } from "@/components/landlords/content";
import FaqItem from "@/components/landlords/v3/FaqParts";

// FAQ, ported from Guesty's FAQ block: small uppercase label and a big headline
// with one accent phrase in a sticky left column, hairline rows with plus icons
// on the right. Shares the page's 1200px wrapper and h2 type scale.
export default function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="bg-white px-5 pb-20 pt-16 sm:px-8 lg:pb-16 lg:pt-16">
      <div className="mx-auto max-w-[1200px] lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-16">
        <div className="lg:sticky lg:top-28">
          <p className="mb-3.5 text-sm font-semibold uppercase tracking-[0.08em] text-[#C0181E] lg:mb-2.5 lg:text-lg lg:leading-[26px]">
            {FAQ.label}
          </p>
          <h2
            id="faq-title"
            className="text-balance text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] lg:text-[56px]"
          >
            Questions? <span className="text-[#E82027]">Answered.</span>
          </h2>
          <p className="mt-6 hidden text-lg text-black/70 lg:block">
            Something else?{" "}
            <a
              href={CONTACT.smsHref}
              className="font-semibold text-[#0A0A0A] underline decoration-[#E82027] decoration-2 underline-offset-4 [@media(hover:hover)]:hover:text-[#C0181E]"
            >
              Text {CONTACT.phoneDisplay}
            </a>
          </p>
        </div>

        <div className="mt-10 border-t border-black/20 lg:mt-0">
          {FAQ.items.map((item, i) => (
            <FaqItem key={item.q} index={i} q={item.q} a={item.a} />
          ))}
        </div>

        <p className="mt-8 text-base text-black/70 lg:hidden">
          Something else?{" "}
          <a
            href={CONTACT.smsHref}
            className="font-semibold text-[#0A0A0A] underline decoration-[#E82027] decoration-2 underline-offset-4 [@media(hover:hover)]:hover:text-[#C0181E]"
          >
            Text {CONTACT.phoneDisplay}
          </a>
        </p>
      </div>
    </section>
  );
}
