import {
  Account,
  AssetHolding,
  PortfolioSnapshot,
  PortfolioState,
  PricePoint,
} from "@/types/asset";

function generateSeries(
  startDate: string,
  days: number,
  startPrice: number,
  endPrice: number,
  volatility: number,
  seed: number
): PricePoint[] {
  const points: PricePoint[] = [];
  const start = new Date(startDate);
  let val = startPrice;
  const stepDrift = (endPrice - startPrice) / Math.max(days - 1, 1);

  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");

    if (i === days - 1) {
      val = endPrice;
    } else if (i > 0) {
      const wave =
        Math.sin((i + seed) * 0.42) * volatility * 0.55 +
        Math.cos((i * 1.3 + seed) * 0.27) * volatility * 0.45;
      val = Math.max(startPrice * 0.4, val + stepDrift + startPrice * wave);
    }

    points.push({
      time: `${yyyy}-${mm}-${dd}`,
      value: Number(val.toFixed(4)),
    });
  }
  return points;
}

function generatePortfolioHistory(days = 180): PortfolioSnapshot[] {
  const snapshots: PortfolioSnapshot[] = [];
  const start = new Date("2026-06-14");
  let twr = 100;
  let csi = 100;
  let spx = 100;
  let hsi = 100;
  let netWorth = 1050000;

  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");

    const rTwr =
      0.001 +
      Math.sin(i * 0.19) * 0.0065 +
      Math.cos(i * 0.43) * 0.0038;
    const rCsi =
      0.0005 +
      Math.sin(i * 0.21 + 1.1) * 0.0075 +
      Math.cos(i * 0.37) * 0.004;
    const rSpx =
      0.0009 +
      Math.sin(i * 0.16 + 0.4) * 0.0055 +
      Math.cos(i * 0.31) * 0.003;
    const rHsi =
      0.0007 +
      Math.sin(i * 0.24 + 2.0) * 0.0085 +
      Math.cos(i * 0.49) * 0.0045;

    if (i > 0) {
      twr *= 1 + rTwr;
      csi *= 1 + rCsi;
      spx *= 1 + rSpx;
      hsi *= 1 + rHsi;
      netWorth = netWorth * (1 + rTwr);
    }

    snapshots.push({
      date: `${yyyy}-${mm}-${dd}`,
      netWorthCNY: Math.round(netWorth),
      twrIndex: Number(twr.toFixed(2)),
      csi300Index: Number(csi.toFixed(2)),
      sp500Index: Number(spx.toFixed(2)),
      hsiIndex: Number(hsi.toFixed(2)),
    });
  }
  return snapshots;
}

export const DEFAULT_ACCOUNTS: Account[] = [
  {
    id: "acc-eastmoney",
    name: "东方财富证券",
    institution: "东方财富",
    marketFocus: "A股",
    currency: "CNY",
  },
  {
    id: "acc-futu",
    name: "富途牛牛",
    institution: "富途证券",
    marketFocus: "港股 / 美股",
    currency: "HKD",
  },
  {
    id: "acc-ibkr",
    name: "Interactive Brokers",
    institution: "盈透证券",
    marketFocus: "美股",
    currency: "USD",
  },
  {
    id: "acc-crypto",
    name: "Binance / 冷钱包",
    institution: "数字资产钱包",
    marketFocus: "Crypto",
    currency: "USD",
  },
  {
    id: "acc-cash",
    name: "现金储备账户",
    institution: "银行活期 / 货币资金",
    marketFocus: "现金",
    currency: "CNY",
  },
];

