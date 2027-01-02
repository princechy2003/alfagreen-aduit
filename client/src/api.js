import { getToken } from "./auth/token.js";

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

/** @param {string} path @param {{method?:string,body?:any,headers?:Record<string,string>,signal?:AbortSignal}} [options] */
export async function api(path, options = {}) {
  const { method = "GET", body, headers = {}, signal } = options;
  const token = getToken();
  const requestHeaders = { ...headers };

  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    requestHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const base =
    (typeof window !== "undefined" && window.__SERVER_URL__) ||
    import.meta.env.VITE_API_URL ||
    "";
  const url = base ? `${base.replace(/\/$/, "")}${path}` : path;

  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: payload,
    signal,
    cache: 'no-store',
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if(response.status===401&&token&&typeof window!=="undefined")window.dispatchEvent(new Event("ag-session-expired"));
    const message = typeof data?.error === 'string' ? data.error : data?.error?.message || data?.message || `Request failed (${response.status})`;
    throw new ApiError(message, response.status, data);
  }
  return data;
}
