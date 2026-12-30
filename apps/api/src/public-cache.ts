// Lets Vercel's CDN answer the public catalogue reads, so repeated visits
// don't start the function. Listed by exact path on purpose: a new route is
// not cached until someone adds it here. Only add a GET whose answer is the
// same for every visitor (never one that reads c.get("user")).
//
// The CDN takes s-maxage for itself; browsers get max-age=0 and always ask.
// A deploy starts with an empty cache, so new seed data shows at once.
import type { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { AuthEnv } from "./auth/middleware";

// Only a deploy or a restore changes these.
const TAXONOMY = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
// Staff edit these (price, stock, open/closed): old for ten minutes at most.
const CATALOGUE = "public, max-age=0, s-maxage=300, stale-while-revalidate=300";

const FASHION = "/api/v1";
const APP = "/client-app-api/v1";

const TAXONOMY_PATHS = [
  `${FASHION}/type/all-type`,
  `${FASHION}/brand/all-brand`,
  `${FASHION}/category/all-category`,
  `${FASHION}/sub-category/all-subcategory`,
];

const storeReads = ["find-store", "explore-store", "search-items", "items-by-subtype", "items-by-customType", "item-details"];

const CATALOGUE_PATHS = [
  `${FASHION}/men-product/product-info`,
  `${FASHION}/women-product/product-info`,
  `${FASHION}/kids-product/product-info`,
  `${FASHION}/product/single-product/:productId`,
  `${FASHION}/store-info/single-store/:storeId`,
  `${FASHION}/type/all-type-by-store/:storeId`,
  `${FASHION}/category/all-category-by-store/:storeId`,
  `${FASHION}/sub-category/all-subcat-by-store/:storeId`,
  ...storeReads.map((read) => `${APP}/grocery/${read}`),
  ...storeReads.map((read) => `${APP}/medicine/${read}`),
  `${APP}/food/explore-module`,
  `${APP}/food/find-store`,
  `${APP}/food/explore-store`,
  `${APP}/all-care/explore-all-service`,
  `${APP}/health-care/explore-medical-service-provider`,
  `${APP}/health-care/get-medical-service-provider`,
  `${APP}/health-care/get-ambulance-service-provider`,
  `${APP}/health-care/explore-find-doctors`,
  `${APP}/health-care/get-doctor-profile`,
  `${APP}/health-care/explore-consultation-certer`,
];

const keep = (cacheControl: string) =>
  createMiddleware<AuthEnv>(async (c, next) => {
    await next();
    // A failed answer, or one that sets a cookie, must not be shared.
    if (c.res.status === 200 && !c.res.headers.has("set-cookie")) c.header("Cache-Control", cacheControl);
  });

export function publicCache(app: Hono<AuthEnv>) {
  for (const path of TAXONOMY_PATHS) app.get(path, keep(TAXONOMY));
  for (const path of CATALOGUE_PATHS) app.get(path, keep(CATALOGUE));
}
