import type { DataRequest, DataResults, Me, Method, Methods, Target } from "@shared/types.ts";
import { navigate } from "./router.tsx";
import { Store } from "./store.ts";

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const meStore = new Store<Me | null>(null);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new ApiError("Inhouse could not be reached. Check your connection and try again.", 0);
  }
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) {
    throw new ApiError(
      body?.error ?? "Something went wrong on our side. Try again in a moment.",
      response.status,
    );
  }
  return body as T;
}

export const get = <T>(path: string) => request<T>(path);

export const post = <T>(path: string, body: unknown = {}) =>
  request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function signedIn<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await refreshMe();
      navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`, { replace: true });
    }
    throw error;
  }
}

export function call<M extends Method>(workspace: string, method: M, args: Methods[M]["args"]) {
  return signedIn(post<Methods[M]["result"]>(`/api/w/${workspace}/call`, { method, args }));
}

type AnyData = DataResults[DataRequest["op"]];

export const workspaceData = (workspace: string, target: Target, data: DataRequest) =>
  signedIn(post<AnyData>(`/api/w/${workspace}/data`, { target, request: data }));

export const publicData = (slug: string, data: DataRequest) =>
  post<AnyData>(`/api/p/${slug}/data`, { request: data });

/** Endpoints that change who is signed in answer with the new `Me`. */
export async function account(path: string, body?: unknown): Promise<Me> {
  const me = await post<Me>(path, body);
  meStore.set(me);
  return me;
}

export async function refreshMe(): Promise<Me> {
  const me = await get<Me>("/api/me");
  meStore.set(me);
  return me;
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";
