"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Download,
  HardDrive,
  LogOut,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { Currency, PortfolioState } from "@/types/asset";
import { isNativeApp } from "@/lib/httpClient";

export interface AuthUser {
  id: string;
  username: string;
  createdAt: string;
}

export interface JianguoyunConfig {
  email: string;
  appPassword: string;
  remotePath: string;
  autoSync: boolean;
}

interface AccountModalProps {
  open: boolean;
  authUser: AuthUser | null;
  cloudSyncing: boolean;
  cloudVersion: number;
  lastCloudSync: string | null;
  jianguoyunConfig: JianguoyunConfig;
  jianguoyunSyncing: boolean;
  lastJianguoyunSync: string | null;
  jianguoyunError: string | null;
  state: PortfolioState;
  autoRefreshSec: number;
  isRefreshing: boolean;
  onClose: () => void;
  onAuthSuccess: (payload: {
    user: AuthUser;
    portfolio: PortfolioState | null;
    updatedAt: string | null;
    version: number;
  }) => void;
  onLogout: () => void;
  onManualCloudSync: () => void;
  onUpdateJianguoyunConfig: (cfg: JianguoyunConfig) => void;
  onTestJianguoyun: () => Promise<string | null>;
  onUploadJianguoyun: () => Promise<void>;
  onDownloadJianguoyun: () => Promise<void>;
  onChangeBaseCurrency: (cur: Currency) => void;
  onToggleColorMode: () => void;
  onChangeAutoRefresh: (sec: number) => void;
  onManualQuoteRefresh: () => void;
  onExportBackup: () => void;
  onImportBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onResetDemo: () => void;
  onClearAllHoldings: () => void;
}

