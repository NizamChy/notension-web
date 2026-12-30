// Which answers the CDN may keep: public catalogue reads that succeeded, and
// nothing that belongs to a user, changes data or failed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { createApp } from "../src/app";
import { createDb, type DbHandle } from "../src/db/client";
import { seedDemo } from "../src/seed/demo";
import { seedFashion } from "../src/seed/fashion";
import { client, testApp } from "./helpers";

let handle: DbHandle;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  handle = await createDb({}); // in-memory PGlite + PostGIS
  await handle.migrate();
  await seedDemo(handle.db);
  await seedFashion(handle.db);
  app = testApp(handle.db);
});
afterAll(() => handle?.close());

const LONG = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
const SHORT = "public, max-age=0, s-maxage=300, stale-while-revalidate=300";
const MISSING = "000000000000000000000000";
const cacheOf = async (path: string, init?: RequestInit) => {
  const res = await app.request(path, init);
  return { status: res.status, cache: res.headers.get("cache-control") };
};

describe("public cache headers", () => {
  it.each([
    "/api/v1/type/all-type",
    "/api/v1/brand/all-brand",
    "/api/v1/category/all-category",
    "/api/v1/sub-category/all-subcategory",
  ])("keeps the taxonomy for an hour: %s", async (path) => {
    expect(await cacheOf(path)).toEqual({ status: 200, cache: LONG });
  });

  it.each([
    "/api/v1/men-product/product-info",
    `/api/v1/product/single-product/${MISSING}`,
    `/api/v1/type/all-type-by-store/${MISSING}`,
    "/client-app-api/v1/grocery/find-store?search=a",
    "/client-app-api/v1/medicine/find-store?search=a",
    "/client-app-api/v1/food/find-store?search=a",
    "/client-app-api/v1/health-care/explore-medical-service-provider",
    "/client-app-api/v1/all-care/explore-all-service?district_id=d1",
  ])("keeps what staff can edit for five minutes: %s", async (path) => {
    expect(await cacheOf(path)).toEqual({ status: 200, cache: SHORT });
  });

  it("does not keep a failed answer", async () => {
    expect(await cacheOf(`/api/v1/store-info/single-store/${MISSING}`)).toEqual({ status: 404, cache: null });
  });

  it("does not keep a filtered search sent with PUT", async () => {
    const res = await cacheOf(`/api/v1/kids-product/product-info-by-type/${MISSING}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(res).toEqual({ status: 200, cache: null });
  });

  it.each(["/health", "/api/v1/admin/me", "/api/v1/customer/favourites", "/api/auth/get-session"])(
    "never keeps %s",
    async (path) => {
      expect((await cacheOf(path)).cache ?? "").not.toMatch(/public|s-maxage/);
    },
  );

  it("gives a signed-in visitor the same shared answer, without a cookie in it", async () => {
    const user = client(app);
    const login = await user.request("POST", "/api/v1/customer/demo-login", {});
    expect(login.status).toBe(200);
    expect(user.jar.size).toBeGreaterThan(0);
    const cookie = [...user.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const signedIn = await app.request("/api/v1/type/all-type", { headers: { cookie } });
    const guest = await app.request("/api/v1/type/all-type");
    expect(signedIn.headers.getSetCookie()).toEqual([]);
    expect(signedIn.headers.get("cache-control")).toBe(LONG);
    expect(await signedIn.text()).toBe(await guest.text());
  });
});
