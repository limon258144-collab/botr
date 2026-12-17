import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Gift,
  ShieldCheck,
  Wallet,
  ArrowDownToLine,
  MonitorPlay
} from 'lucide-react';
import {
  CandlePoint,
  Language,
  SignalDirection,
  TradeExecutionRecord
} from '../types/trading';
import { TRANSLATIONS } from '../utils/i18n';
import { formatDateTime } from '../utils/passkeyStorage';

interface TradingChartTerminalProps {
  lang: Language;
  isScanning: boolean;
  trades: TradeExecutionRecord[];
  selectedAsset: string;
  onSelectAsset: (asset: string) => void;
  tradeAmount: number;
  onChangeTradeAmount: (amount: number) => void;
  onManualTradeClick: (direction: SignalDirection, price: number) => void;
  lastAutoClickedAction: SignalDirection | null;
  onPriceChange?: (price: number) => void;
  onCandlesChange?: (candles: CandlePoint[]) => void;
}

export const ASSETS = [
  { symbol: 'EUR/USD (OTC)', base: 1.0842, payout: 92 },
  { symbol: 'GBP/JPY (OTC)', base: 191.45, payout: 90 },
  { symbol: 'USD/JPY (OTC)', base: 154.62, payout: 89 },
  { symbol: 'AUD/USD (OTC)', base: 0.6548, payout: 87 },
  { symbol: 'BTC/USD', base: 94280.0, payout: 88 },
  { symbol: 'XAU/USD', base: 2642.5, payout: 91 }
];

function generateInitialCandles(basePrice: number, count = 42): CandlePoint[] {
  const list: CandlePoint[] = [];
  let prev = basePrice;
  const now = Date.now();
  const vol = basePrice * 0.00095;
  let regimeBias = Math.random() < 0.5 ? -0.18 : 0.18;
  for (let i = count - 1; i >= 0; i--) {
    if (i % 9 === 0) {
      regimeBias = Math.random() < 0.5 ? -0.22 : 0.22;
    }
    const open = prev;
    const delta = (Math.random() - 0.5 + regimeBias) * vol;
    const close = Number((open + delta).toFixed(basePrice > 100 ? 2 : 5));
    const high = Number(
      (Math.max(open, close) + Math.random() * vol * 0.6).toFixed(basePrice > 100 ? 2 : 5)
    );
    const low = Number(
      (Math.min(open, close) - Math.random() * vol * 0.6).toFixed(basePrice > 100 ? 2 : 5)
    );
    list.push({
      time: now - i * 2000,
      open,
      high,
      low,
      close
    });
    prev = close;
  }
  return list;
}

