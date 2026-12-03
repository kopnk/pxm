import { z } from "zod";
import { INSTALLMENTS } from "~/lib/projectFinancialEnums";
import { DEFAULT_PAGE_LIMIT } from "~/lib/pagination";

export const createProjectDetailSchema = z.object({
  projectId: z.string().uuid(),

  cityKabId: z.string().uuid(), // 🔥 ganti ini

  picArea: z.string().nullable().optional(),

  lineNumber: z.number().int().nullable().optional(),

  systemkey: z.string().min(1).nullable().optional(),
  neId: z.string().nullable().optional(),

  materialId: z.string().nullable().optional(),
  materialName: z.string().nullable().optional(),
  siteId: z.string().nullable().optional(),
  siteName: z.string().min(1),

  quantity: z.number().nonnegative(),
  uom: z.string().nullable().optional(),

  unitPrice: z.number().nonnegative(),
  totalPrice: z.number().nonnegative().nullable().optional(),

  status: z
    .enum(["active", "delay", "closed", "cancelled"])
    .nullable()
    .optional(),

  remarksProjectsDetails: z.string().nullable().optional(),
  remarksDelay: z.string().nullable().optional(),
  remarksCancel: z.string().nullable().optional(),

  taxOut: z.number().nullable().optional(),
});

/* ================= BULK ================= */

export const createProjectDetailBulkSchema = z.union([
  createProjectDetailSchema,
  z.array(createProjectDetailSchema).min(1).max(50),
]);

export const updateProjectDetailSchema =
  createProjectDetailSchema.partial();

export type CreateProjectDetailInput = z.infer<typeof createProjectDetailSchema>;
export type UpdateProjectDetailInput = z.infer<typeof updateProjectDetailSchema>;

/** Query untuk `GET /api/project_details/export` (search + status + pagination, sama seperti list). */
export const projectDetailsExportQueryZ = z.object({
  search: z.string().max(500).optional(),
  material: z.string().max(500).optional(),
  installment: z.enum(INSTALLMENTS).optional(),
  projectId: z.string().uuid().optional(),
  status: z
    .enum(["active", "delay", "closed", "cancelled"])
    .optional(),
  cityKabId: z.string().uuid().optional(),
  regionId: z.string().uuid().optional(),
  subRegionId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(500).optional().default(DEFAULT_PAGE_LIMIT),
});
