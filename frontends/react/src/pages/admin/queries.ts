import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { api, unwrap } from "../../api/client";
import type { components, operations } from "../../api/schema";
import { useI18n } from "../../i18n/I18nContext";

export type Report = components["schemas"]["Report"];
export type ReportStatus = components["schemas"]["ReportStatus"];
export type UserAccount = components["schemas"]["UserAccount"];
export type AuditEntry = components["schemas"]["AuditEntry"];
export type Message = components["schemas"]["Message"];
export type MessageInput = components["schemas"]["MessageInput"];
export type AdminStats = components["schemas"]["AdminStats"];

// An invalidation can reuse an initial in-flight query, whose response may
// predate a completed mutation. Discard it before requesting fresh data.
async function refreshAfterMutation(client: QueryClient, queryKey: QueryKey) {
  await client.cancelQueries({ queryKey });
  // A successful write must not wait for the network refetch before its UI
  // callback can close the original dialog and report success.
  void client.invalidateQueries({ queryKey });
}

export function useAdminStats() {
  return useQuery({
    queryKey: ["admin", "stats"],
    queryFn: async () => unwrap(await api.GET("/api/v1/admin/stats")),
  });
}

export function useReports(status: ReportStatus, page: number) {
  return useQuery({
    queryKey: ["admin", "reports", status, page],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/admin/reports", {
          params: { query: { status, page } },
        }),
      ),
  });
}

export function useResolveReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      resolution,
      note,
    }: {
      id: string;
      resolution: "open" | "dismissed" | "actioned";
      note?: string;
    }) =>
      unwrap(
        await api.PUT("/api/v1/admin/reports/{id}", {
          params: { path: { id } },
          body: { resolution, ...(note ? { note } : {}) },
        }),
      ),
    onSuccess: async () => {
      await Promise.all([
        refreshAfterMutation(queryClient, ["admin"]),
        refreshAfterMutation(queryClient, ["bookmarks"]),
      ]);
    },
  });
}

type UserQuery = NonNullable<
  operations["listUserAccounts"]["parameters"]["query"]
>;

export function useUserAccounts(query: UserQuery) {
  return useQuery({
    queryKey: ["admin", "users", query],
    queryFn: async () =>
      unwrap(await api.GET("/api/v1/admin/users", { params: { query } })),
  });
}

export function useSetUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      username,
      status,
      reason,
    }: {
      username: string;
      status: "active" | "blocked";
      reason?: string;
    }) =>
      unwrap(
        await api.PUT("/api/v1/admin/users/{username}/status", {
          params: { path: { username } },
          body: { status, ...(reason !== undefined ? { reason } : {}) },
        }),
      ),
    onSuccess: () => refreshAfterMutation(queryClient, ["admin", "users"]),
  });
}

type AuditQuery = NonNullable<
  operations["listAuditEntries"]["parameters"]["query"]
>;

export function useAuditLog(query: AuditQuery) {
  return useQuery({
    queryKey: ["admin", "audit", query],
    queryFn: async () =>
      unwrap(await api.GET("/api/v1/admin/audit-log", { params: { query } })),
  });
}

type MessagesQuery = NonNullable<operations["listMessages"]["parameters"]["query"]>;

export function useMessages(query: MessagesQuery) {
  return useQuery({
    queryKey: ["admin", "messages", query],
    queryFn: async () =>
      unwrap(await api.GET("/api/v1/messages", { params: { query } })),
  });
}

function useInvalidateMessages() {
  const queryClient = useQueryClient();
  const { refresh } = useI18n();
  return async () => {
    // Message writes change the served bundle; revalidate it so visible UI
    // text updates without a language switch (unchanged bundles cost a 304).
    refresh();
    await refreshAfterMutation(queryClient, ["admin", "messages"]);
  };
}

export function useCreateMessage() {
  const invalidate = useInvalidateMessages();
  return useMutation({
    mutationFn: async (body: MessageInput) =>
      unwrap(await api.POST("/api/v1/messages", { body })),
    onSuccess: invalidate,
  });
}

export function useUpdateMessage() {
  const invalidate = useInvalidateMessages();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: MessageInput }) =>
      unwrap(
        await api.PUT("/api/v1/messages/{id}", { params: { path: { id } }, body }),
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteMessage() {
  const invalidate = useInvalidateMessages();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.DELETE("/api/v1/messages/{id}", { params: { path: { id } } }),
      ),
    onSuccess: invalidate,
  });
}

/**
 * A single bookmark by id, for showing report context. `404` is an expected
 * state here: the endpoint is owner-or-public-only (existence is not
 * disclosed), so private, hidden, or deleted bookmarks reject even
 * moderators — hence no retry.
 */
export function useBookmark(id: string) {
  return useQuery({
    queryKey: ["bookmark", id],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/bookmarks/{id}", { params: { path: { id } } }),
      ),
    retry: false,
    staleTime: 60_000,
  });
}
