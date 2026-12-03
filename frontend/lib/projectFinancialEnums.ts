/** Shared by server validation and client (bulk upload) so the allowed values never drift. */
export const FINANCIAL_STATUSES = ["draft", "issued", "approved", "paid", "cancelled"] as const;
export type FinancialStatus = (typeof FINANCIAL_STATUSES)[number];

export const INSTALLMENTS = ["1st", "2nd", "3rd", "Final"] as const;
export type Installment = (typeof INSTALLMENTS)[number];

/** Rows per bulk create request (DynamoDB transaction stays well under its 100-item cap). */
export const PROJECT_FINANCIAL_BULK_MAX_ROWS = 50;
