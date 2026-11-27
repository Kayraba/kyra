export class AppError extends Error {
  constructor(
    public code: "forbidden" | "not_found" | "invalid" | "conflict" | "rate_limited",
    message: string,
  ) {
    super(message);
  }
}
export const forbidden = (m = "You don't have permission to do that on this farm.") => new AppError("forbidden", m);
export const notFound = (m = "Not found.") => new AppError("not_found", m);
export const invalid = (m: string) => new AppError("invalid", m);

/** Message safe to show users: AppErrors as-is, anything else generic. */
export function userMessage(e: unknown): string {
  if (e instanceof AppError) return e.message;
  console.error("[kyra] unexpected error", e);
  return "Something went wrong. Nothing was changed — please try again.";
}
