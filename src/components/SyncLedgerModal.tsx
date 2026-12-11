"use client";

import React, { useState } from "react";
import {
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  Account,
  AssetCategory,
  AssetHolding,
  Currency,
} from "@/types/asset";
import { CATEGORY_META } from "@/lib/finance";

interface SyncLedgerModalProps {
  open: boolean;
  accounts: Account[];
  onClose: () => void;
  onAddHolding: (holding: AssetHolding) => void;
  onBatchAddHoldings: (holdings: AssetHolding[]) => void;
}

type ModalTab = "MANUAL" | "CSV" | "SCREENSHOT_AI";

function makeFlatSeries(price: number) {
  const pts = [];
  const today = new Date("2026-12-10");
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const wave = i === 0 ? 1 : 1 + Math.sin(i * 0.5) * 0.015;
    pts.push({
      time: d.toISOString().slice(0, 10),
      value: Number((price * wave).toFixed(4)),
    });
  }
  return pts;
}

const SAMPLE_CSV = `symbol,name,category,currency,quantity,avgCost,currentPrice,sector
600036.SH,招商银行,A_SHARE,CNY,2000,34.5,38.8,银行金融
AAPL,Apple Inc.,US_STOCK,USD,45,310,349.05,消费电子
09988.HK,阿里巴巴-W,HK_STOCK,HKD,800,82.0,91.4,电商科技`;

