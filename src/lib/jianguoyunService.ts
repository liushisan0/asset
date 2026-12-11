import { PortfolioState } from "@/types/asset";
import { isNativeApp, universalRequest } from "@/lib/httpClient";

const JIANGUOYUN_BASE = "https://dav.jianguoyun.com";

export type JianguoyunAction = "TEST" | "UPLOAD" | "DOWNLOAD";

export interface JianguoyunRequestPayload {
  action: JianguoyunAction;
  email: string;
  appPassword: string;
  remotePath?: string;
  state?: PortfolioState;
}

export interface JianguoyunResult {
  ok: boolean;
  status: number;
  message?: string;
  remotePath?: string;
  syncedAt?: string;
  exportedAt?: string;
  state?: PortfolioState;
  error?: string;
}

function encodeBase64Utf8(str: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(str, "utf-8").toString("base64");
  }
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function normalizeDavPath(inputPath?: string): string {
  const raw = (inputPath ?? "/dav/AssetTerminal/portfolio.json").trim();
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  const ensured = withSlash.startsWith("/dav/")
    ? withSlash
    : `/dav${withSlash}`;
  if (ensured.includes("..")) {
    throw new Error("非法的 WebDAV 路径");
  }
  return ensured.replace(/\/+/g, "/");
}

function buildAuthHeader(email: string, appPassword: string): string {
  return `Basic ${encodeBase64Utf8(`${email.trim()}:${appPassword}`)}`;
}

async function ensureParentDirs(
  davPath: string,
  authHeader: string
): Promise<void> {
  const parts = davPath.split("/").filter(Boolean);
  if (parts.length <= 2) return;

  let accum = "/dav";
  for (let i = 1; i < parts.length - 1; i++) {
    accum += `/${parts[i]}`;
    const res = await universalRequest(`${JIANGUOYUN_BASE}${accum}/`, {
      method: "MKCOL",
      headers: { Authorization: authHeader },
      timeoutMs: 6000,
    });
    if (!res.ok && res.status !== 405 && res.status !== 301) {
      if (res.status === 401 || res.status === 403) {
        throw new Error("坚果云鉴权失败，请检查账号邮箱与「第三方应用密码」");
      }
    }
  }
}

export async function executeJianguoyunDirectly(
  body: JianguoyunRequestPayload
): Promise<JianguoyunResult> {
  try {
    const email = (body.email ?? "").trim();
    const appPassword = body.appPassword ?? "";

    if (!email || !appPassword) {
      return {
        ok: false,
        status: 400,
        error: "请填写坚果云邮箱和第三方应用密码",
      };
    }

    const authHeader = buildAuthHeader(email, appPassword);
    const davPath = normalizeDavPath(body.remotePath);

    if (body.action === "TEST") {
      const res = await universalRequest(`${JIANGUOYUN_BASE}/dav/`, {
        method: "PROPFIND",
        headers: {
          Authorization: authHeader,
          Depth: "0",
        },
        timeoutMs: 8000,
      });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          status: 401,
          error:
            "认证失败 (401)：请确认在坚果云网页端「安全选项 -> 第三方应用管理」生成专用应用密码，而非登录密码",
        };
      }
      if (!res.ok && res.status !== 207) {
        return {
          ok: false,
          status: 502,
          error: `连接异常 (HTTP ${res.status})`,
        };
      }
      return {
        ok: true,
        status: 200,
        message: "坚果云 WebDAV 连接成功",
        remotePath: davPath,
      };
    }

    if (body.action === "UPLOAD") {
      if (!body.state || !Array.isArray(body.state.holdings)) {
        return { ok: false, status: 400, error: "无效的资产数据" };
      }

      await ensureParentDirs(davPath, authHeader);

      const payload = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          source: "AssetTerminal",
          state: body.state,
        },
        null,
        2
      );

      const res = await universalRequest(`${JIANGUOYUN_BASE}${davPath}`, {
        method: "PUT",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json; charset=utf-8",
        },
        body: payload,
        timeoutMs: 10000,
      });

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          status: 401,
          error: "坚果云鉴权失败，请检查邮箱与第三方应用密码",
        };
      }
      if (!res.ok && res.status !== 201 && res.status !== 204) {
        return {
          ok: false,
          status: 502,
          error: `上传失败 (HTTP ${res.status})`,
        };
      }

      return {
        ok: true,
        status: 200,
        remotePath: davPath,
        syncedAt: new Date().toISOString(),
      };
    }

    if (body.action === "DOWNLOAD") {
      const res = await universalRequest(`${JIANGUOYUN_BASE}${davPath}`, {
        method: "GET",
        headers: { Authorization: authHeader },
        timeoutMs: 10000,
      });

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          status: 401,
          error: "坚果云鉴权失败，请检查邮箱与第三方应用密码",
        };
      }
      if (res.status === 404) {
        return {
          ok: false,
          status: 404,
          error: `坚果云中尚无备份文件：${davPath}`,
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          status: 502,
          error: `拉取失败 (HTTP ${res.status})`,
        };
      }

      const rawText = await res.text();
      const parsed = JSON.parse(rawText) as {
        exportedAt?: string;
        state?: PortfolioState;
        holdings?: unknown[];
      };

      const restoredState = parsed.state
        ? parsed.state
        : Array.isArray(parsed.holdings)
        ? (parsed as unknown as PortfolioState)
        : null;

      if (!restoredState || !Array.isArray(restoredState.holdings)) {
        return { ok: false, status: 400, error: "云端文件格式无效" };
      }

      return {
        ok: true,
        status: 200,
        remotePath: davPath,
        exportedAt: parsed.exportedAt,
        state: restoredState,
      };
    }

    return { ok: false, status: 400, error: "不支持的操作类型" };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err instanceof Error ? err.message : "坚果云请求异常",
    };
  }
}

export async function requestJianguoyunSync(
  payload: JianguoyunRequestPayload
): Promise<JianguoyunResult> {
  if (isNativeApp()) {
    return executeJianguoyunDirectly(payload);
  }
  const res = await fetch("/api/sync/jianguoyun", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as JianguoyunResult;
  return {
    ...data,
    status: res.status,
  };
}
