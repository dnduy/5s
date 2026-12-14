import { describe, expect, it } from "vitest";
import { assertSafeToReset } from "@/server/db/reset-guard";

describe("db:reset guard", () => {
  it("từ chối khi NEON_BRANCH=main", () => {
    expect(() =>
      assertSafeToReset({ url: "postgres://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/db", neonBranch: "main" }),
    ).toThrow(/main/);
  });
  it("từ chối host Neon khi không khai báo nhánh", () => {
    expect(() => assertSafeToReset({ url: "postgres://u:p@ep-x.ap-southeast-1.aws.neon.tech/db" })).toThrow();
  });
  it("từ chối khi NODE_ENV=production", () => {
    expect(() => assertSafeToReset({ url: "postgres://localhost/db", nodeEnv: "production" })).toThrow();
  });
  it("cho phép nhánh dev và Postgres local", () => {
    expect(() =>
      assertSafeToReset({ url: "postgres://u:p@ep-x.ap-southeast-1.aws.neon.tech/db", neonBranch: "dev" }),
    ).not.toThrow();
    expect(() => assertSafeToReset({ url: "postgres://postgres@localhost:5432/hueic_dev" })).not.toThrow();
  });
});
