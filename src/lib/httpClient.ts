import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";

export interface WebDavNativePlugin {
  request(options: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  }): Promise<{ status: number; body: string }>;
}

const WebDavNative = registerPlugin<WebDavNativePlugin>("WebDavNative");

export function isNativeApp(): boolean {
  return typeof window !== "undefined" && Capacitor.isNativePlatform();
}

export interface UniversalHttpResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: <T = unknown>() => Promise<T>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export interface UniversalRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  responseType?: "text" | "arraybuffer";
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function universalRequest(
  url: string,
  options: UniversalRequestOptions = {}
): Promise<UniversalHttpResponse> {
  const method = (options.method ?? "GET").toUpperCase();
  const timeoutMs = options.timeoutMs ?? 8000;

  if (isNativeApp()) {
    // Use custom OkHttp plugin for WebDAV custom methods (PROPFIND / MKCOL)
    if (
      method !== "GET" &&
      method !== "POST" &&
      method !== "PUT" &&
      method !== "DELETE" &&
      method !== "HEAD" &&
      method !== "OPTIONS"
    ) {
      const res = await WebDavNative.request({
        url,
        method,
        headers: options.headers,
        body: options.body,
        timeoutMs,
      });
      const status = res.status ?? 0;
      const bodyStr = res.body ?? "";
      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => bodyStr,
        json: async <T = unknown>() => JSON.parse(bodyStr) as T,
        arrayBuffer: async () => new TextEncoder().encode(bodyStr).buffer,
      };
    }

    const res = await CapacitorHttp.request({
      url,
      method,
      headers: options.headers,
      data: options.body,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType:
        options.responseType === "arraybuffer" ? "arraybuffer" : "text",
    });

    const status = res.status ?? 0;
    const rawData: unknown = res.data;

    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () =>
        typeof rawData === "string"
          ? rawData
          : rawData == null
          ? ""
          : JSON.stringify(rawData),
      json: async <T = unknown>() =>
        (typeof rawData === "string" ? JSON.parse(rawData) : rawData) as T,
      arrayBuffer: async () => {
        if (rawData instanceof ArrayBuffer) return rawData;
        if (typeof rawData === "string") {
          return base64ToArrayBuffer(rawData);
        }
        return new TextEncoder().encode(JSON.stringify(rawData ?? "")).buffer;
      },
    };
  }

  const res = await fetch(url, {
    method,
    headers: options.headers,
    body: options.body,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });

  return {
    ok: res.ok,
    status: res.status,
    text: () => res.text(),
    json: <T = unknown>() => res.json() as Promise<T>,
    arrayBuffer: () => res.arrayBuffer(),
  };
}