export default function SyncLedgerModal({
  open,
  accounts,
  onClose,
  onAddHolding,
  onBatchAddHoldings,
}: SyncLedgerModalProps) {
  const [tab, setTab] = useState<ModalTab>("MANUAL");

  const [category, setCategory] = useState<AssetCategory>("US_STOCK");
  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "acc-ibkr");
  const [quantity, setQuantity] = useState("");
  const [avgCost, setAvgCost] = useState("");
  const [currentPrice, setCurrentPrice] = useState("");
  const [sector, setSector] = useState("");

  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvStatus, setCsvStatus] = useState<string | null>(null);

  const [parsedPreview, setParsedPreview] = useState<AssetHolding[] | null>(
    null
  );
  const [isScanning, setIsScanning] = useState(false);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(quantity);
    const cost = Number(avgCost);
    const price = Number(currentPrice || avgCost || 1);
    if (!name.trim() || !qty || qty <= 0) return;

    const fxDefault =
      currency === "CNY" ? 1 : currency === "USD" ? 6.6856 : 0.854;
    const today = new Date().toISOString().slice(0, 10);
    const id = `h-${Date.now()}`;

    const newHolding: AssetHolding = {
      id,
      symbol: (symbol.trim() || name.slice(0, 6)).toUpperCase(),
      name: name.trim(),
      category,
      subType: CATEGORY_META[category].shortLabel,
      currency,
      accountId,
      quantity: qty,
      avgCost: cost || price,
      avgBuyFxToCNY: fxDefault,
      currentPrice: price || cost,
      prevClosePrice: (price || cost) * 0.992,
      dividendsReceived: 0,
      realizedPnl: 0,
      riskLevel:
        category === "CRYPTO"
          ? "HIGH"
          : category === "CASH"
          ? "LOW"
          : "MEDIUM",
      sector: sector.trim() || CATEGORY_META[category].shortLabel,
      updatedAt: "刚刚录入",
      priceHistory: makeFlatSeries(price || cost),
      transactions: [
        {
          id: `tx-${Date.now()}`,
          assetId: id,
          type: category === "CASH" ? "DEPOSIT" : "BUY",
          date: today,
          quantity: qty,
          price: cost || price,
          fee: 0,
          currency,
          fxRateToCNY: fxDefault,
          note: "手动新增持仓",
        },
      ],
    };

    onAddHolding(newHolding);
    setSymbol("");
    setName("");
    setQuantity("");
    setAvgCost("");
    setCurrentPrice("");
    setSector("");
    onClose();
  };

  const handleImportCSV = () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length <= 1) {
      setCsvStatus("未检测到有效数据行，请保留表头与至少一行记录。");
      return;
    }

    const imported: AssetHolding[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      if (cols.length < 7) continue;
      const [sym, nm, catRaw, curRaw, qtyRaw, costRaw, priceRaw, sec] = cols;
      const cat = (
        catRaw in CATEGORY_META ? catRaw : "A_SHARE"
      ) as AssetCategory;
      const cur = (
        curRaw === "USD" || curRaw === "HKD" ? curRaw : "CNY"
      ) as Currency;
      const qty = Number(qtyRaw);
      const cost = Number(costRaw);
      const price = Number(priceRaw);
      if (!nm || !qty) continue;

      const fxDefault = cur === "CNY" ? 1 : cur === "USD" ? 6.6856 : 0.854;
      const id = `h-csv-${Date.now()}-${i}`;
      imported.push({
        id,
        symbol: sym,
        name: nm,
        category: cat,
        subType: CATEGORY_META[cat].shortLabel,
        currency: cur,
        accountId: accounts[0]?.id ?? "acc-eastmoney",
        quantity: qty,
        avgCost: cost,
        avgBuyFxToCNY: fxDefault,
        currentPrice: price,
        prevClosePrice: price * 0.995,
        dividendsReceived: 0,
        realizedPnl: 0,
        riskLevel: "MEDIUM",
        sector: sec || "CSV导入",
        updatedAt: "CSV 批量导入",
        priceHistory: makeFlatSeries(price),
        transactions: [],
      });
    }

    if (imported.length === 0) {
      setCsvStatus("解析失败，请检查逗号分隔格式。");
      return;
    }

    onBatchAddHoldings(imported);
    setCsvStatus(`成功导入 ${imported.length} 条持仓记录！`);
    setTimeout(() => {
      setCsvStatus(null);
      onClose();
    }, 700);
  };

  const simulateAIScreenshotScan = () => {
    setIsScanning(true);
    setParsedPreview(null);
    setTimeout(() => {
      const demoParsed: AssetHolding[] = [
        {
          id: `h-ai-${Date.now()}-1`,
          symbol: "AAPL",
          name: "Apple Inc.",
          category: "US_STOCK",
          subType: "NASDAQ",
          currency: "USD",
          accountId: "acc-futu",
          quantity: 32,
          avgCost: 312.5,
          avgBuyFxToCNY: 6.71,
          currentPrice: 349.05,
          prevClosePrice: 352.4,
          dividendsReceived: 0,
          realizedPnl: 0,
          riskLevel: "MEDIUM",
          sector: "消费电子",
          updatedAt: "AI 截图解析",
          priceHistory: makeFlatSeries(349.05),
          transactions: [],
        },
        {
          id: `h-ai-${Date.now()}-2`,
          symbol: "01810.HK",
          name: "小米集团-W",
          category: "HK_STOCK",
          subType: "港股主板",
          currency: "HKD",
          accountId: "acc-futu",
          quantity: 3000,
          avgCost: 21.4,
          avgBuyFxToCNY: 0.854,
          currentPrice: 31.25,
          prevClosePrice: 30.6,
          dividendsReceived: 0,
          realizedPnl: 0,
          riskLevel: "MEDIUM",
          sector: "智能硬件",
          updatedAt: "AI 截图解析",
          priceHistory: makeFlatSeries(31.25),
          transactions: [],
        },
      ];
      setParsedPreview(demoParsed);
      setIsScanning(false);
    }, 750);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[#111115] border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h3 className="text-base font-bold text-zinc-100">
              新增标的 / 记账导入
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              支持 A股、港股、美股、Crypto 与现金资产，自动匹配实时行情
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 px-5 pt-4">
          <button
            type="button"
            onClick={() => setTab("MANUAL")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              tab === "MANUAL"
                ? "bg-white text-black border-white"
                : "bg-black border-white/10 text-zinc-400"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            手动录入
          </button>
          <button
            type="button"
            onClick={() => setTab("CSV")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              tab === "CSV"
                ? "bg-white text-black border-white"
                : "bg-black border-white/10 text-zinc-400"
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV 导入
          </button>
          <button
            type="button"
            onClick={() => setTab("SCREENSHOT_AI")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              tab === "SCREENSHOT_AI"
                ? "bg-white text-black border-white"
                : "bg-black border-white/10 text-zinc-400"
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            AI 截图识别
          </button>
        </div>

        <div className="p-5">
          {tab === "MANUAL" && (
            <form onSubmit={handleManualSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    资产类别
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      const next = e.target.value as AssetCategory;
                      setCategory(next);
                      if (next === "US_STOCK" || next === "CRYPTO") {
                        setCurrency("USD");
                      } else if (next === "HK_STOCK") {
                        setCurrency("HKD");
                      } else {
                        setCurrency("CNY");
                      }
                    }}
                    className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                  >
                    {Object.entries(CATEGORY_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    币种
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                    className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                  >
                    <option value="CNY">CNY</option>
                    <option value="USD">USD</option>
                    <option value="HKD">HKD</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    账户
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    代码 / Ticker
                  </label>
                  <input
                    type="text"
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    placeholder="如 AAPL / 600519.SH"
                    className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    资产名称 *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="如 Apple / 活期现金"
                    className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    标签
                  </label>
                  <input
                    type="text"
                    value={sector}
                    onChange={(e) => setSector(e.target.value)}
                    placeholder="如 科技 / 现金"
                    className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    数量 / 现金额 *
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="股数或金额"
                    className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    成本单价
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={avgCost}
                    onChange={(e) => setAvgCost(e.target.value)}
                    placeholder="现金填 1"
                    className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    现价（自动拉取）
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={currentPrice}
                    onChange={(e) => setCurrentPrice(e.target.value)}
                    placeholder="可留空"
                    className="w-full bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-white/5 text-xs text-zinc-300 hover:bg-white/10"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-white hover:bg-zinc-200 text-xs font-semibold text-black transition"
                >
                  保存并同步行情
                </button>
              </div>
            </form>
          )}

          {tab === "CSV" && (
            <div className="space-y-3">
              <div className="text-xs text-zinc-400">
                支持标准 CSV 批量导入（表头：
                <code className="text-zinc-200">
                  symbol,name,category,currency,quantity,avgCost,currentPrice,sector
                </code>
                ）：
              </div>
              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full bg-black border border-white/10 rounded-xl p-3 text-xs font-mono text-zinc-200 focus:outline-none focus:border-white/30"
              />
              {csvStatus && (
                <div className="text-xs text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {csvStatus}
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleImportCSV}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white hover:bg-zinc-200 text-xs font-semibold text-black transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  解析并导入
                </button>
              </div>
            </div>
          )}

          {tab === "SCREENSHOT_AI" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-dashed border-white/20 bg-black p-5 text-center space-y-3">
                <div className="mx-auto w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-zinc-200">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-medium text-zinc-100">
                    持仓截图识别演示
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    上传券商持仓截图或点击一键演示，自动提取代码与持仓数量。
                  </p>
                </div>
                <div className="flex justify-center gap-2">
                  <label className="cursor-pointer px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200">
                    选择截图
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={simulateAIScreenshotScan}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={simulateAIScreenshotScan}
                    className="px-3.5 py-2 rounded-lg bg-white hover:bg-zinc-200 text-xs font-semibold text-black transition"
                  >
                    {isScanning ? "识别中..." : "模拟截图识别"}
                  </button>
                </div>
              </div>

              {parsedPreview && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-emerald-400">
                    已识别 {parsedPreview.length} 项持仓：
                  </div>
                  {parsedPreview.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between text-xs bg-black border border-white/10 rounded-lg px-3 py-2"
                    >
                      <span className="font-semibold text-zinc-100">
                        {p.name} ({p.symbol})
                      </span>
                      <span className="tabular-nums text-zinc-400">
                        {p.quantity} 股 @ {p.avgCost} {p.currency}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onBatchAddHoldings(parsedPreview);
                        setParsedPreview(null);
                        onClose();
                      }}
                      className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-black"
                    >
                      确认导入
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
