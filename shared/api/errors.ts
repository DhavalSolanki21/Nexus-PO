const statusCode = (status: number) => status >= 500 ? "SERVICE_ERROR"
  : status === 429 ? "RATE_LIMITED"
  : status === 409 ? "CONFLICT"
  : status === 404 ? "NOT_FOUND"
  : status === 403 ? "FORBIDDEN"
  : status === 401 ? "AUTH_REQUIRED"
  : status === 422 ? "VALIDATION_ERROR"
  : status === 400 ? "INVALID_REQUEST"
  : "REQUEST_FAILED";

export function apiErrorPayload(status: number, body: Record<string, unknown>, requestId: string) {
  const message = typeof body.message === "string" ? body.message
    : typeof body.error === "string" ? body.error
    : "The request could not be completed.";
  return {
    ...body,
    code: typeof body.code === "string" ? body.code : statusCode(status),
    message,
    request_id: typeof body.request_id === "string" ? body.request_id : requestId,
    error: message,
  };
}
