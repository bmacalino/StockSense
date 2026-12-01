"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, patch, post, put, upload } from "./api";
import type { Dashboard, DatasetInfo, ImportResult, ImportSummary, Item, ItemDetail, ItemsAnalysis, Run, Settings, User } from "./types";

// ---------- reads ----------
export const useMe = () =>
  useQuery({ queryKey: ["me"], queryFn: () => api<User>("/auth/me"), retry: false, staleTime: 60_000 });
export const useAuthStatus = () =>
  useQuery({ queryKey: ["auth-status"], queryFn: () => api<{ has_users: boolean }>("/auth/status"), retry: false });
export const useDashboard = () => useQuery({ queryKey: ["data", "dashboard"], queryFn: () => api<Dashboard>("/dashboard") });
export const useItemsAnalysis = () =>
  useQuery({ queryKey: ["data", "items-analysis"], queryFn: () => api<ItemsAnalysis>("/analysis/items") });
export const useItemDetail = (id: number | null) =>
  useQuery({ queryKey: ["data", "item", id], queryFn: () => api<ItemDetail>(`/items/${id}`), enabled: id != null });
export const useCategories = () => useQuery({ queryKey: ["data", "categories"], queryFn: () => api<string[]>("/categories") });
export const useSettings = () => useQuery({ queryKey: ["data", "settings"], queryFn: () => api<Settings>("/settings") });
export const useDataInfo = () => useQuery({ queryKey: ["data", "info"], queryFn: () => api<DatasetInfo>("/data/info") });
export const useUsers = () => useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users") });
export const useRuns = () => useQuery({ queryKey: ["data", "runs"], queryFn: () => api<Run[]>("/model/runs") });
export const useRun = (id: number | null) =>
  useQuery({
    queryKey: ["data", "run", id],
    queryFn: () => api<Run>(`/model/runs/${id}`),
    enabled: id != null,
    // keep checking while cross-validation runs in the background
    refetchInterval: (q) => (q.state.data?.cv_status === "running" ? 1000 : false),
  });

// ---------- writes ----------
/** After any change to items, settings or models, refetch everything that depends on data. */
function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["data"] });
}

export function useSaveSettings() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (s: Partial<Settings>) => put<Settings>("/settings", s), onSuccess: inv });
}

export function useTrain() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (s: Partial<Settings>) => post<Run>("/model/train", s), onSuccess: inv });
}

export function useActivateRun() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (id: number) => post<Run>(`/model/runs/${id}/activate`), onSuccess: inv });
}

export function useDeleteRun() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (id: number) => del<{ ok: boolean }>(`/model/runs/${id}`), onSuccess: inv });
}

export function useStartCV() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, k }: { id: number; k: 5 | 10 }) => post<{ ok: boolean }>(`/model/runs/${id}/cv`, { k }),
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ["data", "run", v.id] }),
  });
}

export const usePreviewImport = () =>
  useMutation({ mutationFn: (file: File) => upload<ImportSummary>("/imports/preview", file) });

export function useCommitImport() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: ({ file, mode, train }: { file: File; mode: "replace" | "append"; train: boolean }) =>
      upload<ImportResult>("/imports/commit", file, { mode, train: String(train) }),
    onSuccess: inv,
  });
}

export function useLoadSample() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: () => post<ImportResult>("/imports/sample"), onSuccess: inv });
}

export function useSaveItem() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...b }: Partial<Item> & { id?: number }) => (id ? patch<Item>(`/items/${id}`, b) : post<Item>("/items", b)),
    onSuccess: inv,
  });
}

export function useSaveUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...b }: { id?: number; name?: string; email?: string; password?: string; role?: string; active?: boolean }) =>
      id ? patch<User>(`/users/${id}`, b) : post<User>("/users", b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export const useChangePassword = () =>
  useMutation({ mutationFn: (b: { current: string; new: string }) => post<{ ok: boolean }>("/auth/password", b) });