export const DEFAULT_HOLDINGS: AssetHolding[] = [
  {
    id: "h-btc",
    symbol: "BTC/USDT",
    name: "Bitcoin",
    category: "CRYPTO",
    subType: "现货",
    currency: "USD",
    accountId: "acc-crypto",
    quantity: 0.48,
    avgCost: 43500,
    avgBuyFxToCNY: 6.72,
    currentPrice: 48230.1,
    prevClosePrice: 49622.26,
    dividendsReceived: 0,
    realizedPnl: 3100,
    riskLevel: "HIGH",
    sector: "Crypto",
    updatedAt: "7×24h 实时",
    priceHistory: generateSeries("2026-06-14", 180, 41200, 48230.1, 0.038, 29),
    transactions: [
      {
        id: "tx-15",
        assetId: "h-btc",
        type: "BUY",
        date: "2026-06-30",
        quantity: 0.35,
        price: 41800,
        fee: 18,
        currency: "USD",
        fxRateToCNY: 6.71,
        note: "冷钱包定投",
      },
      {
        id: "tx-16",
        assetId: "h-btc",
        type: "BUY",
        date: "2026-10-03",
        quantity: 0.13,
        price: 48076,
        fee: 12,
        currency: "USD",
        fxRateToCNY: 6.73,
        note: "突破加仓",
      },
    ],
  },
  {
    id: "h-eth",
    symbol: "ETH/USDT",
    name: "Ethereum",
    category: "CRYPTO",
    subType: "现货",
    currency: "USD",
    accountId: "acc-crypto",
    quantity: 4.5,
    avgCost: 1380,
    avgBuyFxToCNY: 6.71,
    currentPrice: 1478.98,
    prevClosePrice: 1522.5,
    dividendsReceived: 0,
    realizedPnl: 0,
    riskLevel: "HIGH",
    sector: "Crypto",
    updatedAt: "7×24h 实时",
    priceHistory: generateSeries("2026-06-14", 180, 1320, 1478.98, 0.04, 17),
    transactions: [],
  },
  {
    id: "h-nvda",
    symbol: "NVDA",
    name: "NVIDIA Corporation",
    category: "US_STOCK",
    subType: "NASDAQ",
    currency: "USD",
    accountId: "acc-ibkr",
    quantity: 260,
    avgCost: 112.4,
    avgBuyFxToCNY: 6.72,
    currentPrice: 132.82,
    prevClosePrice: 129.86,
    dividendsReceived: 42,
    realizedPnl: 1850,
    riskLevel: "HIGH",
    sector: "AI / 半导体",
    updatedAt: "美股收盘",
    priceHistory: generateSeries("2026-06-14", 180, 106, 132.82, 0.032, 7),
    transactions: [
      {
        id: "tx-6",
        assetId: "h-nvda",
        type: "BUY",
        date: "2026-07-02",
        quantity: 200,
        price: 109.2,
        fee: 2.5,
        currency: "USD",
        fxRateToCNY: 6.71,
        note: "AI算力建仓",
      },
      {
        id: "tx-7",
        assetId: "h-nvda",
        type: "BUY",
        date: "2026-08-29",
        quantity: 100,
        price: 118.8,
        fee: 1.5,
        currency: "USD",
        fxRateToCNY: 6.74,
        note: "财报回调加仓",
      },
      {
        id: "tx-8",
        assetId: "h-nvda",
        type: "SELL",
        date: "2026-11-18",
        quantity: 40,
        price: 128.5,
        fee: 1.2,
        currency: "USD",
        fxRateToCNY: 6.7,
        note: "波段止盈",
      },
    ],
  },
  {
    id: "h-qqq",
    symbol: "QQQ",
    name: "Invesco QQQ Trust",
    category: "US_STOCK",
    subType: "美股ETF",
    currency: "USD",
    accountId: "acc-ibkr",
    quantity: 65,
    avgCost: 582.5,
    avgBuyFxToCNY: 6.71,
    currentPrice: 653.69,
    prevClosePrice: 649.73,
    dividendsReceived: 215,
    realizedPnl: 0,
    riskLevel: "MEDIUM",
    sector: "纳斯达克100",
    updatedAt: "美股收盘",
    priceHistory: generateSeries("2026-06-14", 180, 568, 653.69, 0.017, 11),
    transactions: [
      {
        id: "tx-9",
        assetId: "h-qqq",
        type: "BUY",
        date: "2026-06-20",
        quantity: 45,
        price: 572.0,
        fee: 1.5,
        currency: "USD",
        fxRateToCNY: 6.72,
        note: "美股底仓",
      },
      {
        id: "tx-10",
        assetId: "h-qqq",
        type: "BUY",
        date: "2026-09-10",
        quantity: 20,
        price: 606.1,
        fee: 1.0,
        currency: "USD",
        fxRateToCNY: 6.69,
        note: "季度定投",
      },
    ],
  },
  {
    id: "h-tsla",
    symbol: "TSLA",
    name: "Tesla, Inc.",
    category: "US_STOCK",
    subType: "NASDAQ",
    currency: "USD",
    accountId: "acc-futu",
    quantity: 40,
    avgCost: 312.0,
    avgBuyFxToCNY: 6.71,
    currentPrice: 349.02,
    prevClosePrice: 347.9,
    dividendsReceived: 0,
    realizedPnl: 0,
    riskLevel: "HIGH",
    sector: "电动车 / AI",
    updatedAt: "美股收盘",
    priceHistory: generateSeries("2026-06-14", 180, 295, 349.02, 0.036, 13),
    transactions: [],
  },
  {
    id: "h-600519",
    symbol: "600519.SH",
    name: "贵州茅台",
    category: "A_SHARE",
    subType: "沪市主板",
    currency: "CNY",
    accountId: "acc-eastmoney",
    quantity: 100,
    avgCost: 1468.0,
    avgBuyFxToCNY: 1,
    currentPrice: 1525.52,
    prevClosePrice: 1523.0,
    dividendsReceived: 5180,
    realizedPnl: 0,
    riskLevel: "MEDIUM",
    sector: "消费白酒",
    updatedAt: "2026-12-10 收盘",
    priceHistory: generateSeries("2026-06-14", 180, 1420, 1525.52, 0.018, 1),
    transactions: [
      {
        id: "tx-1",
        assetId: "h-600519",
        type: "BUY",
        date: "2026-07-08",
        quantity: 60,
        price: 1445,
        fee: 28,
        currency: "CNY",
        fxRateToCNY: 1,
        note: "左侧建仓",
      },
      {
        id: "tx-2",
        assetId: "h-600519",
        type: "BUY",
        date: "2026-09-22",
        quantity: 40,
        price: 1502.5,
        fee: 20,
        currency: "CNY",
        fxRateToCNY: 1,
        note: "突破加仓",
      },
      {
        id: "tx-3",
        assetId: "h-600519",
        type: "DIVIDEND",
        date: "2026-11-12",
        quantity: 100,
        price: 51.8,
        fee: 0,
        currency: "CNY",
        fxRateToCNY: 1,
        note: "中期分红",
      },
    ],
  },
  {
    id: "h-510300",
    symbol: "510300.SH",
    name: "沪深300ETF",
    category: "A_SHARE",
    subType: "宽基ETF",
    currency: "CNY",
    accountId: "acc-eastmoney",
    quantity: 42000,
    avgCost: 3.74,
    avgBuyFxToCNY: 1,
    currentPrice: 4.093,
    prevClosePrice: 4.069,
    dividendsReceived: 2940,
    realizedPnl: 4200,
    riskLevel: "MEDIUM",
    sector: "A股宽基",
    updatedAt: "2026-12-10 收盘",
    priceHistory: generateSeries("2026-06-14", 180, 3.62, 4.093, 0.015, 3),
    transactions: [
      {
        id: "tx-4",
        assetId: "h-510300",
        type: "BUY",
        date: "2026-06-25",
        quantity: 30000,
        price: 3.68,
        fee: 12,
        currency: "CNY",
        fxRateToCNY: 1,
        note: "底仓配置",
      },
      {
        id: "tx-5",
        assetId: "h-510300",
        type: "BUY",
        date: "2026-10-14",
        quantity: 12000,
        price: 3.89,
        fee: 6,
        currency: "CNY",
        fxRateToCNY: 1,
        note: "定投增持",
      },
    ],
  },
  {
    id: "h-0700",
    symbol: "00700.HK",
    name: "腾讯控股",
    category: "HK_STOCK",
    subType: "港股主板",
    currency: "HKD",
    accountId: "acc-futu",
    quantity: 500,
    avgCost: 322.0,
    avgBuyFxToCNY: 0.858,
    currentPrice: 349.4,
    prevClosePrice: 347.6,
    dividendsReceived: 1700,
    realizedPnl: 0,
    riskLevel: "MEDIUM",
    sector: "互联网科技",
    updatedAt: "2026-12-10 16:08",
    priceHistory: generateSeries("2026-06-14", 180, 315, 349.4, 0.022, 15),
    transactions: [
      {
        id: "tx-11",
        assetId: "h-0700",
        type: "BUY",
        date: "2026-07-15",
        quantity: 300,
        price: 318.0,
        fee: 65,
        currency: "HKD",
        fxRateToCNY: 0.856,
        note: "回购窗口配置",
      },
      {
        id: "tx-12",
        assetId: "h-0700",
        type: "BUY",
        date: "2026-10-08",
        quantity: 200,
        price: 328.0,
        fee: 48,
        currency: "HKD",
        fxRateToCNY: 0.86,
        note: "右侧加仓",
      },
    ],
  },
  {
    id: "h-3033",
    symbol: "03033.HK",
    name: "南方恒生科技ETF",
    category: "HK_STOCK",
    subType: "港股ETF",
    currency: "HKD",
    accountId: "acc-futu",
    quantity: 18000,
    avgCost: 3.18,
    avgBuyFxToCNY: 0.858,
    currentPrice: 3.476,
    prevClosePrice: 3.446,
    dividendsReceived: 0,
    realizedPnl: 0,
    riskLevel: "HIGH",
    sector: "恒生科技",
    updatedAt: "2026-12-10 16:08",
    priceHistory: generateSeries("2026-06-14", 180, 3.05, 3.476, 0.029, 19),
    transactions: [
      {
        id: "tx-13",
        assetId: "h-3033",
        type: "BUY",
        date: "2026-08-12",
        quantity: 18000,
        price: 3.18,
        fee: 45,
        currency: "HKD",
        fxRateToCNY: 0.858,
        note: "港股弹性配置",
      },
    ],
  },
  {
    id: "h-cash-cny",
    symbol: "CNY-CASH",
    name: "人民币现金储备",
    category: "CASH",
    subType: "现金",
    currency: "CNY",
    accountId: "acc-cash",
    quantity: 260000,
    avgCost: 1.0,
    avgBuyFxToCNY: 1,
    currentPrice: 1.0,
    prevClosePrice: 1.0,
    dividendsReceived: 4200,
    realizedPnl: 0,
    riskLevel: "LOW",
    sector: "流动现金",
    updatedAt: "现金余额",
    priceHistory: generateSeries("2026-06-14", 180, 1.0, 1.0, 0.0001, 37),
    transactions: [
      {
        id: "tx-18",
        assetId: "h-cash-cny",
        type: "DEPOSIT",
        date: "2026-06-14",
        quantity: 260000,
        price: 1,
        fee: 0,
        currency: "CNY",
        fxRateToCNY: 1,
        note: "人民币现金底仓",
      },
    ],
  },
  {
    id: "h-cash-usd",
    symbol: "USD-CASH",
    name: "美元可用现金",
    category: "CASH",
    subType: "美元现金",
    currency: "USD",
    accountId: "acc-ibkr",
    quantity: 12500,
    avgCost: 1.0,
    avgBuyFxToCNY: 6.72,
    currentPrice: 1.0,
    prevClosePrice: 1.0,
    dividendsReceived: 320,
    realizedPnl: 0,
    riskLevel: "LOW",
    sector: "美元购买力",
    updatedAt: "券商现金",
    priceHistory: generateSeries("2026-06-14", 180, 1.0, 1.0, 0.0001, 41),
    transactions: [],
  },
];

export const DEFAULT_PORTFOLIO_STATE: PortfolioState = {
  baseCurrency: "CNY",
  colorMode: "CN",
  privacyMode: false,
  fxRates: {
    USD_CNY: 6.6856,
    HKD_CNY: 0.854,
    USD_HKD: 7.8284,
  },
  accounts: DEFAULT_ACCOUNTS,
  holdings: DEFAULT_HOLDINGS,
  history: generatePortfolioHistory(180),
};
