/*
 * The pill button used by the landlord lead form. Adapted from the
 * Front Desk pages, recolored to the Proximity brand (red #E82027, black, white,
 * bold Inter headlines).
 */
import Link from "next/link";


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
