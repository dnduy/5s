import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";

export const auth = betterAuth({
  appName: "HueIC 5S",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      rateLimit: schema.rateLimit,
    },
  }),
  advanced: {
    database: { generateId: "uuid" },
    cookiePrefix: "hueic5s",
  },
  emailAndPassword: {
    enabled: true,
    // Không có trang đăng ký: tài khoản do quản trị tạo (P01).
    disableSignUp: true,
    autoSignIn: false,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/change-password": { window: 60, max: 5 },
    },
  },
  user: {
    additionalFields: {
      mustChangePassword: { type: "boolean", input: false, defaultValue: false },
      isActive: { type: "boolean", input: false, defaultValue: true },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const u = await db.query.user.findFirst({ where: eq(schema.user.id, session.userId) });
          if (!u || !u.isActive) {
            throw new APIError("FORBIDDEN", { message: "Tài khoản đã bị khóa. Liên hệ quản trị hệ thống." });
          }
          return { data: session };
        },
        after: async (session) => {
          await db
            .update(schema.user)
            .set({ lastLoginAt: new Date(), failedLoginCount: 0 })
            .where(eq(schema.user.id, session.userId));
          await auditLog(db, {
            userId: session.userId,
            action: "login",
            type: "user",
            id: session.userId,
            ip: session.ipAddress ?? null,
            userAgent: session.userAgent ?? null,
          });
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
