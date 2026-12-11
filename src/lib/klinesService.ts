import { AssetCategory } from "@/types/asset";
import { isNativeApp, universalRequest } from "@/lib/httpClient";

export type KlinePeriod = "day" | "week" | "month" | "year";
export type AdjustMode = "qfq" | "none" | "hfq";

export interface CandlePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const klinesCache = new Map<
  string,
  { candles: CandlePoint[]; expiresAt: number }
>();

const usHfqMultiplierCache = new Map<
  string,
  { factor: number; expiresAt: number }
>();

function sanitizeCandles(raw: CandlePoint[]): CandlePoint[] {
  const byTime = new Map<string, CandlePoint>();
  for (const c of raw) {
    if (
      !c.time ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.close) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      c.open <= 0 ||
      c.close <= 0 ||
      c.high <= 0 ||
      c.low <= 0
    ) {
      continue;
    }
    const fixedHigh = Math.max(c.open, c.close, c.high, c.low);
    const fixedLow = Math.min(c.open, c.close, c.high, c.low);
    byTime.set(c.time, {
      time: c.time,
      open: c.open,
      high: fixedHigh,
      low: fixedLow,
      close: c.close,
      volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
    });
  }
  return Array.from(byTime.values()).sort((a, b) =>
    a.time.localeCompare(b.time)
  );
}

function aggregateByYear(monthly: CandlePoint[]): CandlePoint[] {
  const clean = sanitizeCandles(monthly);
  const groups = new Map<string, CandlePoint[]>();
  for (const c of clean) {
    const yr = String(c.time).slice(0, 4);
    const list = groups.get(yr) ?? [];
    list.push(c);
    groups.set(yr, list);
  }
  const out: CandlePoint[] = [];
  for (const [, list] of Array.from(groups.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const last = list[list.length - 1];
    out.push({
      time: last.time,
      open: list[0].open,
      high: Math.max(...list.map((c) => c.high)),
      low: Math.min(...list.map((c) => c.low)),
      close: last.close,
      volume: list.reduce((acc, c) => acc + c.volume, 0),
    });
  }
  return sanitizeCandles(out);
}

function isBenchmarkIndexSymbol(symbol: string): boolean {
  const clean = symbol.trim().toUpperCase();
  return (
    clean === "000300.SH" ||
    clean === "SH000300" ||
    clean === "HSI" ||
    clean === "HKHSI" ||
    clean === "SPX" ||
    clean === "US.INX" ||
    clean === ".INX"
  );
}

function getTencentKlineCodes(
  symbol: string,
  category: AssetCategory
): string[] {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return [];

  if (clean === "000300.SH" || clean === "SH000300") return ["sh000300"];
  if (clean === "HSI" || clean === "HKHSI") return ["hkHSI"];
  if (clean === "SPX" || clean === "US.INX" || clean === ".INX")
    return ["us.INX"];

  if (category === "A_SHARE") {
    if (clean.endsWith(".SH")) return [`sh${clean.slice(0, -3)}`];
    if (clean.endsWith(".SZ")) return [`sz${clean.slice(0, -3)}`];
    if (clean.endsWith(".BJ")) return [`bj${clean.slice(0, -3)}`];
    if (/^(6|5)\d{5}$/.test(clean)) return [`sh${clean}`];
    if (/^(0|1|2|3)\d{5}$/.test(clean)) return [`sz${clean}`];
    if (/^(4|8|9)\d{5}$/.test(clean)) return [`bj${clean}`];
    return [];
  }

  if (category === "HK_STOCK") {
    const base = clean.replace(/\.HK$/i, "").replace(/\D/g, "");
    return base ? [`hk${base.padStart(5, "0")}`] : [];
  }

  if (category === "US_STOCK") {
    const base = clean.replace(/\.US$/i, "").replace(/\.(OQ|N|AM|A)$/i, "");
    if (!base) return [];
    return [`us${base}.OQ`, `us${base}.N`, `us${base}.AM`, `us${base}`];
  }

  return [];
}

function getTencentEndpointPath(
  category: AssetCategory,
  fq: AdjustMode,
  isIndex: boolean
): string {
  // Tencent splits HK & US adjusted endpoints into hkfqkline / usfqkline,
  // while unadjusted ("none") and A-shares use fqkline.
  if (isIndex || fq === "none" || category === "A_SHARE") {
    return "fqkline/get";
  }
  if (category === "HK_STOCK") {
    return "hkfqkline/get";
  }
  if (category === "US_STOCK") {
    return fq === "qfq" ? "usfqkline/get" : "fqkline/get";
  }
  return "fqkline/get";
}

async function fetchTencentKlinesByCode(
  code: string,
  category: AssetCategory,
  period: KlinePeriod,
  fq: AdjustMode,
  isIndex: boolean,
  limitOverride?: number
): Promise<CandlePoint[]> {
  const tencentPeriod = period === "year" ? "month" : period;
  const limit =
    limitOverride ??
    (period === "year" ? 240 : period === "day" ? 260 : 180);

  const effectiveFq = isIndex ? "none" : fq;
  const endpoint = getTencentEndpointPath(category, effectiveFq, isIndex);
  const fqParam = effectiveFq === "none" ? "" : effectiveFq;
  const url = `https://web.ifzq.gtimg.cn/appstock/app/${endpoint}?param=${encodeURIComponent(
    `${code},${tencentPeriod},,,${limit},${fqParam}`
  )}`;

  try {
    const res = await universalRequest(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeoutMs: 6000,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Record<string, Record<string, unknown>>;
    };
    const entry = json?.data?.[code];
    if (!entry) return [];

    const candidateKeys =
      effectiveFq === "none"
        ? [tencentPeriod]
        : [`${effectiveFq}${tencentPeriod}`, tencentPeriod];

    let rows: unknown[] | null = null;
    for (const k of candidateKeys) {
      const val = entry[k];
      if (Array.isArray(val) && val.length > 0) {
        rows = val;
        break;
      }
    }
    if (!rows) return [];

    const parsed: CandlePoint[] = [];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const time = String(row[0] ?? "").trim();
      const open = Number(row[1]);
      const close = Number(row[2]);
      const high = Number(row[3]);
      const low = Number(row[4]);
      const volume = Number(row[5] ?? 0);
      parsed.push({ time, open, high, low, close, volume });
    }

    const clean = sanitizeCandles(parsed);
    if (period === "year") {
      return aggregateByYear(clean);
    }
    return clean;
  } catch {
    return [];
  }
}

