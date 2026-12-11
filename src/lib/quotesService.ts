import { AssetCategory, FXRates } from "@/types/asset";
import { isNativeApp, universalRequest } from "@/lib/httpClient";

export interface QuoteRequestItem {
  id: string;
  symbol: string;
  category: AssetCategory;
}

export interface LiveQuoteResult {
  id: string;
  symbol: string;
  price: number;
  prevClose: number;
  updatedAt: string;
  source: string;
}

export interface QuotesPayload {
  ok: boolean;
  timestamp: string;
  fxRates: FXRates | null;
  quotes: Record<string, LiveQuoteResult>;
}

function toTencentCode(symbol: string, category: AssetCategory): string | null {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  if (category === "A_SHARE") {
    if (clean.endsWith(".SH")) return `sh${clean.slice(0, -3)}`;
    if (clean.endsWith(".SZ")) return `sz${clean.slice(0, -3)}`;
    if (clean.endsWith(".BJ")) return `bj${clean.slice(0, -3)}`;
    if (/^(6|5)\d{5}$/.test(clean)) return `sh${clean}`;
    if (/^(0|1|2|3)\d{5}$/.test(clean)) return `sz${clean}`;
    if (/^(4|8|9)\d{5}$/.test(clean)) return `bj${clean}`;
    return null;
  }

  if (category === "HK_STOCK") {
    const base = clean.replace(/\.HK$/i, "").replace(/\D/g, "");
    if (!base) return null;
    return `hk${base.padStart(5, "0")}`;
  }

  if (category === "US_STOCK") {
    const base = clean.replace(/\.US$/i, "").replace(/\.(OQ|N|A)$/i, "");
    if (!base) return null;
    return `us${base}`;
  }

  return null;
}

async function fetchTencentQuotes(
  items: QuoteRequestItem[]
): Promise<Map<string, LiveQuoteResult>> {
  const result = new Map<string, LiveQuoteResult>();
  const codeToItems = new Map<string, QuoteRequestItem[]>();

  for (const item of items) {
    const code = toTencentCode(item.symbol, item.category);
    if (!code) continue;
    const list = codeToItems.get(code) ?? [];
    list.push(item);
    codeToItems.set(code, list);
  }

  if (codeToItems.size === 0) return result;

  const codes = Array.from(codeToItems.keys());
  const url = `https://qt.gtimg.cn/q=${codes.join(",")}`;

  try {
    const res = await universalRequest(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeoutMs: 6000,
      responseType: "arraybuffer",
    });
    if (!res.ok) return result;

    const buf = await res.arrayBuffer();
    const text = new TextDecoder("gbk").decode(buf);

    for (const rawLine of text.split(";")) {
      const line = rawLine.trim();
      if (!line) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;

      const varName = line.slice(0, eqIdx).trim();
      const code = varName.replace(/^v_/, "");
      const payload = line.slice(eqIdx + 1).replace(/^"|"$/g, "");
      const parts = payload.split("~");
      if (parts.length < 5) continue;

      const price = Number(parts[3]);
      const prevClose = Number(parts[4]);
      const timeStr = parts[30] || "实时";

      if (!Number.isFinite(price) || price <= 0) continue;

      const matched = codeToItems.get(code) ?? [];
      for (const item of matched) {
        result.set(item.id, {
          id: item.id,
          symbol: item.symbol,
          price,
          prevClose:
            Number.isFinite(prevClose) && prevClose > 0 ? prevClose : price,
          updatedAt: `${timeStr.slice(0, 16)} (腾讯)`,
          source: "Tencent",
        });
      }
    }
  } catch {
    // Fallback gracefully
  }

  return result;
}

async function fetchCryptoQuote(
  item: QuoteRequestItem
): Promise<LiveQuoteResult | null> {
  const raw = item.symbol.trim().toUpperCase();
  const base = raw
    .replace(/\/USDT?$/i, "")
    .replace(/-USDT?$/i, "")
    .replace(/USDT?$/i, "")
    .replace(/[^A-Z0-9]/g, "");
  if (!base) return null;

  if (base === "USDT" || base === "USDC") {
    return {
      id: item.id,
      symbol: item.symbol,
      price: 1,
      prevClose: 1,
      updatedAt: "稳定币锚定",
      source: "Peg",
    };
  }

  try {
    const pair = `${base}_USDT`;
    const res = await universalRequest(
      `https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${pair}`,
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        timeoutMs: 5000,
      }
    );
    if (!res.ok) return null;
    const arr = (await res.json()) as {
      last?: string;
      change_percentage?: string;
    }[];
    if (!Array.isArray(arr) || arr.length === 0 || !arr[0].last) return null;

    const price = Number(arr[0].last);
    const pct = Number(arr[0].change_percentage ?? 0);
    if (!Number.isFinite(price) || price <= 0) return null;

    const prevClose =
      Number.isFinite(pct) && pct !== -100
        ? Number((price / (1 + pct / 100)).toFixed(4))
        : price;

    return {
      id: item.id,
      symbol: item.symbol,
      price,
      prevClose,
      updatedAt: "7×24h 实时 (Gate)",
      source: "Gate.io",
    };
  } catch {
    return null;
  }
}

let cachedFx: { data: FXRates; expiresAt: number } | null = null;

async function fetchFXRates(): Promise<FXRates | null> {
  if (cachedFx && Date.now() < cachedFx.expiresAt) {
    return cachedFx.data;
  }
  try {
    const res = await universalRequest("https://open.er-api.com/v6/latest/USD", {
      timeoutMs: 5000,
    });
    if (!res.ok) return cachedFx?.data ?? null;
    const data = (await res.json()) as {
      rates?: { CNY?: number; HKD?: number };
    };
    const usdCny = data.rates?.CNY;
    const usdHkd = data.rates?.HKD;
    if (!usdCny || !usdHkd) return cachedFx?.data ?? null;

    const fx: FXRates = {
      USD_CNY: Number(usdCny.toFixed(4)),
      USD_HKD: Number(usdHkd.toFixed(4)),
      HKD_CNY: Number((usdCny / usdHkd).toFixed(4)),
    };
    cachedFx = { data: fx, expiresAt: Date.now() + 5 * 60 * 1000 };
    return fx;
  } catch {
    return cachedFx?.data ?? null;
  }
}

export async function fetchQuotesDirectly(
  holdings: QuoteRequestItem[]
): Promise<QuotesPayload> {
  const stockItems = holdings.filter(
    (h) =>
      h.category === "A_SHARE" ||
      h.category === "US_STOCK" ||
      h.category === "HK_STOCK"
  );
  const cryptoItems = holdings.filter((h) => h.category === "CRYPTO");

  const [tencentMap, fxRates, cryptoResults] = await Promise.all([
    fetchTencentQuotes(stockItems),
    fetchFXRates(),
    Promise.all(cryptoItems.map(fetchCryptoQuote)),
  ]);

  const quotes: Record<string, LiveQuoteResult> = {};
  for (const [id, q] of tencentMap.entries()) {
    quotes[id] = q;
  }
  for (const q of cryptoResults) {
    if (q) quotes[q.id] = q;
  }

  return {
    ok: true,
    timestamp: new Date().toISOString(),
    fxRates,
    quotes,
  };
}

export async function requestLiveQuotes(
  holdings: QuoteRequestItem[]
): Promise<QuotesPayload | null> {
  if (isNativeApp()) {
    return fetchQuotesDirectly(holdings);
  }
  const res = await fetch("/api/quotes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ holdings }),
  });
  if (!res.ok) return null;
  return (await res.json()) as QuotesPayload;
}
