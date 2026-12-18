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

type MarketSession = "PRE" | "REGULAR" | "POST" | "OVERNIGHT" | "CLOSED";

function getZonedClock(timeZone: string): { weekday: number; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const wdStr = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    const wdMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return {
      weekday: wdMap[wdStr] ?? 1,
      minutes: hour * 60 + minute,
    };
  } catch {
    return { weekday: 1, minutes: 600 };
  }
}

function getUsMarketSession(): MarketSession {
  const { weekday, minutes } = getZonedClock("America/New_York");
  // Saturday all day or Sunday before 20:00 ET overnight open
  if (weekday === 6) return "CLOSED";
  if (weekday === 0) return minutes >= 20 * 60 ? "OVERNIGHT" : "CLOSED";
  // Friday after 20:00 ET is closed for the weekend
  if (weekday === 5 && minutes >= 20 * 60) return "CLOSED";

  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return "PRE";
  if (minutes >= 9 * 60 + 30 && minutes < 16 * 60) return "REGULAR";
  if (minutes >= 16 * 60 && minutes < 20 * 60) return "POST";
  return "OVERNIGHT";
}

function getHkMarketSession(): MarketSession {
  const { weekday, minutes } = getZonedClock("Asia/Hong_Kong");
  if (weekday === 0 || weekday === 6) return "CLOSED";
  if (minutes >= 9 * 60 && minutes < 9 * 60 + 30) return "PRE";
  if (
    (minutes >= 9 * 60 + 30 && minutes < 12 * 60) ||
    (minutes >= 13 * 60 && minutes < 16 * 60)
  ) {
    return "REGULAR";
  }
  if (minutes >= 16 * 60 && minutes <= 16 * 60 + 12) return "POST";
  return "CLOSED";
}

const SESSION_LABEL: Record<MarketSession, string> = {
  PRE: "盘前",
  REGULAR: "盘中",
  POST: "盘后",
  OVERNIGHT: "夜盘",
  CLOSED: "收盘",
};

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

function toSinaCode(symbol: string, category: AssetCategory): string | null {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  if (category === "US_STOCK") {
    const base = clean
      .replace(/\.US$/i, "")
      .replace(/\.(OQ|N|A)$/i, "")
      .toLowerCase();
    return base ? `gb_${base}` : null;
  }

  if (category === "HK_STOCK") {
    const base = clean.replace(/\.HK$/i, "").replace(/\D/g, "");
    return base ? `rt_hk${base.padStart(5, "0")}` : null;
  }

  return null;
}

