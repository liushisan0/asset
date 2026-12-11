import { AssetCategory, Currency } from "@/types/asset";
import { isNativeApp, universalRequest } from "@/lib/httpClient";

export interface SearchResultItem {
  symbol: string;
  name: string;
  category: AssetCategory;
  exchange: string;
  currency: Currency;
}

const POPULAR_ASSETS: SearchResultItem[] = [
  { symbol: "BTC/USDT", name: "Bitcoin", category: "CRYPTO", exchange: "Crypto", currency: "USD" },
  { symbol: "ETH/USDT", name: "Ethereum", category: "CRYPTO", exchange: "Crypto", currency: "USD" },
  { symbol: "SOL/USDT", name: "Solana", category: "CRYPTO", exchange: "Crypto", currency: "USD" },
  { symbol: "NVDA", name: "NVIDIA", category: "US_STOCK", exchange: "NASDAQ", currency: "USD" },
  { symbol: "AAPL", name: "Apple", category: "US_STOCK", exchange: "NASDAQ", currency: "USD" },
  { symbol: "MSFT", name: "Microsoft", category: "US_STOCK", exchange: "NASDAQ", currency: "USD" },
  { symbol: "TSLA", name: "Tesla", category: "US_STOCK", exchange: "NASDAQ", currency: "USD" },
  { symbol: "GOOGL", name: "Alphabet", category: "US_STOCK", exchange: "NASDAQ", currency: "USD" },
  { symbol: "AMZN", name: "Amazon", category: "US_STOCK", exchange: "NASDAQ", currency: "USD" },
  { symbol: "00700.HK", name: "腾讯控股", category: "HK_STOCK", exchange: "HKEX", currency: "HKD" },
  { symbol: "01810.HK", name: "小米集团-W", category: "HK_STOCK", exchange: "HKEX", currency: "HKD" },
  { symbol: "09988.HK", name: "阿里巴巴-W", category: "HK_STOCK", exchange: "HKEX", currency: "HKD" },
  { symbol: "600519.SH", name: "贵州茅台", category: "A_SHARE", exchange: "沪A", currency: "CNY" },
  { symbol: "300750.SZ", name: "宁德时代", category: "A_SHARE", exchange: "深A", currency: "CNY" },
  { symbol: "510300.SH", name: "沪深300ETF", category: "A_SHARE", exchange: "沪ETF", currency: "CNY" },
];

const CRYPTO_CATALOG: (SearchResultItem & { aliases: string[] })[] = [
  { symbol: "BTC/USDT", name: "Bitcoin", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["btc", "bitcoin", "比特币"] },
  { symbol: "ETH/USDT", name: "Ethereum", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["eth", "ethereum", "以太坊"] },
  { symbol: "SOL/USDT", name: "Solana", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["sol", "solana", "索拉纳"] },
  { symbol: "BNB/USDT", name: "BNB", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["bnb", "binance", "币安币"] },
  { symbol: "XRP/USDT", name: "Ripple XRP", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["xrp", "ripple", "瑞波"] },
  { symbol: "DOGE/USDT", name: "Dogecoin", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["doge", "dogecoin", "狗狗币"] },
  { symbol: "ADA/USDT", name: "Cardano", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["ada", "cardano", "艾达"] },
  { symbol: "AVAX/USDT", name: "Avalanche", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["avax", "avalanche"] },
  { symbol: "TON/USDT", name: "Toncoin", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["ton", "toncoin"] },
  { symbol: "SUI/USDT", name: "Sui", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["sui"] },
  { symbol: "LINK/USDT", name: "Chainlink", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["link", "chainlink"] },
  { symbol: "UNI/USDT", name: "Uniswap", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["uni", "uniswap"] },
  { symbol: "PEPE/USDT", name: "Pepe", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["pepe"] },
  { symbol: "LTC/USDT", name: "Litecoin", category: "CRYPTO", exchange: "Crypto", currency: "USD", aliases: ["ltc", "litecoin", "莱特币"] },
];

interface EastmoneySuggestRow {
  Code?: string;
  Name?: string;
  MktNum?: string;
  Classify?: string;
  SecurityTypeName?: string;
}

