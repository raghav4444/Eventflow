import { useCallback, useEffect, useState } from 'react';
import { ZodError } from 'zod';

const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api/v1';
export type Issue = { path: (string | number)[]; message: string };
export class ApiError extends Error {
  constructor(public status: number, message: string, public issues: Issue[] = []) { super(message); }
}
export const errorMessage = (error: unknown) => error instanceof ZodError ? error.issues[0]?.message || 'Please check your input.' : error instanceof Error ? error.message : 'Something went wrong. Please try again.';

async function call(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (init.method && init.method !== 'GET') headers.set('x-eventflow', '1');
  if (typeof init.body === 'string') headers.set('content-type', 'application/json');
  let response;
  try { response = await fetch(base + path, { ...init, headers, credentials: 'include' }); }
  catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, 'EventFlow could not connect. Check your connection and try again.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error?.message || 'The request could not be completed.', body?.error?.issues);
  }
  return response;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  return (await (await call(path, init)).json()).data;
}

export function write<T>(path: string, method: string, input?: unknown): Promise<T> {
  return api<T>(path, { method, body: input === undefined ? undefined : JSON.stringify(input) });
}

export async function download(path: string, filename: string) {
  const data = await (await call(path)).blob();
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useRemote<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; version: number; data?: T; error?: unknown }>();
  const refresh = useCallback(() => setVersion(value => value + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setResult({ path, version, data }); },
      error => { if (!controller.signal.aborted) setResult({ path, version, error }); },
    );
    return () => controller.abort();
  }, [path, version]);
  const current = path === result?.path ? result : undefined;
  const loading = Boolean(path && current?.version !== version);
  return { data: current?.data, error: loading ? undefined : current?.error, loading, refresh };
}

export type Organization = { id: string; name: string; email: string; phone: string; logoUrl: string; description: string };
