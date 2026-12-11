export type Currency = "CNY" | "USD" | "HKD";

export type AssetCategory =
  | "A_SHARE"
  | "HK_STOCK"
  | "US_STOCK"
  | "CRYPTO"
  | "CASH";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

export type ColorSchemeMode = "CN" | "US"; // CN: 红涨绿跌, US: 绿涨红跌

export type TimeRange = "1D" | "1W" | "1M" | "YTD" | "1Y" | "ALL";

export type TxType = "BUY" | "SELL" | "DIVIDEND" | "DEPOSIT" | "WITHDRAW";

export interface PricePoint {
  time: string; // YYYY-MM-DD
  value: number;
}

export interface Transaction {
  id: string;
  assetId: string;
  type: TxType;
  date: string; // YYYY-MM-DD
  quantity: number;
  price: number;
  fee: number;
  currency: Currency;
  fxRateToCNY: number;
  note?: string;
}

export interface Account {
  id: string;
  name: string;
  institution: string;
  marketFocus: string;
  currency: Currency;
}

export interface AssetHolding {
  id: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  subType: string;
  currency: Currency;
  accountId: string;
  quantity: number;
  avgCost: number;
  avgBuyFxToCNY: number;
  currentPrice: number;
  prevClosePrice: number;
  dividendsReceived: number;
  realizedPnl: number;
  riskLevel: RiskLevel;
  sector: string;
  annualRatePct?: number;
  updatedAt: string;
  priceHistory: PricePoint[];
  transactions: Transaction[];
}

export interface FXRates {
  USD_CNY: number;
  HKD_CNY: number;
  USD_HKD: number;
}

export interface PortfolioSnapshot {
  date: string;
  netWorthCNY: number;
  twrIndex: number;
  csi300Index: number;
  sp500Index: number;
  hsiIndex: number;
}

export type DcaFrequency = "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY";

export type DcaStrategy = "MA_DEVIATION" | "DRAWDOWN_BOOST" | "FIXED";

export interface DcaPlan {
  id: string;
  assetId: string;
  frequency: DcaFrequency;
  dayOfWeek?: number; // 0 (Sun) - 6 (Sat)
  dayOfMonth?: number; // 1 - 28
  baseAmount: number; // In asset's currency
  strategy: DcaStrategy;
  takeProfitPct?: number; // Optional target return alert %
  enabled: boolean;
  nextRunDate: string; // YYYY-MM-DD
  lastExecutedDate?: string;
  executedCount: number;
  totalInvested: number;
  createdAt: string;
}

export interface PortfolioState {
  baseCurrency: Currency;
  colorMode: ColorSchemeMode;
  privacyMode: boolean;
  fxRates: FXRates;
  accounts: Account[];
  holdings: AssetHolding[];
  history: PortfolioSnapshot[];
  dcaPlans?: DcaPlan[];
}