export const TradingChartTerminal: React.FC<TradingChartTerminalProps> = ({
  lang,
  isScanning,
  trades,
  selectedAsset,
  onSelectAsset,
  tradeAmount,
  onChangeTradeAmount,
  onManualTradeClick,
  lastAutoClickedAction,
  onPriceChange,
  onCandlesChange
}) => {
  const t = TRANSLATIONS[lang];
  const assetMeta = ASSETS.find((a) => a.symbol === selectedAsset) || ASSETS[0];
  const [candles, setCandles] = useState<CandlePoint[]>(() =>
    generateInitialCandles(assetMeta.base)
  );
  const [nonTradeNotice, setNonTradeNotice] = useState<string | null>(null);
  const priceRef = useRef<number>(assetMeta.base);

  const waveDirRef = useRef<number>(Math.random() < 0.5 ? -0.16 : 0.16);
  const waveTickRef = useRef<number>(0);

  useEffect(() => {
    const fresh = generateInitialCandles(assetMeta.base);
    setCandles(fresh);
    const latest = fresh[fresh.length - 1].close;
    priceRef.current = latest;
    onPriceChange?.(latest);
    onCandlesChange?.(fresh);
  }, [assetMeta.symbol, assetMeta.base]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCandles((prev) => {
        if (prev.length === 0) return prev;
        waveTickRef.current += 1;
        if (waveTickRef.current % 8 === 0) {
          waveDirRef.current = Math.random() < 0.5 ? -0.2 : 0.2;
        }
        const last = prev[prev.length - 1];
        const vol = assetMeta.base * 0.0008;
        const decimals = assetMeta.base > 100 ? 2 : 5;
        const open = last.close;
        const delta = (Math.random() - 0.5 + waveDirRef.current) * vol;
        const close = Number((open + delta).toFixed(decimals));
        const high = Number(
          (Math.max(open, close) + Math.random() * vol * 0.55).toFixed(decimals)
        );
        const low = Number(
          (Math.min(open, close) - Math.random() * vol * 0.55).toFixed(decimals)
        );
        priceRef.current = close;
        onPriceChange?.(close);
        const next = [...prev.slice(1), { time: Date.now(), open, high, low, close }];
        onCandlesChange?.(next);
        return next;
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, [assetMeta.base, onPriceChange, onCandlesChange]);

  const currentPrice = candles[candles.length - 1]?.close ?? assetMeta.base;
  const prevPrice = candles[candles.length - 2]?.close ?? currentPrice;
  const priceDiff = currentPrice - prevPrice;

  const { minP, maxP } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const c of candles) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }
    const pad = (max - min) * 0.14 || assetMeta.base * 0.001;
    return { minP: min - pad, maxP: max + pad };
  }, [candles, assetMeta.base]);

  const chartWidth = 760;
  const chartHeight = 320;
  const toY = (price: number) =>
    chartHeight - ((price - minP) / Math.max(0.00001, maxP - minP)) * (chartHeight - 28) - 14;

  const emaPoints = useMemo(() => {
    return candles
      .map((c, idx) => {
        const slice = candles.slice(Math.max(0, idx - 4), idx + 1);
        const avg = slice.reduce((acc, item) => acc + item.close, 0) / slice.length;
        const x = (idx / Math.max(1, candles.length - 1)) * (chartWidth - 64) + 16;
        return `${x.toFixed(1)},${toY(avg).toFixed(1)}`;
      })
      .join(' ');
  }, [candles, minP, maxP]);

  return (
    <div className="space-y-6">
      {/* Broker Simulation Toolbar (contains intentional non-trade buttons to prove Safe Click Guard) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0c1324] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="asset-select">
            {t.marketPairLabel}
          </label>
          <select
            id="asset-select"
            value={selectedAsset}
            onChange={(e) => onSelectAsset(e.target.value)}
            className="rounded-lg border border-white/15 bg-[#060a14] px-3 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
          >
            {ASSETS.map((a) => (
              <option key={a.symbol} value={a.symbol}>
                {a.symbol}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>
              {t.payoutLabel}:{' '}
              <strong className="font-mono-tabular text-[#10b981]">{assetMeta.payout}%</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-sm font-semibold text-white">
              {currentPrice.toFixed(assetMeta.base > 100 ? 2 : 5)}
            </span>
            <span
              className={`font-mono-tabular text-xs font-medium ${
                priceDiff >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]'
              }`}
            >
              {priceDiff >= 0 ? '+' : ''}
              {priceDiff.toFixed(assetMeta.base > 100 ? 2 : 5)}
            </span>
          </div>
        </div>

        {/* Non-trade broker header buttons strictly excluded by Auto-Trade selector */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-non-trade="demo"
            onClick={() =>
              setNonTradeNotice(
                lang === 'bn'
                  ? 'Demo বাটন (অটো-ট্রেড এটি কখনো ক্লিক করবে না)'
                  : 'Demo Account button (Strictly excluded from Auto-Trade)'
              )
            }
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-[#111a30] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <MonitorPlay className="h-3.5 w-3.5 text-slate-400" />
            {t.demoBtn}
          </button>
          <button
            type="button"
            data-non-trade="bonus"
            onClick={() =>
              setNonTradeNotice(
                lang === 'bn'
                  ? 'Bonus বাটন (অটো-ট্রেড এটি কখনো ক্লিক করবে না)'
                  : 'Bonus button (Strictly excluded from Auto-Trade)'
              )
            }
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-[#111a30] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <Gift className="h-3.5 w-3.5 text-[#a855f7]" />
            {t.bonusBtn}
          </button>
          <button
            type="button"
            data-non-trade="withdraw"
            onClick={() =>
              setNonTradeNotice(
                lang === 'bn'
                  ? 'Withdrawal বাটন (অটো-ট্রেড এটি কখনো ক্লিক করবে না)'
                  : 'Withdrawal button (Strictly excluded from Auto-Trade)'
              )
            }
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-[#111a30] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <ArrowDownToLine className="h-3.5 w-3.5 text-slate-400" />
            {t.withdrawBtn}
          </button>
          <button
            type="button"
            data-non-trade="deposit"
            onClick={() =>
              setNonTradeNotice(
                lang === 'bn'
                  ? 'Deposit বাটন (অটো-ট্রেড এটি কখনো ক্লিক করবে না)'
                  : 'Deposit button (Strictly excluded from Auto-Trade)'
              )
            }
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#00e5ff]/40 bg-[#00e5ff]/10 px-3 py-1.5 text-xs font-semibold text-[#00e5ff] transition-colors hover:bg-[#00e5ff]/20"
          >
            <Wallet className="h-3.5 w-3.5" />
            {t.depositBtn}
          </button>
        </div>
      </div>

      {nonTradeNotice && (
        <div className="flex items-center justify-between rounded-lg border border-[#a855f7]/35 bg-[#a855f7]/10 px-4 py-2 text-xs text-slate-200">
          <span>{nonTradeNotice}</span>
          <button
            type="button"
            onClick={() => setNonTradeNotice(null)}
            className="ml-3 font-medium text-slate-400 hover:text-white"
          >
            ×
          </button>
        </div>
      )}

      {/* Candlestick Chart + Trade Execution Buttons */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0c1324] p-4 lg:col-span-9">
          <svg
            id="tl-terminal-chart-svg"
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="h-64 w-full sm:h-80"
            role="img"
            aria-label={`${selectedAsset} live candlestick chart`}
          >
            <rect x="0" y="0" width={chartWidth} height={chartHeight} fill="#0c1324" />
            {/* Grid Lines */}
            {[0.2, 0.4, 0.6, 0.8].map((ratio) => {
              const y = ratio * chartHeight;
              const priceVal = maxP - ratio * (maxP - minP);
              return (
                <g key={ratio}>
                  <line
                    x1="0"
                    y1={y}
                    x2={chartWidth - 56}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeDasharray="4 4"
                  />
                  <text
                    x={chartWidth - 50}
                    y={y + 4}
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {priceVal.toFixed(assetMeta.base > 100 ? 1 : 4)}
                  </text>
                </g>
              );
            })}

            {/* Moving Average Line */}
            <polyline
              fill="none"
              stroke="#00e5ff"
              strokeWidth="1.5"
              strokeOpacity="0.65"
              points={emaPoints}
            />

            {/* Candlesticks */}
            {candles.map((c, idx) => {
              const x = (idx / Math.max(1, candles.length - 1)) * (chartWidth - 64) + 16;
              const isBull = c.close >= c.open;
              const color = isBull ? '#10b981' : '#ef4444';
              const yHigh = toY(c.high);
              const yLow = toY(c.low);
              const yOpen = toY(c.open);
              const yClose = toY(c.close);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyHeight = Math.max(3, Math.abs(yClose - yOpen));

              return (
                <g key={c.time + '-' + idx}>
                  <line
                    x1={x}
                    y1={yHigh}
                    x2={x}
                    y2={yLow}
                    stroke={color}
                    strokeWidth="1.5"
                  />
                  <rect
                    x={x - 4.5}
                    y={bodyTop}
                    width="9"
                    height={bodyHeight}
                    rx="1"
                    fill={color}
                  />
                </g>
              );
            })}

            {/* Current Price Line */}
            <line
              x1="0"
              y1={toY(currentPrice)}
              x2={chartWidth - 54}
              y2={toY(currentPrice)}
              stroke="#a855f7"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <rect
              x={chartWidth - 54}
              y={toY(currentPrice) - 10}
              width="54"
              height="20"
              rx="4"
              fill="#a855f7"
            />
            <text
              x={chartWidth - 50}
              y={toY(currentPrice) + 3.5}
              fill="#ffffff"
              fontSize="10"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              {currentPrice.toFixed(assetMeta.base > 100 ? 1 : 4)}
            </text>
          </svg>

          {/* Chart-scoped Laser Scan Overlay */}
          {isScanning && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#00e5ff]/[0.04]">
              <div className="animate-laser-sweep h-1.5 w-full bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent shadow-[0_0_28px_6px_rgba(0,229,255,0.75)]" />
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="rounded-lg border border-[#00e5ff]/40 bg-[#060a14]/90 px-4 py-2 text-xs font-semibold text-[#00e5ff]">
                  {t.scanningLabel}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Trade Amount & Targetable Buy/Sell Terminal Column */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#0c1324] p-4 lg:col-span-3">
          <div>
            <label
              htmlFor="trade-amount-input"
              className="block text-xs font-medium text-slate-400"
            >
              {t.tradeAmountLabel}
            </label>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeTradeAmount(Math.max(5, tradeAmount - 10))}
                className="rounded-lg border border-white/10 bg-[#111a30] px-3 py-2 font-mono-tabular text-sm font-semibold text-slate-200 hover:border-white/25"
              >
                -
              </button>
              <input
                id="trade-amount-input"
                type="number"
                min={1}
                max={10000}
                value={tradeAmount}
                onChange={(e) => onChangeTradeAmount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border border-white/15 bg-[#060a14] px-3 py-2 text-center font-mono-tabular text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
              />
              <button
                type="button"
                onClick={() => onChangeTradeAmount(tradeAmount + 10)}
                className="rounded-lg border border-white/10 bg-[#111a30] px-3 py-2 font-mono-tabular text-sm font-semibold text-slate-200 hover:border-white/25"
              >
                +
              </button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[10, 25, 50, 100].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => onChangeTradeAmount(amt)}
                  className={`rounded-md border py-1 font-mono-tabular text-xs font-medium transition-colors ${
                    tradeAmount === amt
                      ? 'border-[#00e5ff]/60 bg-[#00e5ff]/15 text-[#00e5ff]'
                      : 'border-white/10 bg-[#060a14] text-slate-400 hover:text-white'
                  }`}
                >
                  ${amt}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              id="tl-sim-buy-btn"
              data-trade-action="buy"
              onClick={() => onManualTradeClick('UP', currentPrice)}
              className={`flex w-full items-center justify-center gap-2 rounded-xl border border-[#10b981]/50 bg-[#10b981] px-4 py-3.5 text-sm font-bold text-slate-950 transition-transform active:scale-[0.98] hover:bg-[#14c98d] focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                lastAutoClickedAction === 'UP' ? 'ring-2 ring-[#00e5ff] ring-offset-2 ring-offset-[#0c1324]' : ''
              }`}
            >
              <ArrowUpRight className="h-5 w-5" strokeWidth={2.5} />
              <span>{t.buyUpBtn}</span>
            </button>

            <button
              type="button"
              id="tl-sim-sell-btn"
              data-trade-action="sell"
              onClick={() => onManualTradeClick('DOWN', currentPrice)}
              className={`flex w-full items-center justify-center gap-2 rounded-xl border border-[#ef4444]/50 bg-[#ef4444] px-4 py-3.5 text-sm font-bold text-white transition-transform active:scale-[0.98] hover:bg-[#f05252] focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                lastAutoClickedAction === 'DOWN' ? 'ring-2 ring-[#00e5ff] ring-offset-2 ring-offset-[#0c1324]' : ''
              }`}
            >
              <ArrowDownRight className="h-5 w-5" strokeWidth={2.5} />
              <span>{t.sellDownBtn}</span>
            </button>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-[#060a14] p-2.5 text-[11px] leading-relaxed text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00e5ff]" />
            <span>{t.safeClickNotice}</span>
          </div>
        </div>
      </div>

      {/* Executed Trades Table */}
      <div className="rounded-xl border border-white/10 bg-[#0c1324]">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-semibold text-white">{t.recentTradesTitle}</h3>
          <span className="font-mono-tabular text-xs text-slate-400">{trades.length}</span>
        </div>

        {trades.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-400">{t.noTradesYet}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="px-4 py-2.5 font-medium">{t.colTime}</th>
                  <th className="px-4 py-2.5 font-medium">{t.colAsset}</th>
                  <th className="px-4 py-2.5 font-medium">{t.colDirection}</th>
                  <th className="px-4 py-2.5 font-medium">{t.colTimeframe}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colEntry}</th>
                  <th className="px-4 py-2.5 font-medium">{t.colMode}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colResult}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {trades.slice(0, 12).map((tr) => (
                  <tr key={tr.id} className="hover:bg-white/[0.02]">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono-tabular text-slate-400">
                      {formatDateTime(tr.executedAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium text-white">
                      {tr.asset}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          tr.direction === 'UP' ? 'text-[#10b981]' : 'text-[#ef4444]'
                        }`}
                      >
                        {tr.direction === 'UP' ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        )}
                        {tr.direction}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono-tabular text-slate-300">
                      {tr.timeframe}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono-tabular text-slate-200">
                      {tr.entryPrice.toFixed(tr.entryPrice > 100 ? 2 : 5)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono-tabular text-slate-400">
                      {tr.mode} ({tr.batchIndex}/{tr.batchTotal})
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-2.5 text-right font-mono-tabular font-semibold ${
                        tr.outcome === 'WIN'
                          ? 'text-[#10b981]'
                          : tr.outcome === 'LOSS'
                          ? 'text-[#ef4444]'
                          : 'text-[#00e5ff]'
                      }`}
                    >
                      {tr.outcome} · ${tr.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
