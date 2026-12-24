"use client";

import { Bars, Bolt, Shield } from "@/components/icons";
import { DomGlass } from "@/glass/DomGlass";

const LINKS = [
  { href: "#how", label: "How it works", Icon: Bolt },
  { href: "#evidence", label: "Evidence", Icon: Shield },
  { href: "#accuracy", label: "Accuracy", Icon: Bars },
];

/** The page runs behind this bar, so its glass is frosted enough to read the labels over black text. */
export function Nav() {
  return (
    <nav
      aria-label="Main"
      className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2"
    >
      <DomGlass frost>
        <ul className="flex h-15 items-center px-3 sm:px-4">
          {LINKS.map(({ href, label, Icon }) => (
            <li key={href}>
              <a
                href={href}
                className="flex h-11 items-center gap-2 rounded-full px-3 text-[15px] font-medium whitespace-nowrap sm:px-4.5"
              >
                <Icon className="size-5 max-sm:hidden" />
                {label}
              </a>
            </li>
          ))}
        </ul>
      </DomGlass>
    </nav>
  );
}