async function getUsHfqMultiplier(code: string): Promise<number> {
  const cached = usHfqMultiplierCache.get(code);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.factor;
  }

  try {
    const [qfqMonths, noneMonths] = await Promise.all([
      fetchTencentKlinesByCode(code, "US_STOCK", "month", "qfq", false, 240),
      fetchTencentKlinesByCode(code, "US_STOCK", "month", "none", false, 240),
    ]);
    const noneByTime = new Map(noneMonths.map((c) => [c.time, c.close]));
    for (const q of qfqMonths) {
      const rawClose = noneByTime.get(q.time);
      if (rawClose && q.close > 0) {
        const factor = rawClose / q.close;
        if (Number.isFinite(factor) && factor > 0.1 && factor < 500) {
          usHfqMultiplierCache.set(code, {
            factor,
            expiresAt: Date.now() + 10 * 60 * 1000,
          });
          return factor;
        }
      }
    }
  } catch {
    // Fallback to 1
  }
  return 1;
}

function fqtFromMode(fq: AdjustMode): string {
  if (fq === "none") return "0";
  if (fq === "hfq") return "2";
  return "1";
}

function kltFromPeriod(period: KlinePeriod): string {
  if (period === "week") return "102";
  if (period === "month" || period === "year") return "103";
  return "101";
}

