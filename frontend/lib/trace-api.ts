import type {
  ApiImportSessionsRequest,
  ApiImportSessionsResponse,
  ApiSessionDetail,
  ApiSessionSummary,
  ApiSettingsPayload,
  DbHealthResponse,
  EvaluateRequest,
  EvaluateResponse,
  PseudocodeResponse,
  TraceResponse,
} from "./trace-types";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

const TRACE_API_URL = `${API_BASE_URL}/api/trace`;
const EVALUATE_API_URL = `${API_BASE_URL}/api/evaluate`;
const PSEUDOCODE_API_URL = `${API_BASE_URL}/api/pseudocode`;
const HEALTH_API_URL = `${API_BASE_URL}/health`;
const HEALTH_DB_API_URL = `${API_BASE_URL}/health/db`;
const SESSIONS_API_URL = `${API_BASE_URL}/api/sessions`;
const SETTINGS_API_URL = `${API_BASE_URL}/api/settings`;

const CLIENT_TOKEN_STORAGE_KEY = "socratic-trace:client-token:v1";

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function getOrCreateClientToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    let token = window.localStorage.getItem(CLIENT_TOKEN_STORAGE_KEY);
    if (!token || token.length < 16) {
      if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        token = `st_${crypto.randomUUID().replace(/-/g, "")}`;
      } else {
        token = `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 18)}`;
      }
      window.localStorage.setItem(CLIENT_TOKEN_STORAGE_KEY, token);
    }
    return token;
  } catch {
    return null;
  }
}

function buildHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  const token = getOrCreateClientToken();
  if (token) {
    headers["X-Client-Token"] = token;
  }
  return headers;
}

async function readErrorDetail(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") {
      return body.detail;
    }
  } catch {
    // ignore non-JSON error bodies
  }
  return response.statusText || fallback;
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch(HEALTH_API_URL, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function checkDbHealth(): Promise<DbHealthResponse> {
  try {
    const res = await fetch(HEALTH_DB_API_URL, { method: "GET" });
    if (!res.ok) {
      return { status: "error", detail: `HTTP ${res.status}` };
    }
    return (await res.json()) as DbHealthResponse;
  } catch (err) {
    return {
      status: "error",
      detail: err instanceof Error ? err.message : "Network error",
    };
  }
}

export class TraceApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "TraceApiError";
    this.status = status;
  }
}

export async function fetchTraceAnalysis(
  code: string,
  options?: { sessionId?: string; codeHash?: string },
): Promise<TraceResponse> {
  const body: Record<string, unknown> = {
    code,
    language: "python",
  };
  if (options?.sessionId && isUuid(options.sessionId)) {
    body.session_id = options.sessionId;
  }
  if (options?.codeHash) {
    body.code_hash = options.codeHash;
  }

  let response: Response;
  try {
    response = await fetch(TRACE_API_URL, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify(body),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new TraceApiError(
      `Backend unreachable at ${TRACE_API_URL} (${detail}). Start FastAPI on port 8000 and retry.`,
    );
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response, "Request failed");
    throw new TraceApiError(
      `Trace API returned HTTP ${response.status}: ${detail}`,
      response.status,
    );
  }

  return (await response.json()) as TraceResponse;
}

export async function fetchPseudocode(code: string): Promise<PseudocodeResponse> {
  let response: Response;
  try {
    response = await fetch(PSEUDOCODE_API_URL, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({
        code,
        language: "python",
      }),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new TraceApiError(
      `Pseudocode API unreachable at ${PSEUDOCODE_API_URL} (${detail}).`,
    );
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response, "Pseudocode generation failed");
    throw new TraceApiError(
      `Pseudocode API returned HTTP ${response.status}: ${detail}`,
      response.status,
    );
  }

  return (await response.json()) as PseudocodeResponse;
}

