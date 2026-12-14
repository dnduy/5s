import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { logger } from "@/lib/logger";
import { auditLog } from "@/server/audit/audit-logger";
import { recordFailedLogin } from "@/server/services/login-guard";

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
  hooks: {
    // P12: đếm lần đăng nhập sai, khóa tài khoản theo tham số login_max_failed.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const r = ctx.context.returned;
      // Chỉ đếm lần sai mật khẩu thật, không đếm lỗi khác (sai origin, quá tần suất, tài khoản đã khóa).
      if (!(r instanceof APIError) || r.status !== "UNAUTHORIZED") return;
      const email = (ctx.body as { email?: unknown } | undefined)?.email;
      if (typeof email !== "string") return;
      try {
        await recordFailedLogin(email, {
          ip: ctx.request ? (getIP(ctx.request, ctx.context.options) ?? null) : null,
          userAgent: ctx.headers?.get("user-agent") ?? null,
        });
      } catch (e) {
        logger.error("Không ghi được lần đăng nhập sai", {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }),
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