function getEastmoneySecids(symbol: string, category: AssetCategory): string[] {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return [];

  if (clean === "000300.SH" || clean === "SH000300") return ["1.000300"];
  if (clean === "HSI" || clean === "HKHSI") return ["100.HSI"];
  if (clean === "SPX" || clean === "US.INX" || clean === ".INX")
    return ["100.SPX"];

  if (category === "A_SHARE") {
    if (clean.endsWith(".SH")) return [`1.${clean.slice(0, -3)}`];
    if (clean.endsWith(".SZ")) return [`0.${clean.slice(0, -3)}`];
    if (clean.endsWith(".BJ")) return [`0.${clean.slice(0, -3)}`];
    if (/^(6|5)\d{5}$/.test(clean)) return [`1.${clean}`];
    if (/^(0|1|2|3|4|8|9)\d{5}$/.test(clean)) return [`0.${clean}`];
    return [];
  }

  if (category === "HK_STOCK") {
    const base = clean.replace(/\.HK$/i, "").replace(/\D/g, "");
    return base ? [`116.${base.padStart(5, "0")}`] : [];
  }

  if (category === "US_STOCK") {
    const base = clean.replace(/\.US$/i, "").replace(/\.(OQ|N|AM|A)$/i, "");
    if (!base) return [];
    return [`105.${base}`, `106.${base}`, `107.${base}`];
  }

  return [];
}

async function fetchEastmoneyKlines(
  secid: string,
  period: KlinePeriod,
  fq: AdjustMode,
  limitOverride?: number
): Promise<CandlePoint[]> {
  const klt = kltFromPeriod(period);
  const fqt = fqtFromMode(fq);
  const limit =
    limitOverride ??
    (period === "year" ? 240 : period === "day" ? 260 : 180);
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${encodeURIComponent(
    secid
  )}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=${klt}&fqt=${fqt}&end=20500101&lmt=${limit}`;

  try {
    const res = await universalRequest(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        Referer: "https://quote.eastmoney.com/",
      },
      timeoutMs: 4500,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: { klines?: string[] } };
    const lines = json.data?.klines;
    if (!Array.isArray(lines) || lines.length === 0) return [];

    const candles: CandlePoint[] = [];
    for (const line of lines) {
      const [rawTime, o, c, h, l, v] = line.split(",");
      candles.push({
        time: rawTime,
        open: Number(o),
        high: Number(h),
        low: Number(l),
        close: Number(c),
        volume: Number(v ?? 0),
      });
    }

    const clean = sanitizeCandles(candles);
    if (period === "year") {
      return aggregateByYear(clean);
    }
    return clean;
  } catch {
    return [];
  }
}

async function fetchCryptoKlines(
  symbol: string,
  period: KlinePeriod,
  limitOverride?: number
): Promise<CandlePoint[]> {
  const base = symbol
    .trim()
    .toUpperCase()
    .replace(/\/USDT?$/i, "")
    .replace(/-USDT?$/i, "")
    .replace(/USDT?$/i, "")
    .replace(/[^A-Z0-9]/g, "");
  if (!base || base === "USDT" || base === "USDC") return [];

  const intervalMap: Record<KlinePeriod, string> = {
    day: "1d",
    week: "7d",
    month: "30d",
    year: "30d",
  };
  const limit = limitOverride ?? (period === "day" ? 365 : 180);
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${base}_USDT&interval=${intervalMap[period]}&limit=${limit}`;

  try {
    const res = await universalRequest(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeoutMs: 5500,
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as string[][];
    if (!Array.isArray(rows)) return [];

    const candles: CandlePoint[] = [];
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 6) continue;
      const tsSec = Number(r[0]);
      if (!Number.isFinite(tsSec)) continue;
      const time = new Date(tsSec * 1000).toISOString().slice(0, 10);
      candles.push({
        time,
        close: Number(r[2]),
        high: Number(r[3]),
        low: Number(r[4]),
        open: Number(r[5]),
        volume: Number(r[6] ?? 0),
      });
    }

    const clean = sanitizeCandles(candles);
    if (period === "year") {
      return aggregateByYear(clean);
    }
    return clean;
  } catch {
    return [];
  }
}