function mapEastmoneyRow(row: EastmoneySuggestRow): SearchResultItem | null {
  const code = row.Code?.trim();
  const name = row.Name?.trim();
  const mkt = row.MktNum?.trim();
  const classify = row.Classify?.trim();
  if (!code || !name) return null;

  if (classify === "AStock" || (classify === "Fund" && (mkt === "0" || mkt === "1"))) {
    const suffix = mkt === "1" ? ".SH" : mkt === "0" ? ".SZ" : ".BJ";
    return {
      symbol: `${code}${suffix}`,
      name,
      category: "A_SHARE",
      exchange: row.SecurityTypeName || (mkt === "1" ? "沪A" : "深A"),
      currency: "CNY",
    };
  }

  if (classify === "HK" || mkt === "116") {
    if (/[购沽牛熊界]/.test(name) && code.length === 5 && Number(code) >= 10000) {
      return null;
    }
    return {
      symbol: `${code.padStart(5, "0")}.HK`,
      name,
      category: "HK_STOCK",
      exchange: "HKEX",
      currency: "HKD",
    };
  }

  if (classify === "UsStock" || mkt === "105" || mkt === "106" || mkt === "107") {
    const ex = mkt === "105" ? "NASDAQ" : mkt === "106" ? "NYSE" : "US";
    return {
      symbol: code.toUpperCase(),
      name,
      category: "US_STOCK",
      exchange: ex,
      currency: "USD",
    };
  }

  return null;
}

export async function searchAssetsDirectly(
  q: string,
  catFilter = "ALL"
): Promise<{ ok: boolean; isHot: boolean; results: SearchResultItem[] }> {
  const trimmed = q.trim();

  if (!trimmed) {
    const filteredPopular =
      catFilter === "ALL"
        ? POPULAR_ASSETS
        : POPULAR_ASSETS.filter((item) => item.category === catFilter);
    return {
      ok: true,
      isHot: true,
      results: filteredPopular,
    };
  }

  const ql = trimmed.toLowerCase();
  const cryptoMatches: SearchResultItem[] =
    catFilter === "ALL" || catFilter === "CRYPTO"
      ? CRYPTO_CATALOG.filter(
          (c) =>
            c.symbol.toLowerCase().includes(ql) ||
            c.name.toLowerCase().includes(ql) ||
            c.aliases.some((a) => a.includes(ql))
        ).map(({ aliases: _aliases, ...rest }) => rest)
      : [];

  let stockMatches: SearchResultItem[] = [];
  if (catFilter !== "CRYPTO") {
    try {
      const url = `https://searchapi.eastmoney.com/api/suggest/get?input=${encodeURIComponent(
        trimmed
      )}&type=14&token=D43BF722C8E33BDC906FB84D85E726E8&count=16`;
      const res = await universalRequest(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        timeoutMs: 4500,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          QuotationCodeTable?: { Data?: EastmoneySuggestRow[] };
        };
        const rows = json.QuotationCodeTable?.Data ?? [];
        const seen = new Set<string>();
        for (const row of rows) {
          const mapped = mapEastmoneyRow(row);
          if (!mapped) continue;
          if (catFilter !== "ALL" && mapped.category !== catFilter) continue;
          if (seen.has(mapped.symbol)) continue;
          seen.add(mapped.symbol);
          stockMatches.push(mapped);
        }
      }
    } catch {
      stockMatches = POPULAR_ASSETS.filter(
        (p) =>
          p.category !== "CRYPTO" &&
          (catFilter === "ALL" || p.category === catFilter) &&
          (p.symbol.toLowerCase().includes(ql) ||
            p.name.toLowerCase().includes(ql))
      );
    }
  }

  return {
    ok: true,
    isHot: false,
    results: [...cryptoMatches, ...stockMatches].slice(0, 18),
  };
}

export async function requestAssetSearch(
  query: string,
  catFilter = "ALL"
): Promise<{ ok: boolean; isHot: boolean; results: SearchResultItem[] }> {
  if (isNativeApp()) {
    return searchAssetsDirectly(query, catFilter);
  }
  const res = await fetch(
    `/api/search?q=${encodeURIComponent(query)}&cat=${encodeURIComponent(
      catFilter
    )}`
  );
  if (!res.ok) return { ok: false, isHot: false, results: [] };
  const data = (await res.json()) as {
    ok?: boolean;
    isHot?: boolean;
    results?: SearchResultItem[];
  };
  return {
    ok: Boolean(data.ok),
    isHot: Boolean(data.isHot),
    results: Array.isArray(data.results) ? data.results : [],
  };
}
