import { FINANCIAL_STATUSES, INSTALLMENTS, type FinancialStatus } from "~/lib/projectFinancialEnums";

/** Pure Excel-row helpers for project financial bulk upload (no Vue / IO). */
export type BulkFlow = "in" | "out";
export type BulkRow = Record<string, unknown>;

type FlowFields = {
  party: "partnerId" | "clientId";
  installment: "partnerInstallment" | "clientInstallment";
  required: readonly string[];
  numbers: readonly string[];
  texts: readonly string[];
  dates: readonly string[];
  /** Columns only shown in the template to help humans (ignored on upload). */
  hints: readonly string[];
};

const COMMON_TEXTS = ["bastNumber", "note"] as const;
const COMMON_DATES = ["bastDate"] as const;

export const BULK_FIELDS: Record<BulkFlow, FlowFields> = {
  in: {
    party: "partnerId",
    installment: "partnerInstallment",
    required: ["qtyPartner", "unitPricePartner"],
    numbers: ["qtyPartner", "unitPricePartner", "pph", "taxIn", "partnerInstallmentPercent"],
    texts: ["poNumberPartner", "invoiceNumberPartner", "fpNumberPartner"],
    dates: ["poDatePartner", "invoiceDatePartner", "fpDatePartner"],
    hints: ["siteName", "materialName"],
  },
  out: {
    party: "clientId",
    installment: "clientInstallment",
    required: ["qtyClient", "unitPriceClient"],
    numbers: ["qtyClient", "unitPriceClient", "taxOut", "clientInstallmentPercent"],
    texts: ["poNumberClient", "invoiceNumberClient", "fpNumberClient", "paidNumber"],
    dates: ["poDateClient", "invoiceDateClient", "fpDateClient", "paidDate"],
    hints: [],
  },
};

/** Template column order: ids, hints, numbers, installment, doc pairs, status. */
export const bulkHeaders = (flow: BulkFlow): string[] => {
  const f = BULK_FIELDS[flow];
  const docPairs = f.texts.flatMap((text, i) => [text, f.dates[i]!]);
  const [qty, price, ...taxes] = f.numbers.filter((n) => !n.endsWith("Percent"));
  return [
    "projectId", "projectDetailId", f.party, ...f.hints, qty!, price!, ...taxes,
    f.installment, `${f.installment}Percent`, ...docPairs,
    "bastNumber", "bastDate", "status", "stage", "note",
  ];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTALLMENT_ALIASES: Record<string, string> = {
  "1": "1st", first: "1st", "2": "2nd", second: "2nd", "3": "3rd", third: "3rd", last: "Final",
  ...Object.fromEntries(INSTALLMENTS.map((value) => [value.toLowerCase(), value])),
};

export const bulkText = (value: unknown) => String(value ?? "").trim() || null;

/** Excel serial, Date, dd/mm/yyyy or pass-through text -> yyyy-mm-dd. */
export const bulkDate = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000);
    if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  const text = bulkText(value);
  const match = text?.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s.*)?$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : text;
};

/** Accepts 1.234,5 / 1,234.5 / 1.234 (id thousands) / plain numbers. */
export const bulkNumber = (value: unknown) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").replace(/\s/g, "");
  if (!text) return null;
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  const normalized =
    lastComma >= 0 && lastDot >= 0
      ? lastComma > lastDot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "")
      : lastComma >= 0 ? text.replace(",", ".")
      : /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, "") : text;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
};

export const bulkStatus = (value: unknown) => bulkText(value)?.toLowerCase() || "draft";

export const bulkInstallment = (value: unknown) => {
  const text = bulkText(value);
  return text ? INSTALLMENT_ALIASES[text.toLowerCase()] ?? text : null;
};

export const isBlankBulkRow = (row: BulkRow) =>
  Object.values(row).every((value) => bulkText(value) == null);

/** First problem in a row as a human message, or null when the row is valid. */
export const validateBulkRow = (row: BulkRow, flow: BulkFlow): string | null => {
  const f = BULK_FIELDS[flow];
  for (const key of ["projectId", "projectDetailId", f.party]) {
    const value = bulkText(row[key]);
    if (!value) return `${key} is empty`;
    if (!UUID_RE.test(value)) return `${key} "${value}" is not a valid ID (copy it from the reference sheet)`;
  }
  for (const key of f.required) {
    if (bulkNumber(row[key]) == null) return `${key} must be a number`;
  }
  const status = bulkStatus(row.status);
  if (!(FINANCIAL_STATUSES as readonly string[]).includes(status)) {
    return `status "${status}" must be one of ${FINANCIAL_STATUSES.join(", ")}`;
  }
  const installment = bulkInstallment(row[f.installment]);
  if (installment != null && !(INSTALLMENTS as readonly string[]).includes(installment)) {
    return `${f.installment} "${installment}" must be one of ${INSTALLMENTS.join(", ")}`;
  }
  const percent = bulkNumber(row[`${f.installment}Percent`]);
  if (percent != null && (percent < 0 || percent > 100)) return `${f.installment}Percent must be between 0 and 100`;
  if (installment != null && !(percent != null && percent > 0)) return `${f.installment}Percent must be greater than 0`;
  return null;
};

/** Maps a validated Excel row to the API payload. */
export const toBulkPayload = (row: BulkRow, flow: BulkFlow) => {
  const f = BULK_FIELDS[flow];
  const pick = <T>(keys: readonly string[], parse: (v: unknown) => T) =>
    Object.fromEntries(keys.map((key) => [key, parse(row[key])]));
  return {
    projectId: bulkText(row.projectId),
    projectDetailId: bulkText(row.projectDetailId),
    [f.party]: bulkText(row[f.party]),
    flowDirection: flow,
    status: bulkStatus(row.status) as FinancialStatus,
    stage: Math.max(1, Math.trunc(bulkNumber(row.stage) || 1)),
    [f.installment]: bulkInstallment(row[f.installment]),
    ...pick([...COMMON_TEXTS, ...f.texts], bulkText),
    ...pick([...COMMON_DATES, ...f.dates], bulkDate),
    ...pick(f.numbers, bulkNumber),
  };
};