function toYahooSymbol(symbol: string, category: AssetCategory): string | null {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  if (category === "US_STOCK") {
    const base = clean.replace(/\.US$/i, "").replace(/\.(OQ|N|A)$/i, "");
    return base ? base.replace(/\./g, "-") : null;
  }

  if (category === "HK_STOCK") {
    const digits = clean.replace(/\.HK$/i, "").replace(/\D/g, "");
    if (!digits) return null;
    // Yahoo Finance expects 4-digit HK codes like 0700.HK (or 5 digits for >= 10000)
    const normalized =
      digits.length > 4 ? digits.replace(/^0+/, "").padStart(4, "0") : digits.padStart(4, "0");
    return `${normalized}.HK`;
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
  const hkSession = getHkMarketSession();
  const usSession = getUsMarketSession();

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

      let price = Number(parts[3]);
      const prevClose = Number(parts[4]);
      const timeStr = parts[30] || "实时";
      let sessionTag = "";

      // During HK pre-open / closing auction, parts[3] may stay at prevClose while bid/ask (parts[9]/parts[10]) reflect IEP
      if (
        code.startsWith("hk") &&
        (hkSession === "PRE" || hkSession === "POST") &&
        Number.isFinite(prevClose) &&
        prevClose > 0 &&
        Math.abs(price - prevClose) < 1e-6
      ) {
        const bid1 = Number(parts[9]);
        const ask1 = Number(parts[10]);
        if (
          Number.isFinite(bid1) &&
          Number.isFinite(ask1) &&
          bid1 > 0 &&
          ask1 > 0 &&
          Math.abs(bid1 - ask1) / bid1 < 0.03
        ) {
          price = Number(((bid1 + ask1) / 2).toFixed(4));
          sessionTag = hkSession === "PRE" ? "竞价 · " : "收市竞价 · ";
        }
      }

      // During US extended / closed hours, parts[3] stays at regular close while bid1 (parts[9]) & ask1 (parts[19]) reflect live extended quotes
      if (code.startsWith("us") && usSession !== "REGULAR" && parts.length >= 20) {
        const bid1 = Number(parts[9]);
        const ask1 = Number(parts[19]);
        if (
          Number.isFinite(bid1) &&
          Number.isFinite(ask1) &&
          bid1 > 0 &&
          ask1 > 0 &&
          Math.abs(bid1 - ask1) / bid1 < 0.03
        ) {
          const mid = Number(((bid1 + ask1) / 2).toFixed(4));
          if (Math.abs(mid - price) > 1e-4) {
            price = mid;
            sessionTag =
              usSession === "CLOSED"
                ? "盘后 · "
                : `${SESSION_LABEL[usSession]} · `;
          }
        }
      }

      if (!Number.isFinite(price) || price <= 0) continue;

      const matched = codeToItems.get(code) ?? [];
      for (const item of matched) {
        result.set(item.id, {
          id: item.id,
          symbol: item.symbol,
          price,
          prevClose:
            Number.isFinite(prevClose) && prevClose > 0 ? prevClose : price,
          updatedAt: `${sessionTag}${timeStr.slice(0, 16)} (腾讯)`,
          source: "Tencent",
        });
      }
    }
  } catch {
    // Fallback gracefully
  }

  return result;
}

