"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Briefcase,
  Clock3,
  Eye,
  EyeOff,
  Home,
  Search,
  User,
} from "lucide-react";
import {
  AssetHolding,
  DcaPlan,
  PortfolioState,
  TimeRange,
  TxType,
} from "@/types/asset";
import { DEFAULT_PORTFOLIO_STATE } from "@/data/mockPortfolio";
import {
  CURRENCY_SYMBOL,
  ComputedHolding,
  computePortfolioSummary,
  formatMoney,
  getTrendColorClass,
  recomputeHoldingFromLedger,
  stripCashHoldings,
} from "@/lib/finance";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { isNativeApp } from "@/lib/httpClient";
import { requestLiveQuotes } from "@/lib/quotesService";
import { requestKlines } from "@/lib/klinesService";
import { requestJianguoyunSync } from "@/lib/jianguoyunService";
import {
  buildRealPortfolioHistory,
  RealHistoryBuildResult,
} from "@/lib/benchmarkService";
import RollingNumber from "@/components/RollingNumber";
import PortfolioTrendChart, {
  HeroHoverPoint,
} from "@/components/charts/PortfolioTrendChart";
import AllocationDonut from "@/components/charts/AllocationDonut";
import HoldingsTable from "@/components/HoldingsTable";
import AssetDetailModal from "@/components/AssetDetailModal";
import SyncLedgerModal from "@/components/SyncLedgerModal";
import EditPositionModal from "@/components/EditPositionModal";
import SearchAssetModal, {
  SearchResultItem,
} from "@/components/SearchAssetModal";
import AccountModal, {
  AuthUser,
  JianguoyunConfig,
} from "@/components/AccountModal";
import TradeTimelineView from "@/components/TradeTimelineView";
import {
  SmartDcaEvaluation,
  advanceNextRunDate,
  getTodayDateStr,
} from "@/lib/smartDca";

const STORAGE_KEY = "trendiq_wealth_portfolio_v3";
const JIANGUOYUN_STORAGE_KEY = "asset_jianguoyun_cfg_v1";
const DEFAULT_JIANGUOYUN_CONFIG: JianguoyunConfig = {
  email: "",
  appPassword: "",
  remotePath: "/dav/AssetTerminal/portfolio.json",
  autoSync: false,
};
const TIME_RANGES: TimeRange[] = ["1D", "1W", "1M", "1Y", "ALL"];

interface LiveQuoteResponse {
  ok: boolean;
  timestamp?: string;
  fxRates?: { USD_CNY: number; HKD_CNY: number; USD_HKD: number } | null;
  quotes?: Record<
    string,
    {
      id: string;
      symbol: string;
      price: number;
      prevClose: number;
      updatedAt: string;
      source: string;
    }
  >;
}

