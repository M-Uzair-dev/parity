/** A P with an equals sign inside it. */
export const MARK =
  "M358 323H660C795 323 899 412 899 540S795 751 660 751H514V919H358ZM514 455V516H762V455ZM514 559V620H762V559Z";

export function Logo({ href = "#top" }: { href?: string }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-3 rounded-lg"
      aria-label={
        href === "#top" ? "Parity, back to the top" : "Parity, home page"
      }
    >
      <svg
        viewBox="358 323 541 596"
        className="h-9 w-auto"
        fill="currentColor"
        fillRule="evenodd"
        aria-hidden
      >
        <path d={MARK} />
      </svg>
      <span className="text-[1.625rem] font-semibold tracking-tight">
        Parity
      </span>
    </a>
  );
}
