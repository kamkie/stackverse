import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { useBookmarks } from "../bookmarks/queries";
import { I18nContext } from "../i18n/I18nContext";
import {
  useDeleteMessage,
  useMessages,
  useReports,
  useResolveReport,
  useSetUserStatus,
  useUserAccounts,
} from "../pages/admin/queries";
import { server } from "./setup";

function useMessageRace() {
  const list = useMessages({ page: 0 });
  const mutation = useDeleteMessage();
  return {
    items: list.data?.items,
    done: mutation.isSuccess,
    mutate: () => mutation.mutate("m1"),
  };
}

function useUserRace() {
  const list = useUserAccounts({ page: 0 });
  const mutation = useSetUserStatus();
  return {
    items: list.data?.items,
    done: mutation.isSuccess,
    mutate: () =>
      mutation.mutate({ username: "demo", status: "blocked", reason: "test" }),
  };
}

function useReportRace() {
  const list = useReports("open", 0);
  const mutation = useResolveReport();
  return {
    items: list.data?.items,
    done: mutation.isSuccess,
    mutate: () => mutation.mutate({ id: "r1", resolution: "actioned" }),
  };
}

function useReportedBookmarkRace() {
  const list = useBookmarks({ tags: [], q: "" });
  const mutation = useResolveReport();
  return {
    items: list.data?.pages[0]?.items,
    done: mutation.isSuccess,
    mutate: () => mutation.mutate({ id: "r1", resolution: "actioned" }),
  };
}

it.each([
  {
    name: "messages",
    list: "/api/v1/messages",
    write: "/api/v1/messages/:id",
    method: "delete",
    useRace: useMessageRace,
  },
  {
    name: "users",
    list: "/api/v1/admin/users",
    write: "/api/v1/admin/users/:id/status",
    method: "put",
    useRace: useUserRace,
  },
  {
    name: "reports",
    list: "/api/v1/admin/reports",
    write: "/api/v1/admin/reports/:id",
    method: "put",
    useRace: useReportRace,
  },
  {
    name: "bookmarks after report action",
    list: "/api/v2/bookmarks",
    write: "/api/v1/admin/reports/:id",
    method: "put",
    useRace: useReportedBookmarkRace,
  },
])(
  "refreshes the initial $name query after an overlapping mutation",
  async ({ list, write, method, useRace }) => {
    let startFirst!: () => void;
    let releaseFirst!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      startFirst = resolve;
    });
    const firstMayFinish = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let reads = 0;
    server.use(
      http.get(list, async () => {
        reads += 1;
        if (reads === 1) {
          startFirst();
          await firstMayFinish;
          return HttpResponse.json({
            items: [
              { id: "stale", key: "race.key", language: "en", text: "old" },
            ],
            page: 0,
            totalPages: 1,
            totalElements: 1,
          });
        }
        return HttpResponse.json({
          items: [],
          page: 0,
          totalPages: 0,
          totalElements: 0,
        });
      }),
      method === "delete"
        ? http.delete(write, () => new HttpResponse(null, { status: 204 }))
        : http.put(write, () => new HttpResponse(null, { status: 204 })),
    );
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <I18nContext.Provider
          value={{
            lang: "en",
            resolvedLanguage: "en",
            setLang: vi.fn(),
            t: (key) => key,
            tCount: (key) => key,
            refresh: vi.fn(),
          }}
        >
          {children}
        </I18nContext.Provider>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useRace(), { wrapper });
    try {
      await firstStarted;
      act(() => result.current.mutate());
      await waitFor(() => expect(result.current.done).toBe(true));
      await act(async () => {
        releaseFirst();
      });
      await waitFor(() => expect(result.current.items).toEqual([]));
      expect(reads).toBeGreaterThanOrEqual(2);
    } finally {
      releaseFirst();
      client.clear();
    }
  },
);
