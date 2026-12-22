// Every /api route answers a failure in this one shape: { "error": "<what went wrong>" }.
export function apiError(status: number, error: string): Response {
  return Response.json({ error }, { status });
}