export async function evaluateSocraticAnswer(
  payload: EvaluateRequest,
): Promise<EvaluateResponse> {
  const cleanPayload: EvaluateRequest = {
    ...payload,
    session_id:
      payload.session_id && isUuid(payload.session_id)
        ? payload.session_id
        : undefined,
  };

  let response: Response;
  try {
    response = await fetch(EVALUATE_API_URL, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify(cleanPayload),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new TraceApiError(
      `Evaluator unreachable at ${EVALUATE_API_URL} (${detail}).`,
    );
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response, "Evaluation failed");
    throw new TraceApiError(
      `Evaluate API returned HTTP ${response.status}: ${detail}`,
      response.status,
    );
  }

  return (await response.json()) as EvaluateResponse;
}

// ── Settings Persistence API ──────────────────────────────────────────────────

export async function fetchRemoteSettings(): Promise<ApiSettingsPayload> {
  const res = await fetch(SETTINGS_API_URL, {
    method: "GET",
    headers: buildHeaders(false),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to load settings"),
      res.status,
    );
  }
  return (await res.json()) as ApiSettingsPayload;
}

export async function updateRemoteSettings(
  payload: ApiSettingsPayload,
): Promise<ApiSettingsPayload> {
  const res = await fetch(SETTINGS_API_URL, {
    method: "PUT",
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to save settings"),
      res.status,
    );
  }
  return (await res.json()) as ApiSettingsPayload;
}

// ── Sessions Persistence API ──────────────────────────────────────────────────

export async function fetchRemoteSessions(): Promise<ApiSessionDetail[]> {
  const res = await fetch(SESSIONS_API_URL, {
    method: "GET",
    headers: buildHeaders(false),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to load sessions"),
      res.status,
    );
  }
  return (await res.json()) as ApiSessionDetail[];
}

export async function createRemoteSession(payload: {
  title: string;
  code?: string;
  code_hash?: string;
  trace?: TraceResponse | null;
  hypotheses?: Record<string, string>;
}): Promise<ApiSessionDetail> {
  const res = await fetch(SESSIONS_API_URL, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to create session"),
      res.status,
    );
  }
  return (await res.json()) as ApiSessionDetail;
}

export async function updateRemoteSession(
  sessionId: string,
  payload: {
    title?: string;
    code?: string;
    code_hash?: string;
    trace?: TraceResponse | null;
    hypotheses?: Record<string, string>;
  },
): Promise<ApiSessionSummary> {
  const res = await fetch(`${SESSIONS_API_URL}/${sessionId}`, {
    method: "PATCH",
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to update session"),
      res.status,
    );
  }
  return (await res.json()) as ApiSessionSummary;
}

export async function deleteRemoteSession(sessionId: string): Promise<void> {
  const res = await fetch(`${SESSIONS_API_URL}/${sessionId}`, {
    method: "DELETE",
    headers: buildHeaders(false),
  });
  if (!res.ok && res.status !== 404) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to delete session"),
      res.status,
    );
  }
}

export async function deleteAllRemoteSessions(): Promise<void> {
  const res = await fetch(SESSIONS_API_URL, {
    method: "DELETE",
    headers: buildHeaders(false),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to reset sessions"),
      res.status,
    );
  }
}

export async function clearRemoteSessionThreads(
  sessionId: string,
  options?: { nodeId?: string; keepCodeHash?: string },
): Promise<void> {
  const params = new URLSearchParams();
  if (options?.nodeId) params.set("node_id", options.nodeId);
  if (options?.keepCodeHash) params.set("keep_code_hash", options.keepCodeHash);
  const query = params.toString();
  const url = `${SESSIONS_API_URL}/${sessionId}/threads${query ? `?${query}` : ""}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: buildHeaders(false),
  });
  if (!res.ok && res.status !== 404) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to clear threads"),
      res.status,
    );
  }
}

export async function importLocalSessionsToRemote(
  payload: ApiImportSessionsRequest,
): Promise<ApiImportSessionsResponse> {
  const res = await fetch(`${SESSIONS_API_URL}/import`, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new TraceApiError(
      await readErrorDetail(res, "Failed to migrate local sessions"),
      res.status,
    );
  }
  return (await res.json()) as ApiImportSessionsResponse;
}
