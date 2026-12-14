/*
 * Shared pieces for the landlord pages (/landlords): the pill button, the
 * section wrapper, headings, the red number box and the badge. Adapted from the
 * Front Desk pages, recolored to the Proximity brand (red #E82027, black, white,
 * bold Inter headlines).
 */
import Link from "next/link";

// One neutral panel and one card style for every graphic on the page.
export const PANEL = "rounded-3xl bg-[#F7F7F7]";
export const CARD = "rounded-2xl bg-white ring-1 ring-black/5 shadow-[0_16px_40px_-20px_rgba(10,10,10,0.3)]";

const BUTTON_LOOKS = {
  primary: "bg-[#E82027] text-white [@media(hover:hover)]:hover:bg-[#C0181E]",
  outline: "border border-[#0A0A0A] text-[#0A0A0A] [@media(hover:hover)]:hover:bg-[#0A0A0A] [@media(hover:hover)]:hover:text-white",
};

function Arrow() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 10"
      className="h-2.5 w-0 opacity-0 transition-all duration-300 motion-reduce:transition-none [@media(hover:hover)]:group-hover:ml-2 [@media(hover:hover)]:group-hover:w-4 [@media(hover:hover)]:group-hover:opacity-100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M0 5h14M10 1l4 4-4 4" />
    </svg>
  );
}

export function PillButton({ href, children, look = "primary", size = "md", className = "", external = false, ...rest }) {
  const sizes = { sm: "h-10 px-5 text-sm", md: "h-12 px-7 text-base", lg: "h-14 px-9 text-[17px]" };
  const classes = `group inline-flex items-center justify-center rounded-full font-semibold transition-colors duration-300 ${sizes[size]} ${BUTTON_LOOKS[look]} ${className}`;
  if (href && external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes} {...rest}>
        <span>{children}</span>
        <Arrow />
      </a>
    );
  }
  if (href) {
    return (
      <Link href={href} className={classes} {...rest}>
        <span>{children}</span>
        <Arrow />
      </Link>
    );
  }
  return (
    <button className={classes} {...rest}>
      <span>{children}</span>
      <Arrow />
    </button>
  );
}

export function Section({ id, className = "", inner = "", children }) {
  return (
    <section id={id} className={`scroll-mt-28 px-5 py-14 sm:px-8 md:py-20 ${className}`}>
      <div className={`mx-auto w-full max-w-6xl ${inner}`}>{children}</div>
    </section>
  );
}

export function Label({ children, className = "" }) {
  return <p className={`mb-3 text-xs font-bold uppercase tracking-[0.12em] text-[#E82027] ${className}`}>{children}</p>;
}

export function Heading({ as: Tag = "h2", children, className = "" }) {
  return (
    <Tag className={`text-[32px] font-extrabold leading-[1.05] tracking-[-0.02em] text-[#0A0A0A] md:text-[46px] ${className}`}>
      {children}
    </Tag>
  );
}

export function Accent({ children }) {
  return <span className="text-[#E82027]">{children}</span>;
}

export function NumberBox({ n, className = "" }) {
  return (
    <span
      aria-hidden
      className={`inline-flex h-11 w-11 flex-none items-center justify-center rounded-md bg-[#E82027] text-base font-extrabold tabular-nums text-white ${className}`}
    >
      {String(n).padStart(2, "0")}
    </span>
  );
}


export function Check({ className = "" }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 flex-none ${className}`} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
