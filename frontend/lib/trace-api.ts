import type {
  EvaluateRequest,
  EvaluateResponse,
  TraceResponse,
} from "./trace-types";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

const TRACE_API_URL = `${API_BASE_URL}/api/trace`;
const EVALUATE_API_URL = `${API_BASE_URL}/api/evaluate`;
const HEALTH_API_URL = `${API_BASE_URL}/health`;

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch(HEALTH_API_URL, { method: "GET" });
    return res.ok;
  } catch {
    return false;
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

export async function fetchTraceAnalysis(code: string): Promise<TraceResponse> {
  let response: Response;
  try {
    response = await fetch(TRACE_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code,
        language: "python",
      }),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new TraceApiError(
      `Backend unreachable at ${TRACE_API_URL} (${detail}). Start FastAPI on port 8000 and retry.`,
    );
  }

  if (!response.ok) {
    let detail = response.statusText || "Request failed";
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new TraceApiError(
      `Trace API returned HTTP ${response.status}: ${detail}`,
      response.status,
    );
  }

  return (await response.json()) as TraceResponse;
}

export async function evaluateSocraticAnswer(
  payload: EvaluateRequest,
): Promise<EvaluateResponse> {
  let response: Response;
  try {
    response = await fetch(EVALUATE_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new TraceApiError(
      `Evaluator unreachable at ${EVALUATE_API_URL} (${detail}).`,
    );
  }

  if (!response.ok) {
    let detail = response.statusText || "Evaluation failed";
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      }
    } catch {
      // ignore
    }
    throw new TraceApiError(
      `Evaluate API returned HTTP ${response.status}: ${detail}`,
      response.status,
    );
  }

  return (await response.json()) as EvaluateResponse;
}
