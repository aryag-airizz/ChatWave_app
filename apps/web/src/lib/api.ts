const WORKSPACE_KEY = 'chatwave.workspace';

export function getWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(WORKSPACE_KEY);
  } catch {
    return null;
  }
}

export function setWorkspaceId(id: string) {
  try {
    window.localStorage.setItem(WORKSPACE_KEY, id);
  } catch {
    // Private windows may block storage; the app then falls back to the first workspace.
  }
}

export interface FieldError {
  field: string;
  message: string;
}

/** An RFC 9457 problem returned by the API. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    title: string,
    readonly errors: FieldError[] = [],
  ) {
    super(title);
  }

  /** The title plus field messages, for a toast. */
  get detail(): string {
    return this.errors.length > 0 ? this.errors.map((e) => e.message).join(' ') : this.message;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  form?: FormData;
  query?: Record<string, string | number | undefined | null>;
}

async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  const workspaceId = getWorkspaceId();
  if (workspaceId) headers['x-workspace-id'] = workspaceId;
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const url = `/api/v1${path}${query.size > 0 ? `?${query}` : ''}`;

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
  if (response.ok) return response;

  const problem = (await response.json().catch(() => ({}))) as { title?: string; errors?: FieldError[] };
  throw new ApiError(response.status, problem.title ?? 'Something went wrong. Try again.', problem.errors);
}

/** Calls the ChatWave API, scoped to the active workspace. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Downloads an API file (CSV exports), which needs the workspace header a plain link cannot send. */
export async function downloadFile(path: string, filename: string) {
  const response = await request(path);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.detail : error instanceof Error ? error.message : 'Something went wrong. Try again.';
