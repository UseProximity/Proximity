/*
 * Small shared pieces for the Front Desk pages: the pill button, the section
 * wrapper and headings. Front Desk has its own look (teal #0D3349, red #EF4444,
 * large calm type), separate from the student marketplace.
 */
import Link from "next/link";

export const TEAL = "#0D3349";

const BUTTON_LOOKS = {
  primary: "bg-[#EF4444] text-white hover:bg-[#DC2626]",
  dark: "bg-[#0D3349] text-white hover:bg-[#0A2838]",
  soft: "bg-[#E6EEF2] text-[#0D3349] hover:bg-[#D6E3EA]",
  light: "bg-white text-[#0D3349] hover:bg-[#F1F5F7]",
  ghost: "text-[#0D3349] underline-offset-4 hover:underline px-0",
};

function Arrow() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 10"
      className="h-2.5 w-0 opacity-0 transition-all duration-300 group-hover:ml-2 group-hover:w-4 group-hover:opacity-100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M0 5h14M10 1l4 4-4 4" />
    </svg>
  );
}

export function PillButton({ href, children, look = "primary", size = "md", className = "", ...rest }) {
  const sizes = { sm: "h-10 px-5 text-sm", md: "h-12 px-7 text-base", lg: "h-14 px-10 text-[17px]" };
  const classes = `group inline-flex items-center justify-center rounded-full font-medium transition-colors duration-300 ${sizes[size]} ${BUTTON_LOOKS[look]} ${className}`;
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
    <section id={id} className={`scroll-mt-20 px-5 py-16 sm:px-8 md:py-24 ${className}`}>
      <div className={`mx-auto w-full max-w-[1312px] ${inner}`}>{children}</div>
    </section>
  );
}

export function Label({ children, className = "" }) {
  return (
    <p className={`mb-3 text-xs font-medium uppercase tracking-[0.08em] text-[#0D3349]/70 ${className}`}>
      {children}
    </p>
  );
}

// Section headline in the reference style: large, regular weight, tight tracking.
export function Heading({ as: Tag = "h2", children, className = "" }) {
  return (
    <Tag
      className={`text-[32px] font-normal leading-[1.15] tracking-[-0.01em] text-[#101010] md:text-[44px] ${className}`}
    >
      {children}
    </Tag>
  );
}

// The accent word inside a headline (the reference uses an italic serif here).
export function Accent({ children }) {
  return <em className="font-serif italic text-[#EF4444]">{children}</em>;
}

export function Check({ className = "" }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 flex-none ${className}`} fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