export default function AccountModal({
  open,
  authUser,
  cloudSyncing,
  cloudVersion,
  lastCloudSync,
  jianguoyunConfig,
  jianguoyunSyncing,
  lastJianguoyunSync,
  jianguoyunError,
  state,
  autoRefreshSec,
  isRefreshing,
  onClose,
  onAuthSuccess,
  onLogout,
  onManualCloudSync,
  onUpdateJianguoyunConfig,
  onTestJianguoyun,
  onUploadJianguoyun,
  onDownloadJianguoyun,
  onChangeBaseCurrency,
  onToggleColorMode,
  onChangeAutoRefresh,
  onManualQuoteRefresh,
  onExportBackup,
  onImportBackup,
  onResetDemo,
  onClearAllHoldings,
}: AccountModalProps) {
  const [authTab, setAuthTab] = useState<"LOGIN" | "REGISTER">("REGISTER");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [carryLocalData, setCarryLocalData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [davNotice, setDavNotice] = useState<string | null>(null);
  const [nativeMode, setNativeMode] = useState(false);

  useEffect(() => {
    setNativeMode(isNativeApp());
  }, []);

  if (!open) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const endpoint =
        authTab === "LOGIN" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        authTab === "LOGIN"
          ? { username, password }
          : {
              username,
              password,
              initialState: carryLocalData
                ? state
                : { ...state, holdings: [] },
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        user?: AuthUser;
        portfolio?: PortfolioState | null;
        updatedAt?: string | null;
        version?: number;
      };

      if (!res.ok || !json.ok || !json.user) {
        setAuthError(json.error || "操作失败，请重试");
        return;
      }

      setUsername("");
      setPassword("");
      onAuthSuccess({
        user: json.user,
        portfolio: json.portfolio ?? null,
        updatedAt: json.updatedAt ?? null,
        version: json.version ?? 1,
      });
    } catch {
      setAuthError("网络请求失败，请检查服务是否正常运行");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-start justify-center pt-4 sm:pt-12 px-3 sm:px-4 overflow-y-auto overscroll-contain pb-8"
      onFocusCapture={(e) => {
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) {
          setTimeout(() => {
            el.scrollIntoView({ block: "center", behavior: "smooth" });
          }, 180);
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[#111116] border border-white/15 p-5 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-zinc-100">
            在线账号、坚果云与终端设置
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cloud Account Section */}
        <div className="rounded-xl bg-black border border-white/10 p-4 space-y-3">
          {nativeMode ? (
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-bold text-white">
                  安卓单机独立运行模式
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  不依赖电脑服务器，行情、K线与资产数据直接安全保存在手机本地。如需多设备同步，请配置下方「坚果云 WebDAV 云同步」。
                </p>
              </div>
            </div>
          ) : authUser ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      @{authUser.username}
                    </div>
                    <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {cloudSyncing
                        ? "正在同步至服务端数据库..."
                        : `服务端已同步 · v${cloudVersion}`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/15 text-xs text-zinc-300 hover:text-rose-300 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  退出
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-2 border-t border-white/10">
                <span>
                  {lastCloudSync
                    ? `最近保存：${lastCloudSync}`
                    : "修改持仓/流水会自动保存"}
                </span>
                <button
                  type="button"
                  onClick={onManualCloudSync}
                  disabled={cloudSyncing}
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  立即同步
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <CloudOff className="w-3.5 h-3.5 text-zinc-500" />
                <span>在线账号（保存持仓、流水与设置）</span>
              </div>

              <div className="grid grid-cols-2 rounded-lg bg-[#141419] p-0.5 border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("REGISTER");
                    setAuthError(null);
                  }}
                  className={`py-1.5 rounded-md font-medium transition ${
                    authTab === "REGISTER"
                      ? "bg-white text-black font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  注册新账号
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("LOGIN");
                    setAuthError(null);
                  }}
                  className={`py-1.5 rounded-md font-medium transition ${
                    authTab === "LOGIN"
                      ? "bg-white text-black font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  已有账号登录
                </button>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="用户名（2-32位字母/数字/中文）"
                  className="w-full bg-[#141419] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="密码（至少 6 位）"
                  className="w-full bg-[#141419] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>

              {authTab === "REGISTER" && (
                <label className="flex items-center gap-2 text-[11px] text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={carryLocalData}
                    onChange={(e) => setCarryLocalData(e.target.checked)}
                    className="rounded border-white/20 bg-black"
                  />
                  <span>将当前页面里的持仓与流水同步保存到新账号</span>
                </label>
              )}

              {authError && (
                <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-1.5">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-50 text-black text-xs font-semibold transition"
              >
                {submitting
                  ? "处理中..."
                  : authTab === "REGISTER"
                  ? "注册并开启同步"
                  : "登录并加载账号数据"}
              </button>
            </form>
          )}
        </div>

        {/* Jianguoyun (坚果云) WebDAV Cloud Backup Section */}
        <div className="rounded-xl bg-black border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-bold text-zinc-100">
                坚果云 WebDAV 云同步
              </span>
            </div>
            {lastJianguoyunSync && (
              <span className="text-[10px] text-emerald-400">
                已同步 {lastJianguoyunSync}
              </span>
            )}
          </div>

          <p className="text-[11px] text-zinc-500 leading-relaxed">
            在坚果云网页版「账户信息 → 安全选项 → 第三方应用管理」生成应用密码，即可把全部持仓和交易流水直存到你的坚果云盘：
          </p>

          <div className="space-y-2">
            <input
              type="email"
              value={jianguoyunConfig.email}
              onChange={(e) =>
                onUpdateJianguoyunConfig({
                  ...jianguoyunConfig,
                  email: e.target.value,
                })
              }
              placeholder="坚果云账号邮箱（如 name@qq.com）"
              className="w-full bg-[#141419] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
            <input
              type="password"
              value={jianguoyunConfig.appPassword}
              onChange={(e) =>
                onUpdateJianguoyunConfig({
                  ...jianguoyunConfig,
                  appPassword: e.target.value,
                })
              }
              placeholder="第三方应用密码（非坚果云登录密码）"
              className="w-full bg-[#141419] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
            <input
              type="text"
              value={jianguoyunConfig.remotePath}
              onChange={(e) =>
                onUpdateJianguoyunConfig({
                  ...jianguoyunConfig,
                  remotePath: e.target.value,
                })
              }
              placeholder="/dav/AssetTerminal/portfolio.json"
              className="w-full bg-[#141419] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-zinc-300 placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
          </div>

          <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer select-none pt-0.5">
            <span>修改持仓/流水时自动上传到坚果云</span>
            <input
              type="checkbox"
              checked={jianguoyunConfig.autoSync}
              onChange={(e) =>
                onUpdateJianguoyunConfig({
                  ...jianguoyunConfig,
                  autoSync: e.target.checked,
                })
              }
              className="rounded border-white/20 bg-black"
            />
          </label>

          {jianguoyunError && (
            <div className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-1.5">
              {jianguoyunError}
            </div>
          )}

          {davNotice && !jianguoyunError && (
            <div className="text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-1.5">
              {davNotice}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={jianguoyunSyncing}
              onClick={async () => {
                setDavNotice(null);
                const msg = await onTestJianguoyun();
                if (msg) setDavNotice(msg);
              }}
              className="py-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-medium disabled:opacity-50 transition"
            >
              测试连接
            </button>
            <button
              type="button"
              disabled={jianguoyunSyncing}
              onClick={async () => {
                setDavNotice(null);
                await onUploadJianguoyun();
              }}
              className="inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-300 text-xs font-medium disabled:opacity-50 transition"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              上传备份
            </button>
            <button
              type="button"
              disabled={jianguoyunSyncing}
              onClick={async () => {
                setDavNotice(null);
                await onDownloadJianguoyun();
              }}
              className="inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-300 text-xs font-medium disabled:opacity-50 transition"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              云端恢复
            </button>
          </div>
        </div>

        {/* Preferences & Local Backup Section */}
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">计价基准币种</span>
            <div className="inline-flex rounded-lg bg-black p-0.5 border border-white/10">
              {(["CNY", "USD", "HKD"] as Currency[]).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => onChangeBaseCurrency(cur)}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    state.baseCurrency === cur
                      ? "bg-white text-black"
                      : "text-zinc-400"
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zinc-400">涨跌配色习惯</span>
            <button
              type="button"
              onClick={onToggleColorMode}
              className="px-3 py-1.5 rounded-lg bg-black border border-white/10 text-zinc-200"
            >
              {state.colorMode === "CN" ? "红涨绿跌 (A股)" : "绿涨红跌 (国际)"}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zinc-400">实盘自动刷新间隔</span>
            <div className="flex items-center gap-2">
              <select
                value={autoRefreshSec}
                onChange={(e) => onChangeAutoRefresh(Number(e.target.value))}
                className="bg-[#141418] border border-white/15 rounded-lg px-2.5 py-1.5 text-zinc-100"
              >
                <option value={2}>极速 2 秒</option>
                <option value={5}>每 5 秒</option>
                <option value={15}>每 15 秒</option>
                <option value={30}>每 30 秒</option>
                <option value={0}>仅手动</option>
              </select>
              <button
                type="button"
                onClick={onManualQuoteRefresh}
                className="p-1.5 rounded-lg bg-white/10 text-zinc-200"
                title="立即刷新"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
            >
              <Download className="w-3.5 h-3.5" />
              导出 JSON 备份
            </button>
            <label className="cursor-pointer inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200">
              <Upload className="w-3.5 h-3.5" />
              导入 JSON 备份
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={onImportBackup}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                onResetDemo();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              重置示例数据
            </button>
            <button
              type="button"
              onClick={() => {
                onClearAllHoldings();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清空示例持仓
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
