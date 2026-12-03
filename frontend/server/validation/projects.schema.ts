import { z } from "zod";
import { INSTALLMENTS } from "~/lib/projectFinancialEnums";
import { DEFAULT_PAGE_LIMIT } from "~/lib/pagination";

export const createProjectSchema = z.object({
  contractNumber: z.string().nullable().optional(),
  prScNumber: z.string().min(1),
  poNumber: z.string().min(1),
  poDate: z.string(),
  deliveryDate: z.string().nullable().optional(),
  komDate: z.string().nullable().optional(),

  projectName: z.string().min(3),

  subTotal: z.number().optional(),
  discount: z.number().optional(),
  vatRate: z.number().optional(),

  pm: z.string().optional(),
  status: z.enum(["active", "closed", "cancelled"]).optional(),

  clientId: z.string().uuid().optional().nullable(),
  progressStageCodes: z.array(z.string().min(1)).min(1).optional(),
});

export const updateProjectSchema = createProjectSchema.partial();

/** Query untuk `GET /api/projects/export` (search + status + pagination, sama seperti list). */
export const projectsExportQueryZ = z.object({
  search: z.string().max(500).optional(),
  status: z.enum(["active", "closed", "cancelled"]).optional(),
  installment: z.enum(INSTALLMENTS).optional(),
  regionId: z.string().uuid().optional(),
  subRegionId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(500).optional().default(DEFAULT_PAGE_LIMIT),
});
