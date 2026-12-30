import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { Auth } from "./auth/auth";
import { sessionLoader, type AuthEnv } from "./auth/middleware";
import type { Db } from "./db/client";
import { adminRoutes } from "./modules/admin/routes";
import { customerRoutes } from "./modules/customer/customer";
import { medicineRoutes } from "./modules/medicine";
import { foodRoutes } from "./modules/food/food";
import { foodOrderRoutes } from "./modules/food/food-orders";
import { allCareRoutes } from "./modules/allcare/allcare";
import { favouritesRoutes } from "./modules/favourites/favourites";
import { fashionRoutes } from "./modules/fashion";
import { healthCareRoutes } from "./modules/healthCare/healthCare";
import { groceryRoutes } from "./modules/store/grocery";
import { groceryOrderRoutes } from "./modules/store/grocery-orders";
import { publicCache } from "./public-cache";

export type AppOptions = {
  auth: Auth;
  corsOrigins?: string[];
  log?: boolean;
  smsEnabled?: boolean;
  demoLogin?: boolean;
  // SUPER_ADMIN_PHONES, parsed (protected accounts, see modules/admin).
  protectedPhones?: string[];
};

export function createApp(db: Db, opts: AppOptions) {
  const app = new Hono<AuthEnv>();
  if (opts.log) app.use(logger());
  app.use("*", cors({ origin: opts.corsOrigins ?? [], credentials: true }));

  app.get("/health", (c) => c.json({ ok: true }));
  // Better Auth's own endpoints (sign-in, session, sign-out, ...).
  app.on(["GET", "POST"], "/api/auth/*", (c) => opts.auth.auth.handler(c.req.raw));

  app.use("*", sessionLoader(opts.auth));
  publicCache(app);
  app.route("/", adminRoutes(db, opts.auth, { protectedPhones: opts.protectedPhones ?? [] }));
  app.route("/", groceryRoutes(db));
  app.route("/", groceryOrderRoutes(db));
  app.route("/", medicineRoutes(db));
  app.route("/", foodRoutes(db));
  app.route("/", foodOrderRoutes(db));
  app.route("/", allCareRoutes(db));
  app.route("/", favouritesRoutes(db));
  app.route("/", fashionRoutes(db));
  app.route("/", healthCareRoutes(db));
  app.route(
    "/",
    customerRoutes(db, opts.auth, { demoLogin: opts.demoLogin ?? false, smsEnabled: opts.smsEnabled ?? false }),
  );

  app.notFound((c) => c.json({ success: false, message: "Not found" }, 404));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ success: false, message: "Something went wrong" }, 500);
  });
  return app;
}

export type App = ReturnType<typeof createApp>;
