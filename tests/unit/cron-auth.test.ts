import { describe, expect, it } from "vitest";
import { isAuthorizedCron } from "@/server/jobs/cron-auth";

describe("CRON_SECRET", () => {
  it("chỉ nhận đúng Bearer secret", () => {
    expect(isAuthorizedCron("Bearer s3cret", "s3cret")).toBe(true);
    expect(isAuthorizedCron("Bearer sai", "s3cret")).toBe(false);
    expect(isAuthorizedCron(null, "s3cret")).toBe(false);
    expect(isAuthorizedCron("Bearer ", undefined)).toBe(false);
  });
});
