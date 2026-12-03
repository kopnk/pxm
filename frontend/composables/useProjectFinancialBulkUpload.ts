import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { apiFetch } from "~/utils/apiFetch";
import { useNotify } from "@/composables/useNotify";
import { useProjectFinancialsApi } from "@/composables/useProjectFinancialsApi";
import { useAuthStore } from "@/stores/auth";
import { PROJECT_FINANCIAL_BULK_MAX_ROWS as MAX_ROWS } from "~/lib/projectFinancialEnums";
import {
  BULK_FIELDS,
  bulkHeaders,
  isBlankBulkRow,
  toBulkPayload,
  validateBulkRow,
  type BulkFlow,
  type BulkRow,
} from "~/lib/projectFinancialBulk";

/** A 50-row template is a few KB; anything bigger is not a template and could freeze the tab. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const REFERENCE_PAGE_LIMIT = 1000;
const loadXlsx = () => import("xlsx");
const errorMessage = (error: any, fallback: string) =>
  error?.data?.message || error?.message || fallback;

/** Fetches every page of a list endpoint; pages after the first load in parallel. */
async function loadAllItems(path: string): Promise<any[]> {
  const fetchPage = (page: number) =>
    apiFetch<any>(path, { query: { page, limit: REFERENCE_PAGE_LIMIT } });
  const first = await fetchPage(1);
  const totalPages = Math.max(1, Number(first?.data?.totalPages) || 1);
  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) => fetchPage(i + 2)),
  );
  return [first, ...rest].flatMap((res) => (Array.isArray(res?.data?.items) ? res.data.items : []));
}

export function useProjectFinancialBulkUpload() {
  const router = useRouter();
  const notify = useNotify();
  const authStore = useAuthStore();
  const { createProjectFinancialsBulk } = useProjectFinancialsApi();

  const fileInput = ref<HTMLInputElement | null>(null);
  const flow = ref<BulkFlow>("in");
  const loading = ref(false);
  const canBulkUpload = computed(() => authStore.user?.role?.toLowerCase() === "superadmin");

  const guard = () => {
    if (canBulkUpload.value) return true;
    notify.warning("Only superadmin can use bulk upload");
    return false;
  };

  const downloadTemplate = async (target: BulkFlow) => {
    if (!guard()) return;
    try {
      loading.value = true;
      const { party } = BULK_FIELDS[target];
      const [XLSX, projectItems, detailItems, partyItems] = await Promise.all([
        loadXlsx(),
        loadAllItems("/api/projects"),
        loadAllItems("/api/project_details"),
        loadAllItems(target === "in" ? "/api/partners" : "/api/clients"),
      ]);
      const projectsById = new Map(projectItems.map((item) => [String(item.id ?? ""), item]));
      const detailRows = detailItems.flatMap((item) => {
        const project = projectsById.get(String(item.projectId ?? ""));
        return project
          ? [{
              projectName: project.projectName ?? "",
              poNumber: project.poNumber ?? "",
              siteName: item.siteName ?? item.detailsListSite ?? "",
              materialName: item.materialName ?? "",
              quantity: item.quantity ?? "",
              projectId: item.projectId ?? "",
              projectDetailId: item.id ?? "",
            }]
          : [];
      });

      const headers = bulkHeaders(target);
      const [qtyKey, priceKey] = BULK_FIELDS[target].required;
      const sample = detailRows[0];
      const sampleRow: BulkRow = {
        ...Object.fromEntries(headers.map((h) => [h, ""])),
        projectId: sample?.projectId ?? "",
        projectDetailId: sample?.projectDetailId ?? "",
        ...(target === "in" ? { siteName: sample?.siteName ?? "", materialName: sample?.materialName ?? "" } : {}),
        [party]: partyItems[0]?.id ?? "",
        [qtyKey!]: 1,
        [priceKey!]: 0,
        status: "draft",
        stage: 1,
      };

      const inputSheet = XLSX.utils.json_to_sheet([sampleRow], { header: headers });
      headers.forEach((header, c) => {
        if (!header.toLowerCase().includes("date")) return;
        for (let r = 1; r <= MAX_ROWS; r += 1) {
          inputSheet[XLSX.utils.encode_cell({ r, c })] = { t: "n", z: "dd/mm/yyyy" };
        }
      });
      const range = XLSX.utils.decode_range(inputSheet["!ref"] ?? "A1:A1");
      range.e.r = Math.max(range.e.r, MAX_ROWS);
      inputSheet["!ref"] = XLSX.utils.encode_range(range);

      const label = target === "in" ? "partner" : "client";
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, inputSheet, target === "in" ? "partner_in" : "client_out");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(detailRows), "project_detail_reference");
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(partyItems.map((item) => ({ name: item.name ?? "", [party]: item.id ?? "" }))),
        `${label}_reference`,
      );
      XLSX.writeFile(workbook, `project-financial-${label}-${target}-template.xlsx`, { compression: true });
    } catch (error) {
      notify.error(errorMessage(error, "Failed to download bulk template"));
    } finally {
      loading.value = false;
    }
  };

  const openUpload = (target: BulkFlow) => {
    if (!guard()) return;
    flow.value = target;
    fileInput.value?.click();
  };

  const handleUpload = async (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !guard()) return;
    if (!/\.xlsx?$/i.test(file.name)) return notify.warning("Please upload an .xlsx or .xls file");
    if (file.size > MAX_FILE_BYTES) return notify.warning("Excel file is too large (max 2 MB)");

    try {
      loading.value = true;
      const XLSX = await loadXlsx();
      // sheetRows caps parsing work; the extra headroom tolerates blank rows and still detects overflow.
      const workbook = XLSX.read(await file.arrayBuffer(), {
        type: "array",
        sheetRows: MAX_ROWS * 4 + 1,
        cellFormula: false,
        cellHTML: false,
      });
      const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ""];
      const rows = (sheet ? XLSX.utils.sheet_to_json<BulkRow>(sheet, { defval: "" }) : [])
        .filter((row) => !isBlankBulkRow(row));
      if (!rows.length) return notify.warning("Excel file is empty");
      if (rows.length > MAX_ROWS) return notify.warning(`Excel file can contain a maximum of ${MAX_ROWS} rows`);

      for (const [index, row] of rows.entries()) {
        const problem = validateBulkRow(row, flow.value);
        // __rowNum__ is SheetJS's 0-based sheet row; +1 gives the row number Excel shows.
        const excelRow = ((row as { __rowNum__?: number }).__rowNum__ ?? index + 1) + 1;
        if (problem) return notify.warning(`Row ${excelRow}: ${problem}`);
      }

      const payload = rows.map((row) => toBulkPayload(row, flow.value));
      await createProjectFinancialsBulk(payload);
      notify.success(`Success! Project financial bulk created (${payload.length} row).`);
      await router.push("/project-financials");
    } catch (error) {
      notify.error(errorMessage(error, "Bulk upload failed"));
    } finally {
      loading.value = false;
    }
  };

  return { fileInput, loading, canBulkUpload, downloadTemplate, openUpload, handleUpload };
}