async function fetchSinaExtendedQuotes(
  items: QuoteRequestItem[]
): Promise<Map<string, LiveQuoteResult>> {
  const result = new Map<string, LiveQuoteResult>();
  const codeToItems = new Map<string, QuoteRequestItem[]>();

  for (const item of items) {
    const code = toSinaCode(item.symbol, item.category);
    if (!code) continue;
    const list = codeToItems.get(code) ?? [];
    list.push(item);
    codeToItems.set(code, list);
  }

  if (codeToItems.size === 0) return result;

  const codes = Array.from(codeToItems.keys());
  const url = `https://hq.sinajs.cn/list=${codes.join(",")}`;
  const usSession = getUsMarketSession();
  const hkSession = getHkMarketSession();

  try {
    const res = await universalRequest(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        Referer: "https://finance.sina.com.cn",
      },
      timeoutMs: 5000,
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
      const code = varName.replace(/^var\s+hq_str_/, "").replace(/^hq_str_/, "");
      const payload = line.slice(eqIdx + 1).replace(/^"|"$/g, "");
      if (!payload) continue;
      const parts = payload.split(",");

      const matched = codeToItems.get(code) ?? [];
      if (matched.length === 0) continue;

      if (code.startsWith("gb_") && parts.length >= 4) {
        const regularPrice = Number(parts[1]);
        const extPrice = parts.length >= 22 ? Number(parts[21]) : NaN;
        const hasExtPrice = Number.isFinite(extPrice) && extPrice > 0;
        const useExtPrice = usSession !== "REGULAR" && hasExtPrice;
        const price = useExtPrice ? extPrice : regularPrice;
        const pct = Number(parts[2]);
        const rawPrev = Number(parts[26]);
        if (!Number.isFinite(price) || price <= 0) continue;

        const prevClose =
          Number.isFinite(rawPrev) && rawPrev > 0
            ? rawPrev
            : Number.isFinite(pct) && pct !== -100 && Number.isFinite(regularPrice) && regularPrice > 0
            ? Number((regularPrice / (1 + pct / 100)).toFixed(4))
            : price;
        const extTimePart = (parts[24] || "").trim();
        const timePart =
          useExtPrice && extTimePart
            ? extTimePart
            : (parts[3] || "").trim().slice(0, 16);
        const sessionLabel = useExtPrice
          ? usSession === "CLOSED"
            ? "盘后"
            : SESSION_LABEL[usSession]
          : SESSION_LABEL[usSession];

        for (const item of matched) {
          result.set(item.id, {
            id: item.id,
            symbol: item.symbol,
            price,
            prevClose,
            updatedAt: `${sessionLabel} ${timePart} (新浪)`.trim(),
            source: "Sina",
          });
        }
      } else if (code.startsWith("rt_hk") && parts.length >= 11) {
        let price = Number(parts[6]);
        const prevClose = Number(parts[3]);
        const bid1 = Number(parts[9]);
        const ask1 = Number(parts[10]);

        if (
          (hkSession === "PRE" || hkSession === "POST") &&
          (!Number.isFinite(price) ||
            price <= 0 ||
            (Number.isFinite(prevClose) && Math.abs(price - prevClose) < 1e-6)) &&
          Number.isFinite(bid1) &&
          Number.isFinite(ask1) &&
          bid1 > 0 &&
          ask1 > 0 &&
          Math.abs(bid1 - ask1) / bid1 < 0.03
        ) {
          price = Number(((bid1 + ask1) / 2).toFixed(4));
        }

        if (!Number.isFinite(price) || price <= 0) continue;
        const timePart = (parts[18] || "").trim().slice(0, 8);
        const sessionLabel =
          hkSession === "PRE"
            ? "竞价"
            : hkSession === "POST"
            ? "收市竞价"
            : SESSION_LABEL[hkSession];

        for (const item of matched) {
          result.set(item.id, {
            id: item.id,
            symbol: item.symbol,
            price,
            prevClose:
              Number.isFinite(prevClose) && prevClose > 0 ? prevClose : price,
            updatedAt: `${sessionLabel} ${timePart} (新浪)`.trim(),
            source: "Sina",
          });
        }
      }
    }
  } catch {
    // Fallback gracefully
  }

  return result;
}

interface YahooExtendedQuote {
  price: number;
  prevClose: number;
  session: MarketSession;
  timestampSec: number;
}

