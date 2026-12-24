"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle,
  Close,
  FileText,
  Upload,
} from "@/components/icons";
import { DomGlass } from "@/glass/DomGlass";
import type { Tone } from "@/lib/words";
import { FileView } from "./FileView";

export function Heading({
  title,
  lead,
  back,
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-10 pb-8 lg:pt-14 lg:pb-10">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="link mb-3 inline-block text-[15px]">
            {back.label}
          </Link>
        )}
        <h1 className="text-[clamp(2rem,3.2vw,2.875rem)] leading-[1.08] font-medium tracking-[-0.035em]">
          {title}
        </h1>
        {lead && (
          <div className="mt-2.5 max-w-[44em] text-pretty text-[#3f395c]">
            {lead}
          </div>
        )}
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-3">{children}</div>
      )}
    </div>
  );
}

/** A glass card. For summaries and short lists; long tables and forms stay on paper. */
export const Glass = ({
  className = "",
  radius = 28,
  still,
  children,
}: {
  className?: string;
  radius?: number;
  still?: boolean;
  children: ReactNode;
}) => (
  <DomGlass shine tint radius={radius} still={still} className="min-w-0">
    <div className={className}>{children}</div>
  </DomGlass>
);

/** A glass button. The button or link inside brings the `btn btn-clear` classes. */
export const Clear = ({ children }: { children: ReactNode }) => (
  <DomGlass shine tint className="w-fit">
    {children}
  </DomGlass>
);

/** A glass tray that stays at the bottom of the window while the list moves behind it. On phones it ends the page. */
export const Tray = ({ children }: { children: ReactNode }) => (
  <div className="z-20 mx-auto sm:sticky sm:bottom-4 mt-2 w-fit max-w-full">
    <DomGlass shine radius={36}>
      <div className="flex flex-wrap items-center gap-2.5 p-3">{children}</div>
    </DomGlass>
  </div>
);