export default function TerminalDashboardPage() {
  const [state, setState] = useState<PortfolioState>(DEFAULT_PORTFOLIO_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<"HOME" | "ANALYTICS">("HOME");
  const [secondarySubTab, setSecondarySubTab] = useState<
    "TRADES" | "ANALYTICS"
  >("TRADES");
  const [range, setRange] = useState<TimeRange>("1D");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedHoldingId, setSelectedHoldingId] = useState<string | null>(
    null
  );
  const [editingHoldingId, setEditingHoldingId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastQuoteSync, setLastQuoteSync] = useState<string | null>(null);
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(2);
  const [wsLive, setWsLive] = useState(false);
  const [realHistoryResult, setRealHistoryResult] =
    useState<RealHistoryBuildResult | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [heroHover, setHeroHover] = useState<HeroHoverPoint | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudVersion, setCloudVersion] = useState(0);
  const [lastCloudSync, setLastCloudSync] = useState<string | null>(null);
  const [jianguoyunConfig, setJianguoyunConfig] = useState<JianguoyunConfig>(
    DEFAULT_JIANGUOYUN_CONFIG
  );
  const [jianguoyunSyncing, setJianguoyunSyncing] = useState(false);
  const [lastJianguoyunSync, setLastJianguoyunSync] = useState<string | null>(
    null
  );
  const [jianguoyunError, setJianguoyunError] = useState<string | null>(null);
  const skipNextCloudSaveRef = useRef<boolean>(false);
  const skipNextJianguoyunSaveRef = useRef<boolean>(false);
  const lastAutoSyncedJianguoyunKeyRef = useRef<string | null>(null);
  const holdingsRef = useRef<AssetHolding[]>(state.holdings);
  const isRefreshingRef = useRef<boolean>(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(JIANGUOYUN_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<JianguoyunConfig>;
      setJianguoyunConfig({
        email: typeof parsed.email === "string" ? parsed.email : "",
        appPassword:
          typeof parsed.appPassword === "string" ? parsed.appPassword : "",
        remotePath:
          typeof parsed.remotePath === "string" && parsed.remotePath.trim()
            ? parsed.remotePath
            : DEFAULT_JIANGUOYUN_CONFIG.remotePath,
        autoSync: Boolean(parsed.autoSync),
      });
    } catch {
      // Ignore malformed config
    }
  }, []);

  const handleUpdateJianguoyunConfig = useCallback((cfg: JianguoyunConfig) => {
    setJianguoyunConfig(cfg);
    setJianguoyunError(null);
    try {
      localStorage.setItem(JIANGUOYUN_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    holdingsRef.current = state.holdings;
  }, [state.holdings]);

  useEffect(() => {
    let active = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PortfolioState;
        if (parsed && Array.isArray(parsed.holdings)) {
          setState(stripCashHoldings(parsed));
        }
      }
    } catch {
      // Fallback to default seed
    }

    if (isNativeApp()) {
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: "#000000" }).catch(() => {});
      setHydrated(true);
      return () => {
        active = false;
      };
    }

    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (data: {
          ok?: boolean;
          authenticated?: boolean;
          user?: AuthUser | null;
          portfolio?: PortfolioState | null;
          updatedAt?: string | null;
          version?: number;
        }) => {
          if (!active) return;
          if (data.authenticated && data.user) {
            setAuthUser(data.user);
            setCloudVersion(data.version ?? 1);
            if (data.updatedAt) {
              setLastCloudSync(
                new Date(data.updatedAt).toLocaleTimeString("zh-CN", {
                  hour12: false,
                })
              );
            }
            if (data.portfolio && Array.isArray(data.portfolio.holdings)) {
              skipNextCloudSaveRef.current = true;
              setState(stripCashHoldings(data.portfolio));
            }
          }
        }
      )
      .catch(() => {
        // Offline / local fallback
      })
      .finally(() => {
        if (active) setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    // Only write anonymous localStorage when not logged into a cloud account
    if (authUser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, hydrated, authUser]);

  // Compute structural sync key so live quote ticks do not spam cloud writes,
  // while every user edit (holdings, quantities, cost, trades, preferences) auto-saves.
  const structuralSyncKey = useMemo(() => {
    return JSON.stringify({
      baseCurrency: state.baseCurrency,
      colorMode: state.colorMode,
      privacyMode: state.privacyMode,
      accounts: state.accounts,
      holdings: state.holdings.map((h) => ({
        id: h.id,
        symbol: h.symbol,
        quantity: h.quantity,
        avgCost: h.avgCost,
        realizedPnl: h.realizedPnl,
        dividendsReceived: h.dividendsReceived,
        manualPrice: h.updatedAt === "手动更新" ? h.currentPrice : undefined,
        txIds: h.transactions.map((t) => `${t.id}:${t.date}:${t.quantity}:${t.price}`),
      })),
    });
  }, [state]);

  const savePortfolioToCloud = useCallback(async (targetState: PortfolioState) => {
    setCloudSyncing(true);
    try {
      const res = await fetch("/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: targetState }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        updatedAt?: string;
        version?: number;
      };
      if (data.ok) {
        setCloudVersion(data.version ?? 1);
        setLastCloudSync(
          new Date(data.updatedAt ?? Date.now()).toLocaleTimeString("zh-CN", {
            hour12: false,
          })
        );
      }
    } catch {
      // Retry on next structural edit or manual sync
    } finally {
      setCloudSyncing(false);
    }
  }, []);

  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  useEffect(() => {
    if (!hydrated || !authUser) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void savePortfolioToCloud(latestStateRef.current);
    }, 600);
    return () => clearTimeout(timer);
  }, [hydrated, authUser, structuralSyncKey, savePortfolioToCloud]);

  const handleTestJianguoyun = useCallback(async (): Promise<string | null> => {
    setJianguoyunError(null);
    setJianguoyunSyncing(true);
    try {
      const data = await requestJianguoyunSync({
        action: "TEST",
        email: jianguoyunConfig.email,
        appPassword: jianguoyunConfig.appPassword,
        remotePath: jianguoyunConfig.remotePath,
      });
      if (!data.ok) {
        setJianguoyunError(data.error || "坚果云连接测试失败");
        return null;
      }
      return data.message || "坚果云 WebDAV 连接成功";
    } catch {
      setJianguoyunError("网络请求失败，请检查网络或服务状态");
      return null;
    } finally {
      setJianguoyunSyncing(false);
    }
  }, [
    jianguoyunConfig.email,
    jianguoyunConfig.appPassword,
    jianguoyunConfig.remotePath,
  ]);

  const handleUploadJianguoyun = useCallback(
    async (targetState?: PortfolioState) => {
      setJianguoyunError(null);
      setJianguoyunSyncing(true);
      try {
        const data = await requestJianguoyunSync({
          action: "UPLOAD",
          email: jianguoyunConfig.email,
          appPassword: jianguoyunConfig.appPassword,
          remotePath: jianguoyunConfig.remotePath,
          state: targetState ?? latestStateRef.current,
        });
        if (!data.ok) {
          setJianguoyunError(data.error || "上传至坚果云失败");
          return;
        }
        setLastJianguoyunSync(
          new Date(data.syncedAt ?? Date.now()).toLocaleTimeString("zh-CN", {
            hour12: false,
          })
        );
      } catch {
        setJianguoyunError("上传坚果云超时或网络异常");
      } finally {
        setJianguoyunSyncing(false);
      }
    },
    [
      jianguoyunConfig.email,
      jianguoyunConfig.appPassword,
      jianguoyunConfig.remotePath,
    ]
  );

  const handleDownloadJianguoyun = useCallback(async () => {
    setJianguoyunError(null);
    setJianguoyunSyncing(true);
    try {
      const data = await requestJianguoyunSync({
        action: "DOWNLOAD",
        email: jianguoyunConfig.email,
        appPassword: jianguoyunConfig.appPassword,
        remotePath: jianguoyunConfig.remotePath,
      });
      if (!data.ok || !data.state) {
        setJianguoyunError(data.error || "从坚果云恢复失败");
        return;
      }
      skipNextJianguoyunSaveRef.current = true;
      setState(stripCashHoldings(data.state));
      setLastJianguoyunSync(
        new Date(data.exportedAt ?? Date.now()).toLocaleTimeString("zh-CN", {
          hour12: false,
        })
      );
    } catch {
      setJianguoyunError("拉取坚果云数据失败或网络异常");
    } finally {
      setJianguoyunSyncing(false);
    }
  }, [
    jianguoyunConfig.email,
    jianguoyunConfig.appPassword,
    jianguoyunConfig.remotePath,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    if (lastAutoSyncedJianguoyunKeyRef.current === null) {
      lastAutoSyncedJianguoyunKeyRef.current = structuralSyncKey;
      return;
    }
    if (skipNextJianguoyunSaveRef.current) {
      skipNextJianguoyunSaveRef.current = false;
      lastAutoSyncedJianguoyunKeyRef.current = structuralSyncKey;
      return;
    }
    if (lastAutoSyncedJianguoyunKeyRef.current === structuralSyncKey) return;
    if (
      !jianguoyunConfig.autoSync ||
      !jianguoyunConfig.email.trim() ||
      !jianguoyunConfig.appPassword
    ) {
      return;
    }
    const timer = setTimeout(() => {
      lastAutoSyncedJianguoyunKeyRef.current = structuralSyncKey;
      void handleUploadJianguoyun(latestStateRef.current);
    }, 1200);
    return () => clearTimeout(timer);
  }, [
    hydrated,
    jianguoyunConfig.autoSync,
    jianguoyunConfig.email,
    jianguoyunConfig.appPassword,
    jianguoyunConfig.remotePath,
    structuralSyncKey,
    handleUploadJianguoyun,
  ]);

  const fetchLiveQuotes = useCallback(async (targetHoldings: AssetHolding[]) => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsRefreshing(true);
    try {
      const data = await requestLiveQuotes(
        targetHoldings.map((h) => ({
          id: h.id,
          symbol: h.symbol,
          category: h.category,
        }))
      );
      if (!data || !data.ok || !data.quotes) return;

      const quotes = data.quotes;
      setLastQuoteSync(
        new Date().toLocaleTimeString("zh-CN", {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );

      setState((prev) => ({
        ...prev,
        fxRates: data.fxRates ?? prev.fxRates,
        holdings: prev.holdings.map((h) => {
          const q = quotes[h.id];
          if (!q) return h;
          const lastPt = h.priceHistory[h.priceHistory.length - 1];
          const prevPt =
            h.priceHistory.length >= 2
              ? h.priceHistory[h.priceHistory.length - 2]
              : null;
          const updatedHistory =
            lastPt && h.priceHistory.length > 0
              ? [
                  ...h.priceHistory.slice(0, prevPt ? -2 : -1),
                  ...(prevPt ? [{ ...prevPt, value: q.prevClose }] : []),
                  { ...lastPt, value: q.price },
                ]
              : h.priceHistory;
          return {
            ...h,
            currentPrice: q.price,
            prevClosePrice: q.prevClose,
            updatedAt: q.updatedAt,
            priceHistory: updatedHistory,
          };
        }),
      }));
    } catch {
      // Keep last known prices if offline
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void fetchLiveQuotes(holdingsRef.current);

    if (autoRefreshSec <= 0) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLiveQuotes(holdingsRef.current);
      }
    }, autoRefreshSec * 1000);

    return () => clearInterval(timer);
  }, [hydrated, autoRefreshSec, fetchLiveQuotes]);

  // Real-time WebSocket stream for Crypto holdings (sub-second ticks)
  const cryptoPairsKey = useMemo(() => {
    const pairs = state.holdings
      .filter((h) => h.category === "CRYPTO")
      .map((h) => {
        const base = h.symbol
          .trim()
          .toUpperCase()
          .replace(/\/USDT?$/i, "")
          .replace(/-USDT?$/i, "")
          .replace(/USDT?$/i, "")
          .replace(/[^A-Z0-9]/g, "");
        return base && base !== "USDT" && base !== "USDC" ? `${base}_USDT` : "";
      })
      .filter(Boolean)
      .sort();
    return Array.from(new Set(pairs)).join(",");
  }, [state.holdings]);

  useEffect(() => {
    if (!hydrated || !cryptoPairsKey || autoRefreshSec <= 0) {
      setWsLive(false);
      return;
    }

    const pairs = cryptoPairsKey.split(",");
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByCleanup = false;

    const connect = () => {
      try {
        ws = new WebSocket("wss://api.gateio.ws/ws/v4/");
        ws.onopen = () => {
          setWsLive(true);
          ws?.send(
            JSON.stringify({
              time: Math.floor(Date.now() / 1000),
              channel: "spot.tickers",
              event: "subscribe",
              payload: pairs,
            })
          );
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as {
              event?: string;
              result?: {
                currency_pair?: string;
                last?: string;
                change_percentage?: string;
              };
            };
            if (msg.event !== "update" || !msg.result?.currency_pair || !msg.result.last) {
              return;
            }
            const pair = msg.result.currency_pair.toUpperCase();
            const baseTicker = pair.split("_")[0];
            const lastPrice = Number(msg.result.last);
            const pct = Number(msg.result.change_percentage ?? 0);
            if (!Number.isFinite(lastPrice) || lastPrice <= 0) return;

            const prevClose =
              Number.isFinite(pct) && pct !== -100
                ? Number((lastPrice / (1 + pct / 100)).toFixed(4))
                : lastPrice;

            setLastQuoteSync(
              new Date().toLocaleTimeString("zh-CN", {
                hour12: false,
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })
            );

            setState((prev) => ({
              ...prev,
              holdings: prev.holdings.map((h) => {
                if (h.category !== "CRYPTO") return h;
                const hBase = h.symbol
                  .trim()
                  .toUpperCase()
                  .replace(/\/USDT?$/i, "")
                  .replace(/-USDT?$/i, "")
                  .replace(/USDT?$/i, "")
                  .replace(/[^A-Z0-9]/g, "");
                if (hBase !== baseTicker) return h;

                const lastPt = h.priceHistory[h.priceHistory.length - 1];
                const prevPt =
                  h.priceHistory.length >= 2
                    ? h.priceHistory[h.priceHistory.length - 2]
                    : null;
                const updatedHistory =
                  lastPt && h.priceHistory.length > 0
                    ? [
                        ...h.priceHistory.slice(0, prevPt ? -2 : -1),
                        ...(prevPt ? [{ ...prevPt, value: prevClose }] : []),
                        { ...lastPt, value: lastPrice },
                      ]
                    : h.priceHistory;

                return {
                  ...h,
                  currentPrice: lastPrice,
                  prevClosePrice: prevClose,
                  updatedAt: "WebSocket 实时推流",
                  priceHistory: updatedHistory,
                };
              }),
            }));
          } catch {
            // Ignore malformed frame
          }
        };
        ws.onclose = () => {
          setWsLive(false);
          if (!closedByCleanup) {
            reconnectTimer = setTimeout(connect, 3000);
          }
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        setWsLive(false);
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      setWsLive(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [hydrated, cryptoPairsKey, autoRefreshSec]);

  const summary = useMemo(
    () =>
      computePortfolioSummary(
        state.holdings,
        state.baseCurrency,
        state.fxRates
      ),
    [state.holdings, state.baseCurrency, state.fxRates]
  );

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    setHistoryLoading(true);
    const snapState = latestStateRef.current;
    void buildRealPortfolioHistory(
      snapState.holdings,
      snapState.fxRates,
      snapState.history
    )
      .then((res) => {
        if (active) setRealHistoryResult(res);
      })
      .catch(() => {
        // Keep existing fallback history if network unavailable
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hydrated, structuralSyncKey]);

  const syncedHistory = useMemo(() => {
    const baseHistory =
      realHistoryResult && realHistoryResult.snapshots.length >= 2
        ? realHistoryResult.snapshots
        : state.history;
    if (baseHistory.length === 0) return baseHistory;
    const summaryCNY = computePortfolioSummary(
      state.holdings,
      "CNY",
      state.fxRates
    );
    const todayTotalCNY = summaryCNY.totalMarketValue;
    const yesterdayTotalCNY = todayTotalCNY - summaryCNY.dayPnl;
    const len = baseHistory.length;

    if (realHistoryResult?.isLiveBacked) {
      return baseHistory.map((snap, idx) => {
        if (idx === len - 1) {
          const prevSnap = len >= 2 ? baseHistory[len - 2] : snap;
          const baseNet = prevSnap.netWorthCNY;
          const liveRatio =
            baseNet > 0 && idx > 0 ? todayTotalCNY / baseNet : 1;
          const updatedTwr =
            idx > 0 && baseNet > 0 && liveRatio > 0 && liveRatio < 2
              ? Number((prevSnap.twrIndex * liveRatio).toFixed(4))
              : snap.twrIndex;
          return {
            ...snap,
            netWorthCNY: Math.round(todayTotalCNY),
            twrIndex: updatedTwr,
          };
        }
        return snap;
      });
    }

    const prevAnchor =
      len >= 2
        ? baseHistory[len - 2].netWorthCNY
        : baseHistory[len - 1].netWorthCNY;
    const ratio = prevAnchor > 0 ? yesterdayTotalCNY / prevAnchor : 1;

    return baseHistory.map((snap, idx) => {
      if (idx === len - 1) {
        return {
          ...snap,
          netWorthCNY: Math.round(todayTotalCNY),
        };
      }
      if (idx === len - 2) {
        return {
          ...snap,
          netWorthCNY: Math.round(yesterdayTotalCNY),
        };
      }
      return {
        ...snap,
        netWorthCNY: Math.round(snap.netWorthCNY * ratio),
      };
    });
  }, [realHistoryResult, state.history, state.holdings, state.fxRates]);

  const selectedHoldingItem: ComputedHolding | null = useMemo(() => {
    if (!selectedHoldingId) return null;
    return (
      summary.computedHoldings.find(
        (h) => h.holding.id === selectedHoldingId
      ) ?? null
    );
  }, [summary.computedHoldings, selectedHoldingId]);

  const editingHoldingItem: ComputedHolding | null = useMemo(() => {
    if (!editingHoldingId) return null;
    return (
      summary.computedHoldings.find(
        (h) => h.holding.id === editingHoldingId
      ) ?? null
    );
  }, [summary.computedHoldings, editingHoldingId]);

  const handleSavePosition = (
    assetId: string,
    payload: { quantity: number; avgCost: number; openDate: string }
  ) => {
    setState((prev) => ({
      ...prev,
      holdings: prev.holdings.map((h) => {
        if (h.id !== assetId) return h;
        const fxRate =
          h.currency === "CNY"
            ? 1
            : h.currency === "USD"
            ? prev.fxRates.USD_CNY
            : prev.fxRates.HKD_CNY;
        const changedQtyOrCost =
          Math.abs(payload.quantity - h.quantity) > 1e-8 ||
          Math.abs(payload.avgCost - h.avgCost) > 1e-8;
        const nextTransactions =
          !changedQtyOrCost && h.transactions.length > 0
            ? [
                {
                  ...h.transactions[0],
                  date: payload.openDate,
                },
                ...h.transactions.slice(1),
              ]
            : payload.quantity > 0
            ? [
                {
                  id: `tx-open-${Date.now()}`,
                  assetId: h.id,
                  type: (h.category === "CASH" ? "DEPOSIT" : "BUY") as TxType,
                  date: payload.openDate,
                  quantity: payload.quantity,
                  price: payload.avgCost,
                  fee: 0,
                  currency: h.currency,
                  fxRateToCNY: fxRate,
                  note: "编辑持仓",
                },
              ]
            : [];
        return {
          ...h,
          quantity: payload.quantity,
          avgCost: payload.avgCost,
          transactions: nextTransactions,
        };
      }),
    }));
  };

  const hydrateSparklineHistory = useCallback(
    async (assetId: string, symbol: string, category: AssetHolding["category"]) => {
      if (category === "CASH") return;
      try {
        const json = await requestKlines(symbol, category, "day", "qfq");
        if (!json.ok || !Array.isArray(json.candles) || json.candles.length < 2) {
          return;
        }
        const series = json.candles.slice(-30).map((c) => ({
          time: String(c.time),
          value: c.close,
        }));
        setState((prev) => ({
          ...prev,
          holdings: prev.holdings.map((h) =>
            h.id === assetId ? { ...h, priceHistory: series } : h
          ),
        }));
      } catch {
        // Keep fallback series
      }
    },
    []
  );

  const handleAddHolding = (holding: AssetHolding) => {
    setState((prev) => {
      const next = [holding, ...prev.holdings];
      void fetchLiveQuotes(next);
      return { ...prev, holdings: next };
    });
    void hydrateSparklineHistory(holding.id, holding.symbol, holding.category);
  };

  const handleBatchAddHoldings = (newOnes: AssetHolding[]) => {
    setState((prev) => {
      const next = [...newOnes, ...prev.holdings];
      void fetchLiveQuotes(next);
      return { ...prev, holdings: next };
    });
  };

  const existingSymbolsSet = useMemo(() => {
    const s = new Set<string>();
    state.holdings.forEach((h) => s.add(h.symbol.toUpperCase()));
    return s;
  }, [state.holdings]);

  const ensureAssetInPortfolio = (item: SearchResultItem): string => {
    const found = state.holdings.find(
      (h) => h.symbol.toUpperCase() === item.symbol.toUpperCase()
    );
    if (found) return found.id;

    const id = `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const fxDefault =
      item.currency === "CNY"
        ? 1
        : item.currency === "USD"
        ? state.fxRates.USD_CNY
        : state.fxRates.HKD_CNY;

    const today = new Date("2026-12-10");
    const flatSeries = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (29 - i));
      return { time: d.toISOString().slice(0, 10), value: 100 };
    });

    const accountByCat: Record<string, string> = {
      A_SHARE: "acc-eastmoney",
      HK_STOCK: "acc-futu",
      US_STOCK: "acc-ibkr",
      CRYPTO: "acc-crypto",
      CASH: "acc-cash",
    };

    const newHolding: AssetHolding = {
      id,
      symbol: item.symbol,
      name: item.name,
      category: item.category,
      subType: item.exchange,
      currency: item.currency,
      accountId: accountByCat[item.category] ?? "acc-eastmoney",
      quantity: 0,
      avgCost: 0,
      avgBuyFxToCNY: fxDefault,
      currentPrice: 0,
      prevClosePrice: 0,
      dividendsReceived: 0,
      realizedPnl: 0,
      riskLevel: item.category === "CRYPTO" ? "HIGH" : "MEDIUM",
      sector: item.exchange,
      updatedAt: "同步行情中",
      priceHistory: flatSeries,
      transactions: [],
    };

    const nextHoldings = [newHolding, ...state.holdings];
    setState((prev) => ({
      ...prev,
      holdings: nextHoldings,
    }));
    void fetchLiveQuotes(nextHoldings);
    void hydrateSparklineHistory(id, item.symbol, item.category);
    return id;
  };

  const handleDeleteHolding = (assetId: string) => {
    setState((prev) => ({
      ...prev,
      holdings: prev.holdings.filter((h) => h.id !== assetId),
    }));
  };

  const handleUpdatePrice = (assetId: string, newPrice: number) => {
    setState((prev) => ({
      ...prev,
      holdings: prev.holdings.map((h) => {
        if (h.id !== assetId) return h;
        const hist =
          h.priceHistory.length > 0
            ? [
                ...h.priceHistory.slice(0, -1),
                {
                  ...h.priceHistory[h.priceHistory.length - 1],
                  value: newPrice,
                },
              ]
            : h.priceHistory;
        return {
          ...h,
          currentPrice: newPrice,
          updatedAt: "手动更新",
          priceHistory: hist,
        };
      }),
    }));
  };

  const handleAddTransaction = (
    assetId: string,
    tx: {
      type: TxType;
      date: string;
      quantity: number;
      price: number;
      fee: number;
      note: string;
    }
  ) => {
    setState((prev) => ({
      ...prev,
      holdings: prev.holdings.map((h) => {
        if (h.id !== assetId) return h;
        const fxRate =
          h.currency === "CNY"
            ? 1
            : h.currency === "USD"
            ? prev.fxRates.USD_CNY
            : prev.fxRates.HKD_CNY;

        // If asset had pre-existing quantity with an empty ledger, snapshot opening baseline first
        const baseTransactions =
          h.transactions.length === 0 && h.quantity > 0
            ? [
                {
                  id: `tx-init-${h.id}`,
                  assetId: h.id,
                  type: (h.category === "CASH" ? "DEPOSIT" : "BUY") as TxType,
                  date: "2026-06-14",
                  quantity: h.quantity,
                  price: h.avgCost,
                  fee: 0,
                  currency: h.currency,
                  fxRateToCNY: h.avgBuyFxToCNY,
                  note: "初始底仓",
                },
              ]
            : h.transactions;

        const nextTransactions = [
          {
            id: `tx-${Date.now()}`,
            assetId: h.id,
            type: tx.type,
            date: tx.date,
            quantity: tx.quantity,
            price: tx.price,
            fee: tx.fee,
            currency: h.currency,
            fxRateToCNY: fxRate,
            note: tx.note,
          },
          ...baseTransactions,
        ];

        const recomputed = recomputeHoldingFromLedger(nextTransactions);
        return {
          ...h,
          quantity: recomputed.quantity,
          avgCost: recomputed.avgCost,
          realizedPnl: recomputed.realizedPnl,
          dividendsReceived: recomputed.dividendsReceived,
          transactions: nextTransactions,
        };
      }),
    }));
  };

  const handleDeleteTransaction = (assetId: string, txId: string) => {
    setState((prev) => ({
      ...prev,
      holdings: prev.holdings.map((h) => {
        if (h.id !== assetId) return h;
        const nextTransactions = h.transactions.filter((t) => t.id !== txId);
        const recomputed = recomputeHoldingFromLedger(nextTransactions);
        return {
          ...h,
          quantity: recomputed.quantity,
          avgCost: recomputed.avgCost,
          realizedPnl: recomputed.realizedPnl,
          dividendsReceived: recomputed.dividendsReceived,
          transactions: nextTransactions,
        };
      }),
    }));
  };

  const dcaPlans = useMemo(() => state.dcaPlans ?? [], [state.dcaPlans]);

  const handleSaveDcaPlan = (plan: DcaPlan) => {
    setState((prev) => {
      const existing = prev.dcaPlans ?? [];
      const exists = existing.some((p) => p.id === plan.id);
      const nextPlans = exists
        ? existing.map((p) => (p.id === plan.id ? plan : p))
        : [plan, ...existing];
      return { ...prev, dcaPlans: nextPlans };
    });
  };

  const handleToggleDcaPlan = (planId: string) => {
    setState((prev) => ({
      ...prev,
      dcaPlans: (prev.dcaPlans ?? []).map((p) =>
        p.id === planId ? { ...p, enabled: !p.enabled } : p
      ),
    }));
  };

  const handleDeleteDcaPlan = (planId: string) => {
    setState((prev) => ({
      ...prev,
      dcaPlans: (prev.dcaPlans ?? []).filter((p) => p.id !== planId),
    }));
  };

  const handleExecuteDcaPlan = (
    plan: DcaPlan,
    evaluation: SmartDcaEvaluation
  ) => {
    const holding = state.holdings.find((h) => h.id === plan.assetId);
    if (!holding || evaluation.suggestedQuantity <= 0) return;

    const today = getTodayDateStr();
    const execPrice =
      holding.currentPrice > 0 ? holding.currentPrice : holding.avgCost;
    const multLabel = `${evaluation.multiplier.toFixed(2).replace(/\.00$/, "")}×`;

    handleAddTransaction(holding.id, {
      type: "BUY",
      date: today,
      quantity: evaluation.suggestedQuantity,
      price: execPrice,
      fee: 0,
      note: `智能定投 · ${multLabel}`,
    });

    const nextDate = advanceNextRunDate(
      plan.frequency,
      today,
      plan.dayOfWeek,
      plan.dayOfMonth
    );

    setState((prev) => ({
      ...prev,
      dcaPlans: (prev.dcaPlans ?? []).map((p) =>
        p.id === plan.id
          ? {
              ...p,
              lastExecutedDate: today,
              nextRunDate: nextDate,
              executedCount: p.executedCount + 1,
              totalInvested: Number(
                (p.totalInvested + evaluation.suggestedAmount).toFixed(2)
              ),
            }
          : p
      ),
    }));
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trendiq-assets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResetDemo = () => {
    setState(DEFAULT_PORTFOLIO_STATE);
    localStorage.removeItem(STORAGE_KEY);
    void fetchLiveQuotes(DEFAULT_PORTFOLIO_STATE.holdings);
  };

  const handleClearAllHoldings = () => {
    setState((prev) => ({
      ...prev,
      holdings: [],
    }));
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as PortfolioState;
        if (parsed && Array.isArray(parsed.holdings)) {
          const clean = stripCashHoldings(parsed);
          setState(clean);
          void fetchLiveQuotes(clean.holdings);
          setSettingsOpen(false);
        }
      } catch {
        // Ignore invalid JSON file
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Global keyboard shortcuts: Ctrl+K / / -> Search, Esc -> Close active modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping =
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setGlobalSearchOpen(true);
        return;
      }
      if (!isTyping && e.key === "/") {
        e.preventDefault();
        setGlobalSearchOpen(true);
        return;
      }
      if (e.key === "Escape") {
        if (globalSearchOpen) setGlobalSearchOpen(false);
        else if (editingHoldingId) setEditingHoldingId(null);
        else if (selectedHoldingId) setSelectedHoldingId(null);
        else if (syncOpen) setSyncOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    globalSearchOpen,
    editingHoldingId,
    selectedHoldingId,
    syncOpen,
    settingsOpen,
  ]);

  const modalStateRef = useRef({
    globalSearchOpen,
    editingHoldingId,
    selectedHoldingId,
    syncOpen,
    settingsOpen,
    activeTab,
  });
  modalStateRef.current = {
    globalSearchOpen,
    editingHoldingId,
    selectedHoldingId,
    syncOpen,
    settingsOpen,
    activeTab,
  };

  useEffect(() => {
    if (!isNativeApp()) return;
    const listenerPromise = CapApp.addListener("backButton", () => {
      const s = modalStateRef.current;
      if (s.globalSearchOpen) setGlobalSearchOpen(false);
      else if (s.editingHoldingId) setEditingHoldingId(null);
      else if (s.selectedHoldingId) setSelectedHoldingId(null);
      else if (s.syncOpen) setSyncOpen(false);
      else if (s.settingsOpen) setSettingsOpen(false);
      else if (s.activeTab === "ANALYTICS") setActiveTab("HOME");
      else void CapApp.minimizeApp();
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, []);

  const isDayPositive = summary.dayPnl >= 0;

  return (
    <div className="min-h-screen bg-black text-zinc-100 pb-36">
      {/* Minimalist Trend IQ Top Header */}
      <header className="sticky top-0 z-30 bg-black/85 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between">
          {/* Left: Circular Profile / Account Button */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              title={
                authUser
                  ? `在线账号 @${authUser.username}（点击管理）`
                  : "登录 / 注册在线账号与设置"
              }
              className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition ${
                authUser
                  ? "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-300"
                  : "bg-[#121216] hover:bg-[#1C1C22] border-white/10 text-zinc-200"
              }`}
            >
              {authUser ? (
                <span className="text-xs font-bold uppercase">
                  {authUser.username.slice(0, 1)}
                </span>
              ) : (
                <User className="w-4 h-4" />
              )}
              {authUser && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-black" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  privacyMode: !prev.privacyMode,
                }))
              }
              title="隐私模式"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition ${
                state.privacyMode
                  ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                  : "bg-[#121216] hover:bg-[#1C1C22] border-white/10 text-zinc-400"
              }`}
            >
              {state.privacyMode ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Center: Clean App Title */}
          <div className="flex flex-col items-center min-w-0 px-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-semibold tracking-tight text-white">
                资产总览
              </span>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isRefreshing
                    ? "bg-amber-400 animate-ping"
                    : "bg-emerald-400"
                }`}
                title={
                  lastQuoteSync ? `实盘同步 ${lastQuoteSync}` : "同步中"
                }
              />
            </div>
            <span className="text-[10px] text-zinc-500 tabular-nums max-w-[170px] sm:max-w-none truncate">
              {authUser ? `@${authUser.username}` : "本地"} ·{" "}
              {wsLive ? "WS 推流" : state.baseCurrency} · USD/CNY{" "}
              {state.fxRates.USD_CNY}
              {lastQuoteSync ? ` · ${lastQuoteSync}` : ""}
            </span>
          </div>

          {/* Right: Circular Briefcase (Edit Positions) & Search Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab("HOME");
                setEditMode((v) => !v);
              }}
              title="编辑持仓（数量/成本/开仓日期）"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition ${
                editMode
                  ? "bg-white text-black border-white"
                  : "bg-[#121216] hover:bg-[#1C1C22] border-white/10 text-zinc-200"
              }`}
            >
              <Briefcase className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              title="搜索全球标的（A股 / 港股 / 美股 / Crypto）"
              className="w-9 h-9 rounded-full border bg-[#121216] hover:bg-[#1C1C22] border-white/10 text-zinc-200 flex items-center justify-center transition"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Online Account & Terminal Settings Modal */}
      <AccountModal
        open={settingsOpen}
        authUser={authUser}
        cloudSyncing={cloudSyncing}
        cloudVersion={cloudVersion}
        lastCloudSync={lastCloudSync}
        jianguoyunConfig={jianguoyunConfig}
        jianguoyunSyncing={jianguoyunSyncing}
        lastJianguoyunSync={lastJianguoyunSync}
        jianguoyunError={jianguoyunError}
        state={state}
        autoRefreshSec={autoRefreshSec}
        isRefreshing={isRefreshing}
        onClose={() => setSettingsOpen(false)}
        onUpdateJianguoyunConfig={handleUpdateJianguoyunConfig}
        onTestJianguoyun={handleTestJianguoyun}
        onUploadJianguoyun={() => handleUploadJianguoyun()}
        onDownloadJianguoyun={handleDownloadJianguoyun}
        onAuthSuccess={({ user, portfolio, updatedAt, version }) => {
          setAuthUser(user);
          setCloudVersion(version);
          if (updatedAt) {
            setLastCloudSync(
              new Date(updatedAt).toLocaleTimeString("zh-CN", {
                hour12: false,
              })
            );
          }
          if (portfolio && Array.isArray(portfolio.holdings)) {
            const clean = stripCashHoldings(portfolio);
            skipNextCloudSaveRef.current = true;
            setState(clean);
            void fetchLiveQuotes(clean.holdings);
          } else {
            void savePortfolioToCloud(latestStateRef.current);
          }
          setSettingsOpen(false);
        }}
        onLogout={async () => {
          if (!isNativeApp()) {
            await fetch("/api/auth/logout", { method: "POST" });
          }
          setAuthUser(null);
          setCloudVersion(0);
          setLastCloudSync(null);
          // Restore anonymous localStorage or default demo
          try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as PortfolioState;
              if (parsed && Array.isArray(parsed.holdings)) {
                const clean = stripCashHoldings(parsed);
                setState(clean);
                void fetchLiveQuotes(clean.holdings);
                return;
              }
            }
          } catch {
            // ignore
          }
          setState(DEFAULT_PORTFOLIO_STATE);
          void fetchLiveQuotes(DEFAULT_PORTFOLIO_STATE.holdings);
        }}
        onManualCloudSync={() => void savePortfolioToCloud(latestStateRef.current)}
        onChangeBaseCurrency={(cur) =>
          setState((prev) => ({ ...prev, baseCurrency: cur }))
        }
        onToggleColorMode={() =>
          setState((prev) => ({
            ...prev,
            colorMode: prev.colorMode === "CN" ? "US" : "CN",
          }))
        }
        onChangeAutoRefresh={(sec) => setAutoRefreshSec(sec)}
        onManualQuoteRefresh={() => void fetchLiveQuotes(state.holdings)}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetDemo={handleResetDemo}
        onClearAllHoldings={handleClearAllHoldings}
      />

      {/* Main Centered Trend IQ Column */}
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-2 space-y-6">
        {activeTab === "HOME" ? (
          <>
            {/* Hero Market Value & Trend Line */}
            {(() => {
              const activeValue = heroHover
                ? heroHover.value
                : summary.totalMarketValue;
              const activeDelta = heroHover
                ? heroHover.changeValue
                : summary.dayPnl;
              const activeDeltaPct = heroHover
                ? heroHover.changePct
                : summary.dayPnlPct;
              const activeIsPositive = activeDelta >= 0;
              return (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs text-zinc-400 font-medium flex items-center gap-2">
                        <span>市值 ({state.baseCurrency})</span>
                        {heroHover && (
                          <span className="px-2 py-0.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[10px] text-zinc-200 tabular-nums">
                            {heroHover.dateLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[34px] sm:text-[42px] font-bold tracking-tight text-white mt-0.5 tabular-nums leading-tight">
                        <RollingNumber
                          value={activeValue}
                          prefix={CURRENCY_SYMBOL[state.baseCurrency]}
                          decimals={2}
                          masked={state.privacyMode}
                          colorMode={state.colorMode}
                          trendDelta={activeDelta}
                          flashOnTick={!heroHover}
                        />
                      </div>
                      <div
                        className={`mt-1 text-xs sm:text-sm font-medium tabular-nums flex flex-wrap items-center gap-1.5 ${getTrendColorClass(
                          activeDelta,
                          state.colorMode
                        )}`}
                      >
                        <span>{activeIsPositive ? "▲" : "▼"}</span>
                        <span>
                          {formatMoney(
                            Math.abs(activeDelta),
                            state.baseCurrency,
                            state.privacyMode
                          )}{" "}
                          ({Math.abs(activeDeltaPct).toFixed(2)}%)
                        </span>
                        <span className="text-zinc-500">
                          {heroHover
                            ? range === "1D"
                              ? "较昨收"
                              : "区间累计"
                            : "今日"}
                        </span>
                      </div>
                    </div>

                    {/* Compact Range Selector */}
                    <div className="inline-flex items-center gap-1 bg-[#111115] p-1 rounded-full border border-white/[0.07]">
                      {TIME_RANGES.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRange(r)}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition ${
                            range === r
                              ? "bg-white text-black font-semibold"
                              : "text-zinc-500 hover:text-zinc-200"
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <PortfolioTrendChart
                    history={syncedHistory}
                    baseCurrency={state.baseCurrency}
                    fxRates={state.fxRates}
                    colorMode={state.colorMode}
                    privacyMode={state.privacyMode}
                    range={range}
                    dayPnl={summary.dayPnl}
                    mode="HERO_LINE"
                    height={155}
                    onHeroHover={setHeroHover}
                  />
                </section>
              );
            })()}

            {/* Watchlist & Holdings Section */}
            <section className="space-y-2">
              <div className="text-xs text-zinc-400 font-medium">
                自选与持仓 · {state.holdings.length} 项资产
              </div>
              <HoldingsTable
                holdings={summary.computedHoldings}
                baseCurrency={state.baseCurrency}
                colorMode={state.colorMode}
                privacyMode={state.privacyMode}
                selectedCategory={selectedCategory}
                showSearch={showSearch}
                editMode={editMode}
                onCategoryChange={setSelectedCategory}
                onSelectHolding={(item) => setSelectedHoldingId(item.holding.id)}
                onEditHolding={(item) => setEditingHoldingId(item.holding.id)}
                onOpenAdd={() => setSyncOpen(true)}
              />
            </section>
          </>
        ) : (
          /* Chronological Trades (default) & Portfolio Analytics */
          <section className="space-y-4 pt-2">
            <div className="inline-flex rounded-full bg-[#111115] border border-white/[0.08] p-1 text-xs">
              <button
                type="button"
                onClick={() => setSecondarySubTab("TRADES")}
                className={`px-4 py-1.5 rounded-full font-medium transition ${
                  secondarySubTab === "TRADES"
                    ? "bg-white text-black font-semibold"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                加减仓记录
              </button>
              <button
                type="button"
                onClick={() => setSecondarySubTab("ANALYTICS")}
                className={`px-4 py-1.5 rounded-full font-medium transition ${
                  secondarySubTab === "ANALYTICS"
                    ? "bg-white text-black font-semibold"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                分布与净值
              </button>
            </div>

            {secondarySubTab === "TRADES" ? (
              <TradeTimelineView
                holdings={state.holdings}
                colorMode={state.colorMode}
                privacyMode={state.privacyMode}
                onSelectAsset={(id) => setSelectedHoldingId(id)}
                onDeleteTransaction={handleDeleteTransaction}
              />
            ) : (
              <div className="space-y-5">
                <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-5">
                  <AllocationDonut
                    summary={summary}
                    baseCurrency={state.baseCurrency}
                    privacyMode={state.privacyMode}
                    onSelectCategory={(cat) => {
                      setSelectedCategory(cat);
                      setActiveTab("HOME");
                    }}
                  />
                </div>

            <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-zinc-100">
                      TWR 净值走势 vs 市场基准
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-zinc-400">
                      {historyLoading
                        ? "同步实盘历史..."
                        : realHistoryResult?.isLiveBacked
                        ? realHistoryResult.mode === "TWR_LEDGER"
                          ? "实盘流水 TWR"
                          : "持仓实盘回测"
                        : "本地估算"}
                    </span>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 bg-black p-1 rounded-full border border-white/10">
                  {TIME_RANGES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className={`px-2 py-0.5 rounded-full text-[11px] ${
                        range === r
                          ? "bg-white text-black font-semibold"
                          : "text-zinc-500"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <PortfolioTrendChart
                history={syncedHistory}
                baseCurrency={state.baseCurrency}
                fxRates={state.fxRates}
                colorMode={state.colorMode}
                privacyMode={state.privacyMode}
                range={range}
                mode="BENCHMARK"
                height={260}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3 text-xs">
              <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-3 sm:p-4">
                <div className="text-zinc-500 text-[11px] sm:text-xs">累计浮盈</div>
                <div
                  className={`text-sm sm:text-base font-bold mt-1 tabular-nums truncate ${getTrendColorClass(
                    summary.totalUnrealizedPnl,
                    state.colorMode
                  )}`}
                >
                  {formatMoney(
                    summary.totalUnrealizedPnl,
                    state.baseCurrency,
                    state.privacyMode,
                    { signed: true, compact: true }
                  )}
                </div>
              </div>
              <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-3 sm:p-4">
                <div className="text-zinc-500 text-[11px] sm:text-xs">股息 / 利息</div>
                <div
                  className={`text-sm sm:text-base font-bold mt-1 tabular-nums truncate ${getTrendColorClass(
                    summary.totalDividends,
                    state.colorMode
                  )}`}
                >
                  +
                  {formatMoney(
                    summary.totalDividends,
                    state.baseCurrency,
                    state.privacyMode,
                    { compact: true }
                  )}
                </div>
              </div>
              <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-3 sm:p-4">
                <div className="text-zinc-500 text-[11px] sm:text-xs">汇兑损益</div>
                <div
                  className={`text-sm sm:text-base font-bold mt-1 tabular-nums truncate ${getTrendColorClass(
                    summary.totalFxImpact,
                    state.colorMode
                  )}`}
                >
                  {formatMoney(
                    summary.totalFxImpact,
                    state.baseCurrency,
                    state.privacyMode,
                    { signed: true, compact: true }
                  )}
                </div>
              </div>
            </div>
            </div>
            )}
          </section>
        )}
      </main>

      {/* Subtle bottom vignette fade behind floating dock */}
      <div className="pointer-events-none fixed bottom-0 inset-x-0 h-20 bg-gradient-to-t from-black via-black/80 to-transparent z-30" />

      {/* Floating Glassmorphic Bottom Pill Dock */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40">
        <div className="inline-flex items-center gap-1 rounded-full bg-zinc-900/80 backdrop-blur-xl border border-white/15 p-1.5 shadow-2xl">
          <button
            type="button"
            onClick={() => setActiveTab("HOME")}
            title="资产总览"
            className={`px-6 py-2.5 rounded-full flex items-center gap-2 text-xs font-medium transition ${
              activeTab === "HOME"
                ? "bg-white/15 text-amber-200"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">总览</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ANALYTICS")}
            title="加减仓记录与分布"
            className={`px-6 py-2.5 rounded-full flex items-center gap-2 text-xs font-medium transition ${
              activeTab === "ANALYTICS"
                ? "bg-white/15 text-amber-200"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Clock3 className="w-4 h-4" />
            <span className="hidden sm:inline">记录</span>
          </button>
        </div>
      </div>

      {/* Modals */}
      <AssetDetailModal
        item={selectedHoldingItem}
        allHoldings={summary.computedHoldings}
        accounts={state.accounts}
        baseCurrency={state.baseCurrency}
        fxRates={state.fxRates}
        colorMode={state.colorMode}
        privacyMode={state.privacyMode}
        onClose={() => setSelectedHoldingId(null)}
        onSelectAsset={(id) => setSelectedHoldingId(id)}
        onAddTransaction={handleAddTransaction}
        onDeleteTransaction={handleDeleteTransaction}
        onUpdatePrice={handleUpdatePrice}
        onDeleteHolding={handleDeleteHolding}
        dcaPlan={
          selectedHoldingItem
            ? dcaPlans.find((p) => p.assetId === selectedHoldingItem.holding.id) ?? null
            : null
        }
        onSaveDcaPlan={handleSaveDcaPlan}
        onToggleDcaPlan={handleToggleDcaPlan}
        onDeleteDcaPlan={handleDeleteDcaPlan}
        onExecuteDcaPlan={handleExecuteDcaPlan}
      />

      <SyncLedgerModal
        open={syncOpen}
        accounts={state.accounts}
        onClose={() => setSyncOpen(false)}
        onAddHolding={handleAddHolding}
        onBatchAddHoldings={handleBatchAddHoldings}
      />

      <EditPositionModal
        item={editingHoldingItem}
        colorMode={state.colorMode}
        onClose={() => setEditingHoldingId(null)}
        onSave={handleSavePosition}
        onDelete={handleDeleteHolding}
      />

      <SearchAssetModal
        open={globalSearchOpen}
        existingSymbols={existingSymbolsSet}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectForDetail={(item) => {
          const id = ensureAssetInPortfolio(item);
          setGlobalSearchOpen(false);
          setSelectedHoldingId(id);
        }}
        onAddAndEdit={(item) => {
          const id = ensureAssetInPortfolio(item);
          setGlobalSearchOpen(false);
          setEditingHoldingId(id);
        }}
      />
    </div>
  );
}