export async function fetchKlinesDirectly(
  symbol: string,
  category: AssetCategory,
  period: KlinePeriod,
  fq: AdjustMode
): Promise<CandlePoint[]> {
  const cacheKey = `${symbol.trim().toUpperCase()}|${category}|${period}|${fq}`;
  const cached = klinesCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.candles;
  }

  let candles: CandlePoint[] = [];
  const isIndex = isBenchmarkIndexSymbol(symbol);

  if (
    category === "A_SHARE" ||
    category === "US_STOCK" ||
    category === "HK_STOCK"
  ) {
    const tencentCodes = getTencentKlineCodes(symbol, category);
    let bestTencent: CandlePoint[] = [];
    let bestCode = tencentCodes[0] ?? "";

    // For US backward adjust (hfq), Tencent usfqkline only offers qfq,
    // so fetch qfq and multiply by cumulative split/dividend factor from 20Y monthly ratio
    const queryFq: AdjustMode =
      category === "US_STOCK" && fq === "hfq" && !isIndex ? "qfq" : fq;

    for (const code of tencentCodes) {
      const pts = await fetchTencentKlinesByCode(
        code,
        category,
        period,
        queryFq,
        isIndex
      );
      if (pts.length > bestTencent.length) {
        bestTencent = pts;
        bestCode = code;
      }
      if (pts.length >= 8) break;
    }

    if (
      category === "US_STOCK" &&
      fq === "hfq" &&
      !isIndex &&
      bestTencent.length > 0 &&
      bestCode
    ) {
      const factor = await getUsHfqMultiplier(bestCode);
      if (Math.abs(factor - 1) > 0.001) {
        bestTencent = bestTencent.map((c) => ({
          ...c,
          open: Number((c.open * factor).toFixed(4)),
          high: Number((c.high * factor).toFixed(4)),
          low: Number((c.low * factor).toFixed(4)),
          close: Number((c.close * factor).toFixed(4)),
        }));
      }
    }

    // If QFQ stripped all historical years on long-horizon year charts, fallback to unadjusted
    if (bestTencent.length < 3 && fq === "qfq" && period === "year") {
      for (const code of tencentCodes) {
        const pts = await fetchTencentKlinesByCode(
          code,
          category,
          period,
          "none",
          isIndex
        );
        if (pts.length > bestTencent.length) {
          bestTencent = pts;
        }
        if (pts.length >= 5) break;
      }
    }

    candles = bestTencent;

    // Fallback: Eastmoney if Tencent returned sparse data
    if (candles.length < 3) {
      const secids = getEastmoneySecids(symbol, category);
      for (const secid of secids) {
        const em = await fetchEastmoneyKlines(secid, period, fq);
        if (em.length > candles.length) {
          candles = em;
        }
        if (candles.length >= 5) break;
      }
    }
  } else if (category === "CRYPTO") {
    candles = await fetchCryptoKlines(symbol, period);
  }

  if (candles.length > 0) {
    const ttl = period === "day" ? 60_000 : 300_000;
    klinesCache.set(cacheKey, { candles, expiresAt: Date.now() + ttl });
  }

  return candles;
}

export async function requestKlines(
  symbol: string,
  category: AssetCategory,
  period: KlinePeriod,
  fq: AdjustMode
): Promise<{ ok: boolean; candles: CandlePoint[] }> {
  if (isNativeApp()) {
    const candles = await fetchKlinesDirectly(symbol, category, period, fq);
    return { ok: true, candles };
  }
  const res = await fetch(
    `/api/klines?symbol=${encodeURIComponent(
      symbol
    )}&category=${category}&period=${period}&fq=${fq}`
  );
  if (!res.ok) return { ok: false, candles: [] };
  const json = (await res.json()) as {
    ok?: boolean;
    candles?: CandlePoint[];
  };
  return {
    ok: Boolean(json.ok),
    candles: Array.isArray(json.candles) ? json.candles : [],
  };
}
