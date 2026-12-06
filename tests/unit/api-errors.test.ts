import { describe, expect, it } from "vitest";
import { apiErrorPayload } from "../../shared/api/errors";

describe("API error envelope", () => {
  it("adds a stable request id and retains validation details", () => {
    expect(apiErrorPayload(422, { error: "Invalid record", fields: { quantity: "Must be positive" } }, "req-123"))
      .toEqual({ code: "VALIDATION_ERROR", message: "Invalid record", request_id: "req-123", error: "Invalid record", fields: { quantity: "Must be positive" } });
  });

  it("does not replace an error code or request id supplied by a handler", () => {
    expect(apiErrorPayload(503, { code: "FX_UNAVAILABLE", message: "No cached quote", request_id: "fx-456" }, "req-123"))
      .toMatchObject({ code: "FX_UNAVAILABLE", message: "No cached quote", request_id: "fx-456" });
  });
});
