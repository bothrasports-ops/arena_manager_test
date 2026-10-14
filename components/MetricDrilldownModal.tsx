import React, { useMemo, useState } from 'react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Cell
} from 'recharts';
import { X, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import {
    Booking,
    DrinkInventoryItem,
    PosSale,
    Member,
    Student,
    MembershipPlanDefinition,
    Expense,
    Sport
} from '../types';
import {
    calculateMonthStats,
    getTrailingMonths,
    formatShortMonthLabel,
    formatMonthLabel,
    MonthStats
} from '../lib/comparisonUtil';

// Which MonthStats field a drill-down targets.
export type MetricKey = keyof MonthStats;

// How the drill-down breaks the metric apart for comparison.
export type CompareMode = 'none' | 'period' | 'sport' | 'metric';

interface MetricConfig {
    label: string;
    isCurrency: boolean;
    color: string;
    // Higher is "good" for most revenue metrics; false flips the trend colouring.
    higherIsBetter: boolean;
}

export const METRIC_CONFIG: Record<MetricKey, MetricConfig> = {
    totalRevenue:          { label: 'Total Revenue',       isCurrency: true,  color: '#10b981', higherIsBetter: true },
    totalBookingRevenue:   { label: 'Court Revenue',       isCurrency: true,  color: '#6366f1', higherIsBetter: true },
    totalMembershipRevenue:{ label: 'Membership Revenue',  isCurrency: true,  color: '#8b5cf6', higherIsBetter: true },
    totalCoachingRevenue:  { label: 'Coaching Revenue',    isCurrency: true,  color: '#f59e0b', higherIsBetter: true },
    totalDrinkRevenue:     { label: 'Drink Revenue',       isCurrency: true,  color: '#06b6d4', higherIsBetter: true },
    totalDrinkCost:        { label: 'Drink Cost',          isCurrency: true,  color: '#ef4444', higherIsBetter: false },
    totalExpenses:         { label: 'Operating Expenses',  isCurrency: true,  color: '#ef4444', higherIsBetter: false },
    totalProfit:           { label: 'Estimated Profit',    isCurrency: true,  color: '#6366f1', higherIsBetter: true },
    totalDrinksSold:       { label: 'Drinks Sold',         isCurrency: false, color: '#10b981', higherIsBetter: true },
    bookingCount:          { label: 'Court Bookings',      isCurrency: false, color: '#f59e0b', higherIsBetter: true }
};

// Palette for multi-series (sport / period) comparisons.
const PALETTE = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#ef4444', '#8b5cf6', '#ec4899'];

// Series shown on the chart. `key` matches a field on each chartData row.
interface Series {
    key: string;
    label: string;
    color: string;
}

interface ChartRow {
    label: string;   // x-axis label
    month?: string;  // source "YYYY-MM" (when a single month maps to the row)
    [seriesKey: string]: number | string | undefined;
}

interface MetricDrilldownModalProps {
    metricKey: MetricKey;
    bookings: Booking[];
    inventory: DrinkInventoryItem[];
    posSales: PosSale[];
    members: Member[];
    students: Student[];
    membershipPlans: MembershipPlanDefinition[];
    expenses?: Expense[];
    sportFilter?: string;
    monthsBack?: number;
    onClose: () => void;
}

const RANGE_OPTIONS = [6, 12, 24];

const COMPARE_OPTIONS: { value: CompareMode; label: string }[] = [
    { value: 'none',   label: 'No comparison' },
    { value: 'period', label: 'Previous period' },
    { value: 'sport',  label: 'By sport' },
    { value: 'metric', label: 'By metric' }
];

const MetricDrilldownModal: React.FC<MetricDrilldownModalProps> = ({
                                                                       metricKey,
                                                                       bookings,
                                                                       inventory,
                                                                       posSales,
                                                                       members,
                                                                       students,
                                                                       membershipPlans,
                                                                       expenses = [],
                                                                       sportFilter = 'All',
                                                                       monthsBack = 6,
                                                                       onClose
                                                                   }) => {
    const config = METRIC_CONFIG[metricKey];
    const [rangeCount, setRangeCount] = useState<number>(monthsBack);
    const [compareMode, setCompareMode] = useState<CompareMode>('none');

    // "By metric" lets the user overlay other metrics of the SAME unit
    // (currency vs count) so the shared Y-axis stays meaningful.
    const compatibleMetrics = useMemo(
        () => (Object.keys(METRIC_CONFIG) as MetricKey[])
            .filter(k => METRIC_CONFIG[k].isCurrency === config.isCurrency),
        [config.isCurrency]
    );
    const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>(() => {
        if (config.isCurrency) {
            const base: MetricKey[] = ['totalRevenue', 'totalExpenses', 'totalProfit'];
            const picks = Array.from(new Set<MetricKey>([metricKey, ...base]))
                .filter(k => METRIC_CONFIG[k].isCurrency);
            return picks.slice(0, 4);
        }
        return Array.from(new Set<MetricKey>([metricKey, 'totalDrinksSold', 'bookingCount']));
    });

    const fmt = (v: number) =>
        config.isCurrency ? `₹${Math.round(v).toLocaleString()}` : Math.round(v).toLocaleString();

    // One stats computation per (month, sport); reused across series.
    const statsAt = (month: string, sport: string) => calculateMonthStats(
        month, bookings, inventory, posSales, members, students, membershipPlans, expenses, sport
    );

    // Build the series + chart rows for the active comparison mode.
    const { series, chartData } = useMemo<{ series: Series[]; chartData: ChartRow[] }>(() => {
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

        if (compareMode === 'period') {
            // Current N months vs the N months immediately before, aligned by position.
            const all = getTrailingMonths(currentMonth, rangeCount * 2);
            const prev = all.slice(0, rangeCount);
            const curr = all.slice(rangeCount);
            const s: Series[] = [
                { key: 'current',  label: 'Current period',  color: config.color },
                { key: 'previous', label: 'Previous period', color: '#cbd5e1' }
            ];
            const data: ChartRow[] = curr.map((m, i) => ({
                label: formatShortMonthLabel(m),
                month: m,
                current: Number(statsAt(m, sportFilter)[metricKey]) || 0,
                previous: prev[i] ? (Number(statsAt(prev[i], sportFilter)[metricKey]) || 0) : 0
            }));
            return { series: s, chartData: data };
        }

        if (compareMode === 'sport') {
            const months = getTrailingMonths(currentMonth, rangeCount);
            const sports = Object.values(Sport);
            const s: Series[] = sports.map((sp, i) => ({ key: sp, label: sp, color: PALETTE[i % PALETTE.length] }));
            const data: ChartRow[] = months.map(m => {
                const row: ChartRow = { label: formatShortMonthLabel(m), month: m };
                sports.forEach(sp => { row[sp] = Number(statsAt(m, sp)[metricKey]) || 0; });
                return row;
            });
            return { series: s, chartData: data };
        }

        if (compareMode === 'metric') {
            const months = getTrailingMonths(currentMonth, rangeCount);
            const metrics = selectedMetrics.length ? selectedMetrics : [metricKey];
            const s: Series[] = metrics.map(mk => ({ key: mk, label: METRIC_CONFIG[mk].label, color: METRIC_CONFIG[mk].color }));
            const data: ChartRow[] = months.map(m => {
                const st = statsAt(m, sportFilter);
                const row: ChartRow = { label: formatShortMonthLabel(m), month: m };
                metrics.forEach(mk => { row[mk] = Number(st[mk]) || 0; });
                return row;
            });
            return { series: s, chartData: data };
        }

        // 'none' — single series, month by month.
        const months = getTrailingMonths(currentMonth, rangeCount);
        const s: Series[] = [{ key: 'value', label: config.label, color: config.color }];
        const data: ChartRow[] = months.map(m => ({
            label: formatShortMonthLabel(m),
            month: m,
            value: Number(statsAt(m, sportFilter)[metricKey]) || 0
        }));
        return { series: s, chartData: data };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [compareMode, rangeCount, metricKey, selectedMetrics, config, sportFilter,
        bookings, inventory, posSales, members, students, membershipPlans, expenses]);

    // Per-series totals (used by the legend and the table footer).
    const seriesTotals = series.map(s => ({
        ...s,
        total: chartData.reduce((sum, r) => sum + (Number(r[s.key]) || 0), 0)
    }));

    // Single-series summary numbers (only meaningful in 'none' mode).
    const singleValues = chartData.map(r => Number(r.value) || 0);
    const singleTotal = singleValues.reduce((a, b) => a + b, 0);
    const singleAvg = singleValues.length ? singleTotal / singleValues.length : 0;
    const peak = chartData.reduce<{ value: number; month?: string }>(
        (best, r) => ((Number(r.value) || 0) > best.value ? { value: Number(r.value) || 0, month: r.month } : best),
        { value: -Infinity, month: undefined }
    );

    // Period-over-period totals (only meaningful in 'period' mode).
    const periodCurrent = chartData.reduce((a, r) => a + (Number(r.current) || 0), 0);
    const periodPrevious = chartData.reduce((a, r) => a + (Number(r.previous) || 0), 0);
    const periodChange = periodPrevious === 0 ? null : ((periodCurrent - periodPrevious) / Math.abs(periodPrevious)) * 100;

    const seriesLabelByKey = (key: string) => series.find(s => s.key === key)?.label ?? key;

    const toggleMetric = (mk: MetricKey) => {
        setSelectedMetrics(prev =>
            prev.includes(mk) ? prev.filter(k => k !== mk) : [...prev, mk]
        );
    };

    const showTrend = compareMode === 'none';   // MoM column
    const showChange = compareMode === 'period'; // current-vs-previous column

    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-[2.5rem] w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl p-8 relative animate-in zoom-in-95 duration-300">
                <button
                    onClick={onClose}
                    className="absolute right-6 top-6 p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors z-10"
                >
                    <X className="w-5 h-5" />
                </button>

                {/* Header */}
                <div className="mb-6">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Month-by-month breakdown</p>
                    <h3 className="text-2xl font-black text-slate-900">{config.label}</h3>
                    {sportFilter && sportFilter !== 'All' && compareMode !== 'sport' && (
                        <p className="text-xs font-bold text-indigo-500 uppercase tracking-wide mt-1">Sport: {sportFilter}</p>
                    )}
                </div>

                {/* Controls: timeline + compare-by */}
                <div className="flex flex-col sm:flex-row sm:items-end gap-4 mb-4">
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Timeline</p>
                        <div className="flex items-center gap-2">
                            {RANGE_OPTIONS.map(n => (
                                <button
                                    key={n}
                                    onClick={() => setRangeCount(n)}
                                    className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                                        rangeCount === n
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-slate-50 text-slate-400 hover:text-slate-600 border border-slate-100'
                                    }`}
                                >
                                    {n} Months
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="sm:ml-auto">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Compare by</p>
                        <select
                            value={compareMode}
                            onChange={e => setCompareMode(e.target.value as CompareMode)}
                            className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-100 text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10 cursor-pointer"
                        >
                            {COMPARE_OPTIONS.map(o => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Metric picker (only in "by metric" mode) */}
                {compareMode === 'metric' && (
                    <div className="mb-6">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                            Metrics ({config.isCurrency ? 'currency' : 'counts'})
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {compatibleMetrics.map(mk => {
                                const active = selectedMetrics.includes(mk);
                                return (
                                    <button
                                        key={mk}
                                        onClick={() => toggleMetric(mk)}
                                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all flex items-center gap-1.5 ${
                                            active
                                                ? 'text-white border-transparent'
                                                : 'bg-slate-50 text-slate-400 border-slate-100 hover:text-slate-600'
                                        }`}
                                        style={active ? { backgroundColor: METRIC_CONFIG[mk].color } : undefined}
                                    >
                                        <span
                                            className="w-2 h-2 rounded-full"
                                            style={{ backgroundColor: active ? '#ffffff' : METRIC_CONFIG[mk].color }}
                                        />
                                        {METRIC_CONFIG[mk].label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Summary */}
                {compareMode === 'none' && (
                    <div className="grid grid-cols-3 gap-3 mb-6">
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total</p>
                            <p className="text-lg font-black text-slate-900">{fmt(singleTotal)}</p>
                        </div>
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Monthly Avg</p>
                            <p className="text-lg font-black text-slate-900">{fmt(singleAvg)}</p>
                        </div>
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Peak Month</p>
                            <p className="text-lg font-black text-slate-900">{peak?.month ? formatShortMonthLabel(peak.month) : '—'}</p>
                        </div>
                    </div>
                )}

                {compareMode === 'period' && (
                    <div className="grid grid-cols-3 gap-3 mb-6">
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Current Period</p>
                            <p className="text-lg font-black text-slate-900">{fmt(periodCurrent)}</p>
                        </div>
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Previous Period</p>
                            <p className="text-lg font-black text-slate-900">{fmt(periodPrevious)}</p>
                        </div>
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Change</p>
                            <p className={`text-lg font-black ${
                                periodChange === null ? 'text-slate-400'
                                    : (config.higherIsBetter ? periodChange >= 0 : periodChange < 0) ? 'text-emerald-600' : 'text-rose-600'
                            }`}>
                                {periodChange === null ? '—' : `${periodChange >= 0 ? '+' : ''}${periodChange.toFixed(1)}%`}
                            </p>
                        </div>
                    </div>
                )}

                {(compareMode === 'sport' || compareMode === 'metric') && (
                    <div className="flex flex-wrap gap-2 mb-6">
                        {seriesTotals.map(s => (
                            <div key={s.key} className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-xl border border-slate-100">
                                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: s.color }} />
                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{s.label}</span>
                                <span className="text-sm font-black text-slate-900">{fmt(s.total)}</span>
                            </div>
                        ))}
                    </div>
                )}

                {/* Chart */}
                <div className="h-[260px] w-full mb-6">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                            <YAxis
                                tick={{ fontSize: 11, fontWeight: 700, fill: '#94a3b8' }}
                                axisLine={false}
                                tickLine={false}
                                tickFormatter={(v: number) => config.isCurrency ? `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}` : `${v}`}
                            />
                            <Tooltip
                                formatter={(v: any, name: any) => [fmt(Number(v) || 0), seriesLabelByKey(String(name))]}
                                labelFormatter={(l: any) => String(l ?? '')}
                                contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontWeight: 700, fontSize: 12 }}
                            />
                            {series.map(s => (
                                <Bar key={s.key} dataKey={s.key} name={s.key} fill={s.color} radius={[6, 6, 0, 0]}>
                                    {series.length === 1 && chartData.map((_, i) => <Cell key={i} fill={s.color} />)}
                                </Bar>
                            ))}
                        </BarChart>
                    </ResponsiveContainer>
                </div>

                {/* Table */}
                <div className="overflow-x-auto rounded-2xl border border-slate-100">
                    <table className="w-full text-sm">
                        <thead>
                        <tr className="bg-slate-50 text-slate-400 text-[10px] font-black uppercase tracking-widest">
                            <th className="py-3 px-4 text-left">Month</th>
                            {series.map(s => (
                                <th key={s.key} className="py-3 px-4 text-right">{s.label}</th>
                            ))}
                            {showTrend && <th className="py-3 px-4 text-right">MoM Change</th>}
                            {showChange && <th className="py-3 px-4 text-right">Change</th>}
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                        {chartData.map((row, idx) => {
                            // MoM (single-series) trend from the previous row.
                            let trendCell: React.ReactNode = null;
                            if (showTrend) {
                                const cur = Number(row.value) || 0;
                                const prev = idx === 0 ? null : Number(chartData[idx - 1].value) || 0;
                                const pct = prev === null || prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100;
                                trendCell = renderChange(pct, config.higherIsBetter);
                            }
                            // Period change from current vs previous on the same row.
                            let changeCell: React.ReactNode = null;
                            if (showChange) {
                                const cur = Number(row.current) || 0;
                                const prev = Number(row.previous) || 0;
                                const pct = prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100;
                                changeCell = renderChange(pct, config.higherIsBetter);
                            }
                            return (
                                <tr key={row.month ?? idx} className="hover:bg-slate-50/50 transition-colors">
                                    <td className="py-3 px-4 text-left font-bold text-slate-700">
                                        {row.month ? formatMonthLabel(row.month) : row.label}
                                    </td>
                                    {series.map(s => (
                                        <td key={s.key} className="py-3 px-4 text-right font-black text-slate-900">
                                            {fmt(Number(row[s.key]) || 0)}
                                        </td>
                                    ))}
                                    {showTrend && <td className="py-3 px-4 text-right font-bold">{trendCell}</td>}
                                    {showChange && <td className="py-3 px-4 text-right font-bold">{changeCell}</td>}
                                </tr>
                            );
                        })}
                        </tbody>
                        {series.length > 1 && (
                            <tfoot>
                            <tr className="bg-slate-50 border-t border-slate-100">
                                <td className="py-3 px-4 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Total</td>
                                {seriesTotals.map(s => (
                                    <td key={s.key} className="py-3 px-4 text-right font-black text-slate-900">{fmt(s.total)}</td>
                                ))}
                                {showChange && <td className="py-3 px-4" />}
                            </tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            </div>
        </div>
    );
};

// Shared change-percentage cell with trend colouring/icon.
function renderChange(pct: number | null, higherIsBetter: boolean): React.ReactNode {
    const isFlat = pct === null || Math.abs(pct) < 0.05;
    const isUp = pct !== null && pct > 0;
    const good = higherIsBetter ? isUp : !isUp;
    const color = isFlat ? 'text-slate-400' : good ? 'text-emerald-600' : 'text-rose-600';
    return (
        <span className={`inline-flex items-center gap-1 justify-end ${color}`}>
            {isFlat ? <Minus className="w-3 h-3" /> : isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {pct === null ? '—' : `${Math.abs(pct).toFixed(1)}%`}
        </span>
    );
}

export default MetricDrilldownModal;
