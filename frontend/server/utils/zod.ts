import type { ZodError, ZodSchema } from "zod";
import { createError } from "h3";

const MAX_ISSUES_IN_MESSAGE = 5;

/** Human-readable summary, e.g. `Row 3 partnerInstallment: Invalid enum value...`. */
export function formatZodIssues(error: ZodError): string {
  const issues = error.issues.slice(0, MAX_ISSUES_IN_MESSAGE).map((issue) => {
    const [first, ...rest] = issue.path;
    const location =
      typeof first === "number"
        ? `Row ${first + 2}${rest.length ? ` ${rest.join(".")}` : ""}`
        : issue.path.join(".");
    return location ? `${location}: ${issue.message}` : issue.message;
  });
  const more = error.issues.length - issues.length;
  return `Validation error - ${issues.join("; ")}${more > 0 ? ` (+${more} more)` : ""}`;
}

export function parseBody<T>(schema: ZodSchema<T>, body: unknown): T {
  const result = schema.safeParse(body);

  if (!result.success) {
    throw createError({
      statusCode: 400,
      statusMessage: "Validation error",
      message: formatZodIssues(result.error),
      data: result.error.flatten(),
    });
  }

  return result.data;
}
