// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getApiClient } from "@/lib/apiClient";
import { FASHION_BASE_URL } from "@/api-endpoints/env";
import { MEN_TYPE_ID } from "../../utils/constants";
import { useCategoryItem } from "./useCategoryItem";

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
);

beforeEach(() => {
  window.localStorage.setItem("notension-sample-data", "on");
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

it("asks for the taxonomy once, however many parts of a page show it", async () => {
  const get = vi.spyOn(getApiClient(FASHION_BASE_URL), "get");
  const first = renderHook(() => useCategoryItem(), { wrapper });
  await waitFor(() => expect(first.result.current.isLoading).toBe(false));
  expect(get).toHaveBeenCalledTimes(4);

  // A part that mounts after the answers came in.
  const later = renderHook(
    () => {
      const items = useCategoryItem();
      return items.useCategoryById(MEN_TYPE_ID);
    },
    { wrapper },
  );
  expect(later.result.current.data?.length).toBeGreaterThan(0);
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  expect(get).toHaveBeenCalledTimes(4);
});
