import { z } from "zod";
import { INSTALLMENTS } from "~/lib/projectFinancialEnums";
import { DEFAULT_PAGE_LIMIT } from "~/lib/pagination";

export const progressStatusEnum = z.enum([
  "pending",
  "submitted",
  "approved",
  "delayed",
  "cancelled",
]);

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const stageSchema = z.object({
  plan_submit_date: dateOnlySchema.optional().nullable(),
  actual_approve_date: dateOnlySchema.optional().nullable(),
  remarks: z.string().trim().max(2000).optional().nullable(),
  status: progressStatusEnum.optional(),
});

export const stageDataSchema = z.record(
  z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_]+$/, "Stage code must be lowercase alphanumeric/underscore"),
  stageSchema
);

export const createProjectProgressSchema = z.object({
  projectId: z.string().uuid(),
  projectDetailId: z.string().uuid(),
  stageData: stageDataSchema.optional(),
  /** Disimpan di project_details (satu id detail) */
  remarksProjectsDetails: z.string().optional().nullable(),
  remarksDelay: z.string().optional().nullable(),
  remarksCancel: z.string().optional().nullable(),
});

export const updateProjectProgressSchema =
  createProjectProgressSchema.partial();

/** Query untuk `GET /api/project_progress/export` (filter list + pagination; tanpa flow). */
export const projectProgressExportQueryZ = z.object({
  search: z.string().max(500).optional(),
  material: z.string().max(500).optional(),
  installment: z.enum(INSTALLMENTS).optional(),
  stage: z.string().max(120).optional(),
  stageDateType: z.enum(["planned", "actual"]).optional(),
  status: z.string().max(120).optional(),
  project: z.string().max(200).optional(),
  detail: z.string().max(200).optional(),
  regionId: z.string().uuid().optional(),
  subRegionId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(500).optional().default(DEFAULT_PAGE_LIMIT),
});
