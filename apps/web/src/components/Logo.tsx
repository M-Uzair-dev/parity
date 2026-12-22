/** Two arches that lean on each other: the bill and the contract. */
export function Mark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="80 66 760 474" className={className} fill="currentColor" aria-hidden>
      <path d="M85 535V390C85 232 188 120 300 98c70-13 130 12 172 64l223 373H582C530 455 470 355 410 355c-30 0-45 20-45 50v130h-92V390c0-70 42-107 112-107 40 0 70 15 97 45-42-60-72-138-127-156-95 18-180 108-180 218v145z" />
      <path d="M366 91c34-15 64-19 99-19 205 0 370 138 370 318v145h-90V390c0-120-115-230-275-238-24-34-60-55-104-61z" />
    </svg>
  );
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <a href="#top" className="inline-flex items-center gap-3 rounded-lg" aria-label="Parity, back to the top">
      <Mark className={className} />
      <span className="text-2xl font-semibold tracking-tight">Parity</span>
    </a>
  );
}
