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
    const base = clean.replace(/\.US$/i, "").replace(/\.(OQ|N|A)$/i, "");
    if (!base) return [];
    return [`105.${base}`, `106.${base}`, `107.${base}`];
  }

  return [];
}

function aggregateByYear(monthly: CandlePoint[]): CandlePoint[] {
  const groups = new Map<string, CandlePoint[]>();
  for (const c of monthly) {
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
  return out;
}

async function fetchEastmoneyKlines(
  secid: string,
  period: KlinePeriod,
  fq: AdjustMode
): Promise<CandlePoint[]> {
  const klt = kltFromPeriod(period);
  const fqt = fqtFromMode(fq);
  const limit = period === "year" ? 300 : 180;
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${encodeURIComponent(
    secid
  )}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=${klt}&fqt=${fqt}&end=20500101&lmt=${limit}`;

  try {
    const res = await universalRequest(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeoutMs: 5000,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: { klines?: string[] } };
    const lines = json.data?.klines;
    if (!Array.isArray(lines) || lines.length === 0) return [];

    const candles: CandlePoint[] = [];
    for (const line of lines) {
      const [rawTime, o, c, h, l, v] = line.split(",");
      const open = Number(o);
      const close = Number(c);
      const high = Number(h);
      const low = Number(l);
      const volume = Number(v ?? 0);
      if (
        !rawTime ||
        !Number.isFinite(open) ||
        !Number.isFinite(close) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low)
      ) {
        continue;
      }
      candles.push({
        time: rawTime,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(volume) ? volume : 0,
      });
    }

    if (period === "year") {
      return aggregateByYear(candles);
    }
    return candles;
  } catch {
    return [];
  }
}

async function fetchCryptoKlines(
  symbol: string,
  period: KlinePeriod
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
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${base}_USDT&interval=${intervalMap[period]}&limit=180`;

  try {
    const res = await universalRequest(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeoutMs: 5000,
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as string[][];
    if (!Array.isArray(rows)) return [];

    const seen = new Set<string>();
    const candles: CandlePoint[] = [];
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 6) continue;
      const tsSec = Number(r[0]);
      if (!Number.isFinite(tsSec)) continue;
      const time = new Date(tsSec * 1000).toISOString().slice(0, 10);
      if (seen.has(time)) continue;
      seen.add(time);

      const close = Number(r[2]);
      const high = Number(r[3]);
      const low = Number(r[4]);
      const open = Number(r[5]);
      const volume = Number(r[6] ?? 0);
      if (!Number.isFinite(open) || !Number.isFinite(close)) continue;

      candles.push({ time, open, high, low, close, volume });
    }
    candles.sort((a, b) => a.time.localeCompare(b.time));
    if (period === "year") {
      return aggregateByYear(candles);
    }
    return candles;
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
  let candles: CandlePoint[] = [];

  if (
    category === "A_SHARE" ||
    category === "US_STOCK" ||
    category === "HK_STOCK"
  ) {
    const secids = getEastmoneySecids(symbol, category);
    for (const secid of secids) {
      candles = await fetchEastmoneyKlines(secid, period, fq);
      if (candles.length > 0) break;
    }
  } else if (category === "CRYPTO") {
    candles = await fetchCryptoKlines(symbol, period);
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
