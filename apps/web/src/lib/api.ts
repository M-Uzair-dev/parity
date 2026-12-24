import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Currency, Terms } from "@/pricing";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T = void>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && { body: form ? body : JSON.stringify(body) }),
      headers:
        body !== undefined && !form
          ? { "content-type": "application/json" }
          : {},
    });
  } catch {
    throw new ApiError(
      "Parity cannot be reached. Check your connection and try again.",
      0,
    );
  }
  const data: unknown = await res.json().catch(() => null);
  if (res.ok) return data as T;
  if (res.status === 401 && !path.startsWith("/auth/"))
    location.assign("/sign-in");
  const said = (data as { message?: unknown } | null)?.message;
  throw new ApiError(
    res.status === 413
      ? "This file is larger than 10 MB"
      : res.status < 500 && typeof said === "string"
        ? said
        : "Something went wrong on our side. Try again in a moment.",
    res.status,
  );
}

/** Loads a record, and keeps asking while the server is still working on it. */
export const useLoad = <T>(
  path: string,
  busy: (data: T) => boolean = () => false,
) =>
  useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: () => api<T>("GET", path),
    refetchInterval: (q) => (q.state.data && busy(q.state.data) ? 1200 : false),
    retry: (n, e) => n < 2 && (e.status === 0 || e.status >= 500),
  });

/** Runs a change, then refreshes whatever is on screen. */
export function useAction<A = void, R = unknown>(
  run: (arg: A) => Promise<R>,
  done?: (result: R) => void,
) {
  const client = useQueryClient();
  return useMutation<R, ApiError, A>({
    mutationFn: run,
    onSuccess: async (result) => {
      done?.(result);
      await client.invalidateQueries();
    },
  });
}

export type User = {
  id: string;
  name: string;
  email: string | null;
  isGuest: boolean;
};
export type ContractStatus = "reading" | "needs_review" | "active" | "failed";
export type BillStatus = "checking" | "needs_labels" | "ready" | "failed";
export type DisputeStatus =
  | "drafting"
  | "draft_ready"
  | "waiting_for_vendor"
  | "reviewing_reply"
  | "waiting_for_credit"
  | "closed";
export type Reason =
  | "wrong_price"
  | "wrong_quantity"
  | "duplicate"
  | "no_contract_basis"
  | "cannot_check";

export type ContractRow = {
  id: string;
  status: ContractStatus;
  createdAt: string;
  vendor: {
    id: string;
    name: string;
    billColumns: Record<string, string>;
    orderColumns: Record<string, string>;
  };
  _count: { rules: number; bills: number };
  files: { name: string; kind: string; error: string | null }[];
};
export type RuleRow = {
  id: string;
  fileId: string | null;
  charge: string;
  name: string;
  terms: Terms | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  sourceQuote: string;
  page: number;
  status: "ready" | "needs_answer" | "unsupported";
  problem: string | null;
  question: { text: string; options: { label: string; terms: Terms }[] } | null;
  answer: string | null;
  edited: boolean;
};
export type ContractDetail = {
  id: string;
  status: ContractStatus;
  currency: Currency;
  vendor: { id: string; name: string };
  rules: RuleRow[];
  files: {
    id: string;
    name: string;
    kind: "base" | "amendment";
    status: string;
    error: string | null;
    createdAt: string;
  }[];
};

export type BillRow = {
  id: string;
  number: string;
  date: string;
  status: BillStatus;
  error: string | null;
  billed: number;
  overcharged: number;
  needsReview: number;
  vendor: { name: string };
  contract: { currency: Currency };
  dispute: { id: string; status: DisputeStatus; recovered: number } | null;
};
export type BillDetail = {
  id: string;
  number: string;
  date: string;
  status: BillStatus;
  error: string | null;
  fileName: string;
  ordersName: string | null;
  vendor: string;
  currency: Currency;
  contractId: string;
  contractReady: boolean;
  billed: number;
  overcharged: number;
  undercharged: number;
  needsReview: number;
  lines: number;
  over: number;
  credits: { count: number; total: number };
  reasons: {
    reason: Reason;
    title: string;
    count: number;
    difference: number | null;
  }[];
  dispute: { id: string; status: DisputeStatus } | null;
  services: { charge: string; name: string }[];
  labels: {
    label: string;
    count: number;
    total: number;
    suggestion: string | null;
  }[];
};
export type LineRow = {
  id: string;
  position: number;
  label: string;
  orderId: string | null;
  serviceDate: string | null;
  quantity: number;
  total: number;
  finding: {
    id: string;
    reason: Reason;
    title: string;
    expected: number | null;
    difference: number | null;
    calculation: string;
    excluded: boolean;
  } | null;
  rule: {
    name: string;
    quote: string;
    page: number;
    fileId: string | null;
    terms: Terms | null;
  } | null;
};
export type LinePage = { total: number; pages: number; rows: LineRow[] };

export type DisputeRow = {
  id: string;
  status: DisputeStatus;
  agreed: number | null;
  recovered: number;
  sentAt: string | null;
  remindAt: string | null;
  createdAt: string;
  bill: {
    number: string;
    overcharged: number;
    vendor: { name: string };
    contract: { currency: Currency };
  };
};
export type DisputeDetail = {
  id: string;
  status: DisputeStatus;
  agreed: number | null;
  recovered: number;
  sentAt: string | null;
  remindAt: string | null;
  closedAt: string | null;
  error: string | null;
  total: number;
  unknown: string[];
  proposal: { findingIds: string[]; amount?: number; note?: string } | null;
  bill: {
    id: string;
    number: string;
    vendor: string;
    currency: Currency;
    contractId: string;
  };
  groups: {
    number: number;
    charge: string;
    reason: Reason;
    findingIds: string[];
    excluded: boolean;
    lines: number;
    billed: number;
    agreed: number | null;
    difference: number | null;
    rule: { terms: string; quote: string; page: number } | null;
    example?: string;
  }[];
  drafts: {
    id: string;
    source: "agent" | "rewrite" | "manual" | "template";
    subject: string;
    body: string;
    note: string | null;
    createdAt: string;
    attachments: { key: "evidence" | "bill" | "contract"; title: string }[];
  }[];
  messages: {
    id: string;
    kind: "sent" | "reply";
    body: string;
    createdAt: string;
    reading: {
      outcome: "accepted" | "partly_accepted" | "refused" | "question";
      amount: number | null;
      summary: string;
    } | null;
  }[];
  events: { id: string; text: string; createdAt: string }[];
};
export type Dashboard = {
  /** One for each currency, never added together. */
  totals: {
    currency: Currency;
    overcharged: number;
    billsChecked: number;
    recovered: number;
    open: number;
  }[];
  contracts: {
    id: string;
    status: ContractStatus;
    questions: number;
    vendor: { name: string };
  }[];
  bills: (Omit<BillRow, "error" | "dispute"> & {
    dispute: { id: string; status: DisputeStatus } | null;
  })[];
  disputes: {
    id: string;
    status: DisputeStatus;
    agreed: number | null;
    recovered: number;
    remindAt: string | null;
    bill: {
      id: string;
      number: string;
      overcharged: number;
      vendor: { name: string };
      contract: { currency: Currency };
    };
  }[];
  events: {
    id: string;
    text: string;
    href: string | null;
    createdAt: string;
  }[];
};