async function fetchYahooExtendedQuote(
  item: QuoteRequestItem
): Promise<{ id: string; quote: YahooExtendedQuote } | null> {
  const yahooSym = toYahooSymbol(item.symbol, item.category);
  if (!yahooSym) return null;

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSym
    )}?range=1d&interval=1m&includePrePost=true`;
    const res = await universalRequest(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeoutMs: 3500,
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            marketState?: string;
            regularMarketPrice?: number;
            regularMarketTime?: number;
            preMarketPrice?: number;
            preMarketTime?: number;
            postMarketPrice?: number;
            postMarketTime?: number;
            overnightMarketPrice?: number;
            overnightMarketTime?: number;
            chartPreviousClose?: number;
            previousClose?: number;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              close?: Array<number | null>;
            }>;
          };
        }>;
      };
    };

    const entry = json.chart?.result?.[0];
    const meta = entry?.meta;
    if (!meta) return null;

    const candidates: Array<{
      price: number;
      time: number;
      session: MarketSession;
    }> = [];

    if (
      typeof meta.regularMarketPrice === "number" &&
      meta.regularMarketPrice > 0
    ) {
      candidates.push({
        price: meta.regularMarketPrice,
        time: meta.regularMarketTime ?? 0,
        session: "REGULAR",
      });
    }
    if (typeof meta.preMarketPrice === "number" && meta.preMarketPrice > 0) {
      candidates.push({
        price: meta.preMarketPrice,
        time: meta.preMarketTime ?? 0,
        session: "PRE",
      });
    }
    if (typeof meta.postMarketPrice === "number" && meta.postMarketPrice > 0) {
      candidates.push({
        price: meta.postMarketPrice,
        time: meta.postMarketTime ?? 0,
        session: "POST",
      });
    }
    if (
      typeof meta.overnightMarketPrice === "number" &&
      meta.overnightMarketPrice > 0
    ) {
      candidates.push({
        price: meta.overnightMarketPrice,
        time: meta.overnightMarketTime ?? 0,
        session: "OVERNIGHT",
      });
    }

    // Check latest 1m extended-hours bar if newer than meta timestamps
    const timestamps = entry?.timestamp;
    const closes = entry?.indicators?.quote?.[0]?.close;
    if (Array.isArray(timestamps) && Array.isArray(closes)) {
      for (let i = timestamps.length - 1; i >= 0; i--) {
        const c = closes[i];
        const t = timestamps[i];
        if (typeof c === "number" && Number.isFinite(c) && c > 0 && t > 0) {
          const state = (meta.marketState ?? "").toUpperCase();
          const barSession: MarketSession = state.includes("PRE")
            ? "PRE"
            : state.includes("POST")
            ? "POST"
            : item.category === "US_STOCK"
            ? getUsMarketSession()
            : getHkMarketSession();
          candidates.push({
            price: c,
            time: t,
            session: barSession,
          });
          break;
        }
      }
    }

    if (candidates.length === 0) return null;

    // Pick candidate with freshest timestamp
    candidates.sort((a, b) => b.time - a.time);
    const best = candidates[0];
    const prevClose =
      typeof meta.chartPreviousClose === "number" && meta.chartPreviousClose > 0
        ? meta.chartPreviousClose
        : typeof meta.previousClose === "number" && meta.previousClose > 0
        ? meta.previousClose
        : best.price;

    return {
      id: item.id,
      quote: {
        price: Number(best.price.toFixed(4)),
        prevClose: Number(prevClose.toFixed(4)),
        session: best.session,
        timestampSec: best.time,
      },
    };
  } catch {
    return null;
  }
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

async function fetchSinaFXRates(): Promise<FXRates | null> {
  try {
    const res = await universalRequest(
      "https://hq.sinajs.cn/list=fx_susdcny,fx_susdhkd,fx_shkdcny",
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          Referer: "https://finance.sina.com.cn",
        },
        timeoutMs: 4000,
        responseType: "arraybuffer",
      }
    );
    if (!res.ok) return null;

    const buf = await res.arrayBuffer();
    const text = new TextDecoder("gbk").decode(buf);
    const rates: Record<string, number> = {};

    for (const rawLine of text.split(";")) {
      const line = rawLine.trim();
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const code = line
        .slice(0, eqIdx)
        .trim()
        .replace(/^var\s+hq_str_/, "")
        .replace(/^hq_str_/, "");
      const payload = line.slice(eqIdx + 1).replace(/^"|"$/g, "");
      if (!payload) continue;
      const parts = payload.split(",");
      const val = Number(parts[1]);
      if (Number.isFinite(val) && val > 0) {
        rates[code] = val;
      }
    }

    const usdCny = rates["fx_susdcny"];
    const usdHkd = rates["fx_susdhkd"];
    if (!usdCny || !usdHkd) return null;

    const hkdCny = rates["fx_shkdcny"] || usdCny / usdHkd;
    return {
      USD_CNY: Number(usdCny.toFixed(4)),
      USD_HKD: Number(usdHkd.toFixed(4)),
      HKD_CNY: Number(hkdCny.toFixed(4)),
    };
  } catch {
    return null;
  }
}

async function fetchTencentFXRates(): Promise<FXRates | null> {
  try {
    const res = await universalRequest(
      "https://qt.gtimg.cn/q=whUSDCNY,whUSDHKD,whHKDCNY",
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        timeoutMs: 4000,
        responseType: "arraybuffer",
      }
    );
    if (!res.ok) return null;

    const buf = await res.arrayBuffer();
    const text = new TextDecoder("gbk").decode(buf);
    const rates: Record<string, number> = {};

    for (const rawLine of text.split(";")) {
      const line = rawLine.trim();
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const code = line.slice(0, eqIdx).trim().replace(/^v_/, "");
      const payload = line.slice(eqIdx + 1).replace(/^"|"$/g, "");
      const parts = payload.split("~");
      const val = Number(parts[3]);
      if (Number.isFinite(val) && val > 0) {
        rates[code] = val;
      }
    }

    const usdCny = rates["whUSDCNY"];
    const usdHkd = rates["whUSDHKD"];
    if (!usdCny || !usdHkd) return null;

    const hkdCny = rates["whHKDCNY"] || usdCny / usdHkd;
    return {
      USD_CNY: Number(usdCny.toFixed(4)),
      USD_HKD: Number(usdHkd.toFixed(4)),
      HKD_CNY: Number(hkdCny.toFixed(4)),
    };
  } catch {
    return null;
  }
}

async function fetchFXRates(): Promise<FXRates | null> {
  if (cachedFx && Date.now() < cachedFx.expiresAt) {
    return cachedFx.data;
  }

  const liveFx =
    (await fetchSinaFXRates()) ?? (await fetchTencentFXRates());
  if (liveFx) {
    cachedFx = { data: liveFx, expiresAt: Date.now() + 1500 };
    return liveFx;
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
    cachedFx = { data: fx, expiresAt: Date.now() + 60 * 1000 };
    return fx;
  } catch {
    return cachedFx?.data ?? null;
  }
}

function formatEpochTime(sec: number): string {
  if (!sec || sec <= 0) return "实时";
  try {
    return new Date(sec * 1000).toLocaleTimeString("zh-CN", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "实时";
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
  const extendedItems = holdings.filter(
    (h) => h.category === "US_STOCK" || h.category === "HK_STOCK"
  );
  const cryptoItems = holdings.filter((h) => h.category === "CRYPTO");

  const [tencentMap, sinaMap, yahooResults, fxRates, cryptoResults] =
    await Promise.all([
      fetchTencentQuotes(stockItems),
      fetchSinaExtendedQuotes(extendedItems),
      Promise.all(extendedItems.map(fetchYahooExtendedQuote)),
      fetchFXRates(),
      Promise.all(cryptoItems.map(fetchCryptoQuote)),
    ]);

  const yahooMap = new Map<string, YahooExtendedQuote>();
  for (const r of yahooResults) {
    if (r) yahooMap.set(r.id, r.quote);
  }

  const usSession = getUsMarketSession();
  const hkSession = getHkMarketSession();
  const quotes: Record<string, LiveQuoteResult> = {};

  for (const item of stockItems) {
    const tencent = tencentMap.get(item.id);
    const sina = sinaMap.get(item.id);
    const yahoo = yahooMap.get(item.id);

    if (item.category === "A_SHARE") {
      if (tencent) quotes[item.id] = tencent;
      continue;
    }

    if (item.category === "US_STOCK") {
      const isExtended =
        usSession === "PRE" ||
        usSession === "POST" ||
        usSession === "OVERNIGHT";
      const basePrevClose =
        tencent?.prevClose ?? yahoo?.prevClose ?? sina?.prevClose;

      if (isExtended) {
        // In OVERNIGHT (20:00-04:00 ET), prefer Yahoo overnight if available, else Sina (extended price parts[21]), else Yahoo post/pre, else Tencent bid/ask
        if (
          usSession === "OVERNIGHT" &&
          yahoo?.session === "OVERNIGHT" &&
          yahoo.price > 0
        ) {
          quotes[item.id] = {
            id: item.id,
            symbol: item.symbol,
            price: yahoo.price,
            prevClose: basePrevClose ?? yahoo.prevClose,
            updatedAt: `夜盘 ${formatEpochTime(yahoo.timestampSec)} (Yahoo)`,
            source: "Yahoo",
          };
          continue;
        }

        if (sina && sina.price > 0) {
          quotes[item.id] = {
            ...sina,
            prevClose: basePrevClose ?? sina.prevClose,
          };
          continue;
        }

        if (
          (usSession === "PRE" || usSession === "POST") &&
          yahoo &&
          yahoo.session === usSession &&
          yahoo.price > 0
        ) {
          quotes[item.id] = {
            id: item.id,
            symbol: item.symbol,
            price: yahoo.price,
            prevClose: basePrevClose ?? yahoo.prevClose,
            updatedAt: `${SESSION_LABEL[yahoo.session]} ${formatEpochTime(
              yahoo.timestampSec
            )} (Yahoo)`,
            source: "Yahoo",
          };
          continue;
        }
      }

      // When market is CLOSED (e.g. weekend), prefer Sina extended price or Yahoo's freshest extended session price
      if (usSession === "CLOSED") {
        if (sina && sina.price > 0) {
          quotes[item.id] = {
            ...sina,
            prevClose: basePrevClose ?? sina.prevClose,
          };
          continue;
        }
        if (yahoo && yahoo.session !== "REGULAR" && yahoo.price > 0) {
          quotes[item.id] = {
            id: item.id,
            symbol: item.symbol,
            price: yahoo.price,
            prevClose: basePrevClose ?? yahoo.prevClose,
            updatedAt: `${SESSION_LABEL[yahoo.session]} ${formatEpochTime(
              yahoo.timestampSec
            )} (Yahoo)`,
            source: "Yahoo",
          };
          continue;
        }
      }

      // Regular hours or fallback (Tencent -> Sina -> Yahoo)
      if (tencent) {
        quotes[item.id] = tencent;
      } else if (sina) {
        quotes[item.id] = sina;
      } else if (yahoo) {
        quotes[item.id] = {
          id: item.id,
          symbol: item.symbol,
          price: yahoo.price,
          prevClose: yahoo.prevClose,
          updatedAt: `${SESSION_LABEL[yahoo.session]} ${formatEpochTime(
            yahoo.timestampSec
          )} (Yahoo)`,
          source: "Yahoo",
        };
      }
      continue;
    }

    if (item.category === "HK_STOCK") {
      const basePrevClose =
        tencent?.prevClose ?? sina?.prevClose ?? yahoo?.prevClose;

      if (hkSession === "PRE" || hkSession === "POST") {
        if (yahoo && yahoo.session === hkSession && yahoo.price > 0) {
          quotes[item.id] = {
            id: item.id,
            symbol: item.symbol,
            price: yahoo.price,
            prevClose: basePrevClose ?? yahoo.prevClose,
            updatedAt: `${
              hkSession === "PRE" ? "竞价" : "收市竞价"
            } ${formatEpochTime(yahoo.timestampSec)} (Yahoo)`,
            source: "Yahoo",
          };
          continue;
        }
        if (
          sina &&
          sina.price > 0 &&
          (!tencent || Math.abs(sina.price - tencent.price) > 1e-4)
        ) {
          quotes[item.id] = {
            ...sina,
            prevClose: basePrevClose ?? sina.prevClose,
          };
          continue;
        }
      }

      if (tencent) {
        quotes[item.id] = tencent;
      } else if (sina) {
        quotes[item.id] = sina;
      } else if (yahoo) {
        quotes[item.id] = {
          id: item.id,
          symbol: item.symbol,
          price: yahoo.price,
          prevClose: yahoo.prevClose,
          updatedAt: `${SESSION_LABEL[yahoo.session]} ${formatEpochTime(
            yahoo.timestampSec
          )} (Yahoo)`,
          source: "Yahoo",
        };
      }
    }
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