const TONES: Record<Tone, string> = {
  calm: "bg-[#e6e9f8] text-[#3b3572]",
  todo: "bg-review-wash text-[#6d4700]",
  over: "bg-over-wash text-[#a3101d]",
  good: "bg-match-wash text-[#0f5c38]",
};
export const Tag = ({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) => (
  <span
    className={`inline-block rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${TONES[tone]}`}
  >
    {children}
  </span>
);

export const Problem = ({ children }: { children: ReactNode }) =>
  children ? (
    <p
      role="alert"
      className="swap flex items-start gap-2.5 rounded-2xl bg-over-wash px-4 py-3 text-[15px] text-[#8d0f1a]"
    >
      <AlertCircle className="mt-0.5 size-5 shrink-0" />
      <span>{children}</span>
    </p>
  ) : null;

export function Working({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div role="status">
      <Glass className="p-8 sm:p-12">
        <h2 className="text-title">{title}</h2>
        {children && <p className="mt-2 max-w-[38em] text-soft">{children}</p>}
        <div className="working mt-7 max-w-md" />
      </Glass>
    </div>
  );
}

export function Loading({ error }: { error?: Error | null }) {
  return error ? (
    <div className="pt-14">
      <Problem>{error.message}</Problem>
    </div>
  ) : (
    <div role="status" aria-label="Loading" className="late pt-24">
      <div className="working mx-auto w-40" />
    </div>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Glass className="px-8 py-14 sm:px-14 sm:py-20">
      <h2 className="text-title">{title}</h2>
      <p className="mt-2 max-w-[34em] text-soft">{children}</p>
      {action && <div className="mt-7 flex flex-wrap gap-3">{action}</div>}
    </Glass>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string, hintId: string | undefined) => ReactNode;
}) {
  const id = useId(),
    hintId = hint ? `${id}h` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children(id, hintId)}
      {hint && (
        <p id={hintId} className="mt-1.5 text-sm text-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A file box that takes a click or a drop. A chosen file can be opened to see what is in it. */
export function FileBox({
  label,
  hint,
  accept,
  file,
  onFile,
  optional = false,
}: {
  label: string;
  hint: string;
  accept: string;
  file: File | null;
  onFile: (f: File | null) => void;
  optional?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null),
    id = useId(),
    [viewing, setViewing] = useState(false);
  return (
    <>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.currentTarget.dataset.over = "";
        }}
        onDragLeave={(e) => {
          delete e.currentTarget.dataset.over;
        }}
        onDrop={(e) => {
          e.preventDefault();
          delete e.currentTarget.dataset.over;
          const f = e.dataTransfer.files[0];
          if (f) onFile(f);
        }}
        className="relative flex min-h-28 items-center gap-4 rounded-[20px] border-[1.5px] border-dashed border-[#8f8bb0] bg-[#f7f8fd] group p-5 transition-[background-color,border-color,scale] duration-200 hover:border-[#6f69a3] hover:bg-[#f2f3fd] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 data-over:scale-[1.012] data-over:border-ink data-over:bg-[#ece9ff]"
      >
        <span
          key={file ? file.name : ""}
          className={`${file ? "pop max-sm:hidden" : "transition-transform duration-200 group-hover:-translate-y-0.5"} grid size-12 shrink-0 place-items-center rounded-full bg-paper shadow-[0_6px_16px_-6px_rgb(70_70_150/0.35)]`}
        >
          {file ? (
            <FileText className="size-6" />
          ) : (
            <Upload className="size-6" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <label
            htmlFor={id}
            className="font-medium after:absolute after:inset-0 after:cursor-pointer"
          >
            {label}
            {optional && !file && (
              <span className="font-normal text-soft"> (optional)</span>
            )}
          </label>
          <p className="truncate text-[15px] text-soft">
            {file ? file.name : hint}
          </p>
        </div>
        <input
          ref={input}
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
          }}
        />
        {file && (
          <button
            type="button"
            aria-label={`Open ${file.name}`}
            onClick={() => setViewing(true)}
            className="btn relative z-10 min-h-10! shrink-0 px-4! text-[15px]!"
          >
            Open
          </button>
        )}
        {file && (
          <button
            type="button"
            aria-label={`Remove ${file.name}`}
            onClick={() => {
              onFile(null);
              if (input.current) input.current.value = "";
            }}
            className="relative tap z-10 -ml-2 grid size-10 shrink-0 place-items-center rounded-full hover:bg-[#e6e6f5]"
          >
            <Close className="size-5" />
          </button>
        )}
      </div>
      <Dialog
        wide
        open={viewing && !!file}
        onClose={() => setViewing(false)}
        title={file?.name ?? label}
      >
        {file && <FileView file={file} />}
      </Dialog>
    </>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  wide = false,
  children,
}: {
  open: boolean;
  /** For documents and tables */ wide?: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  // The content stays until the window has faded out.
  const [kept, setKept] = useState(open),
    last = useRef(children);
  if (open) last.current = children;
  useEffect(() => {
    const d = ref.current!;
    if (open) {
      setKept(true);
      if (!d.open) d.showModal();
      return;
    }
    if (d.open) d.close();
    const timer = setTimeout(() => setKept(false), 220);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`${wide ? "w-[min(60rem,100%-2rem)]" : "w-[min(34rem,100%-2rem)]"} rounded-[28px] bg-paper p-0 text-ink`}
    >
      {(open || kept) && (
        <div inert={!open} className="p-6 sm:p-8">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 id={id} className="min-w-0 text-title wrap-anywhere">
              {title}
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="-mt-1.5 -mr-2 tap grid size-10 shrink-0 place-items-center rounded-full hover:bg-mist"
            >
              <Close className="size-5" />
            </button>
          </div>
          {open ? children : last.current}
        </div>
      )}
    </dialog>
  );
}

export function Confirm({
  open,
  title,
  children,
  action,
  busy,
  error,
  onClose,
  onYes,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  action: string;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onYes: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="text-soft">{children}</p>
      <div className="mt-4 empty:hidden">
        <Problem>{error}</Problem>
      </div>
      <div className="mt-7 flex flex-wrap gap-3">
        <button
          type="button"
          className="btn btn-ink"
          disabled={busy}
          onClick={onYes}
        >
          {action}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

export const Good = ({ children }: { children: ReactNode }) => (
  <p role="status" className="flex items-center gap-2 font-medium text-match">
    <CheckCircle className="size-5" />
    {children}
  </p>
);
