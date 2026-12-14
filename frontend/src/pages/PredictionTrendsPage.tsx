import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import { apiFetch } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { ChartCanvas } from '../components/ChartCanvas';
import type {
  DemandPredictionResponse,
  ProductTrendsResponse,
  StockAnalysisItem,
} from '../types/api';
import { DATE_RANGE_OPTIONS } from '../utils/formatters';

interface PredictionResultEntry {
  product: string;
  prediction: DemandPredictionResponse;
}

const DAILY_CHOICES = [
  { value: 7, label: 'Next 7 Days' },
  { value: 14, label: 'Next 14 Days' },
  { value: 30, label: 'Next 30 Days' },
  { value: 60, label: 'Next 60 Days' },
];

const MONTHLY_CHOICES = [
  { value: 1, label: 'Next Month' },
  { value: 3, label: 'Next 3 Months' },
  { value: 6, label: 'Next 6 Months' },
];

function ptNum(value: number | null | undefined): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(
    value || 0,
  );
}

function usesDailyForecast(
  dateRange: string,
  startDate: string,
  endDate: string,
): boolean {
  if (dateRange === 'last_7_days' || dateRange === 'last_30_days') return true;
  if (dateRange !== 'custom' || !startDate || !endDate) return false;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  return (end.getTime() - start.getTime()) / 86400000 <= 45;
}

function forecastTotal(prediction: DemandPredictionResponse): number {
  return (prediction.forecast || []).reduce(
    (total, point) => total + (Number(point.quantity) || 0),
    0,
  );
}

function wrapProductLabel(label: string): string | string[] {
  if (label.length <= 18) return label;
  const words = label.split(' ');
  const lines: string[] = [];
  let line = '';
  words.forEach((word) => {
    if (`${line} ${word}`.trim().length > 18) {
      if (line.trim()) lines.push(line.trim());
      line = word;
    } else {
      line += ` ${word}`;
    }
  });
  if (line.trim()) lines.push(line.trim());
  return lines;
}

export function PredictionTrendsPage() {
  const [dateRange, setDateRange] = useState('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [forecastHorizon, setForecastHorizon] = useState(7);

  const [categories, setCategories] = useState<string[]>([]);
  const [inventoryCatalog, setInventoryCatalog] = useState<StockAnalysisItem[]>(
    [],
  );

  // Selected products pending in the dropdown vs applied to charts/API
  const [draftProducts, setDraftProducts] = useState<string[]>([]);
  const [appliedProducts, setAppliedProducts] = useState<string[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [predictionResults, setPredictionResults] = useState<
    PredictionResultEntry[]
  >([]);
  const [trendsData, setTrendsData] = useState<ProductTrendsResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const dailyMode = usesDailyForecast(dateRange, startDate, endDate);
  const forecastChoices = dailyMode ? DAILY_CHOICES : MONTHLY_CHOICES;

  useEffect(() => {
    if (!forecastChoices.some((c) => c.value === forecastHorizon)) {
      setForecastHorizon(forecastChoices[0].value);
    }
  }, [forecastChoices, forecastHorizon]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('click', handleOutside);
    return () => document.removeEventListener('click', handleOutside);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadFilterMetadata() {
      try {
        const [catRes, stockRes] = await Promise.all([
          apiFetch<{ categories: string[] }>('/api/dashboard/categories'),
          apiFetch<StockAnalysisItem[]>('/api/product-analysis/stock-analysis'),
        ]);
        if (!active) return;
        setCategories(catRes.categories || []);
        setInventoryCatalog(Array.isArray(stockRes) ? stockRes : []);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load category filters.',
          );
        }
      }
    }
    void loadFilterMetadata();
    return () => {
      active = false;
    };
  }, []);

  const categoryProducts = useMemo(() => {
    if (!category) return [];
    return [
      ...new Set(
        inventoryCatalog
          .filter((item) => item.category === category)
          .map((item) => item.productName),
      ),
    ].sort();
  }, [inventoryCatalog, category]);

  const buildBaseParams = useCallback(() => {
    const params = new URLSearchParams();
    if (dateRange === 'custom') {
      if (startDate) params.set('start_date', startDate);
      if (endDate) params.set('end_date', endDate);
    } else {
      params.set('date_range', dateRange);
    }
    if (category) {
      params.set('category', category);
    }
    return params;
  }, [dateRange, startDate, endDate, category]);

  const loadData = useCallback(
    async (selected: string[]) => {
      setLoading(true);
      setError(null);
      try {
        const trendsPromise: Promise<ProductTrendsResponse> = selected.length
          ? Promise.all(
              selected.map((prod) => {
                const p = buildBaseParams();
                p.set('product', prod);
                p.set('limit', '1');
                return apiFetch<ProductTrendsResponse>(
                  `/api/trends?${p.toString()}`,
                );
              }),
            ).then((responses) => ({
              items: responses.flatMap((r) => r.items || []),
              trend_status_rule: responses[0]?.trend_status_rule || '',
            }))
          : (() => {
              const p = buildBaseParams();
              p.set('limit', '40');
              return apiFetch<ProductTrendsResponse>(
                `/api/trends?${p.toString()}`,
              );
            })();

        const predictionsPromise: Promise<PredictionResultEntry[]> =
          selected.length
            ? Promise.all(
                selected.map(async (prod) => {
                  const p = buildBaseParams();
                  p.set('product', prod);
                  p.set('periods', String(forecastHorizon));
                  try {
                    const pred = await apiFetch<DemandPredictionResponse>(
                      `/api/predictions?${p.toString()}`,
                    );
                    return { product: prod, prediction: pred };
                  } catch {
                    return {
                      product: prod,
                      prediction: {
                        available: false,
                        product: prod,
                        historical_demand: [],
                        forecast: [],
                        reasons: [],
                      },
                    };
                  }
                }),
              )
            : Promise.resolve([]);

        const [trendsRes, predRes] = await Promise.all([
          trendsPromise,
          predictionsPromise,
        ]);
        setTrendsData(trendsRes);
        setPredictionResults(predRes);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load analysis.',
        );
      } finally {
        setLoading(false);
      }
    },
    [buildBaseParams, forecastHorizon],
  );

  useEffect(() => {
    if (dateRange === 'custom' && !startDate && !endDate) return;
    void loadData(appliedProducts);
  }, [dateRange, startDate, endDate, category, forecastHorizon, appliedProducts, loadData]);

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    setDraftProducts([]);
    setAppliedProducts([]);
    setPredictionResults([]);
  };

  const toggleProductDraft = (name: string) => {
    setDraftProducts((prev) => {
      if (prev.includes(name)) {
        return prev.filter((item) => item !== name);
      }
      if (prev.length >= 5) {
        setError('You can select a maximum of 5 products.');
        return prev;
      }
      setError(null);
      return [...prev, name];
    });
  };

  const applySelectedProducts = () => {
    if (draftProducts.length === 0) {
      setError('Please select at least one product.');
      return;
    }
    setError(null);
    setDropdownOpen(false);
    setAppliedProducts(draftProducts);
  };

  const overviewStats = useMemo(() => {
    const valid = predictionResults.filter((item) => item.prediction.available);
    if (!valid.length) {
      return { average: '—', predicted: '—', direction: '—' };
    }
    const avgHistorical =
      valid.reduce(
        (sum, item) => sum + (item.prediction.recent_average_demand || 0),
        0,
      ) / valid.length;
    const avgForecast =
      valid.reduce((sum, item) => sum + forecastTotal(item.prediction), 0) /
      valid.length;

    const increasing = valid.filter(
      (item) => item.prediction.trend_direction === 'Increasing',
    ).length;
    const decreasing = valid.filter(
      (item) => item.prediction.trend_direction === 'Decreasing',
    ).length;
    let direction = 'Stable';
    if (increasing > decreasing) direction = 'Increasing';
    else if (decreasing > increasing) direction = 'Decreasing';

    return {
      average: `${ptNum(avgHistorical)} units`,
      predicted: `${ptNum(avgForecast)} units`,
      direction,
    };
  }, [predictionResults]);

  const comparisonChartConfig = useMemo<ChartConfiguration<'bar'> | null>(() => {
    if (!predictionResults.length) return null;
    const labels = predictionResults.map((item) => item.product);
    const historical = predictionResults.map(
      (item) => (item.prediction.recent_average_demand ?? 0) * forecastHorizon,
    );
    const forecast = predictionResults.map((item) =>
      forecastTotal(item.prediction),
    );

    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Historical Demand',
            data: historical,
            backgroundColor: '#e86252',
            borderColor: '#c94d42',
            borderWidth: 1,
            barThickness: 35,
            categoryPercentage: 1.0,
            barPercentage: 1.0,
          },
          {
            label: 'Forecast Demand',
            data: forecast,
            backgroundColor: '#e87ea1',
            borderColor: '#b9366d',
            borderWidth: 1,
            barThickness: 35,
            categoryPercentage: 1.0,
            barPercentage: 1.0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'top' },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${Number(ctx.parsed.y).toLocaleString()} units`,
            },
          },
        },
        scales: {
          x: {
            title: { display: true, text: 'Products' },
            offset: true,
            ticks: {
              autoSkip: false,
              font: { size: 11 },
              callback(value) {
                const rawLabel = this.getLabelForValue(Number(value));
                return wrapProductLabel(rawLabel);
              },
            },
          },
          y: {
            beginAtZero: true,
            title: { display: true, text: 'Demand Units' },
            afterFit(scale) {
              scale.width = 100;
            },
          },
        },
      },
    };
  }, [predictionResults, forecastHorizon]);

  const trendItems = (trendsData?.items || []).slice(0, 8);

  return (
    <AppLayout
      title="Prediction & Trends"
      subtitle="Demand forecasting & market trend analysis"
      error={error}
      onDismissError={() => setError(null)}
      loading={loading}
      loadingMessage="Calculating forecast..."
    >
      {/* Filters */}
      <section className="mb-6 flex flex-wrap items-end gap-4 rounded-xl border border-clover-border bg-beige px-5 py-4 shadow-clover-sm">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="ptDate"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Date Range
          </label>
          <select
            id="ptDate"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="min-w-[160px] max-w-[230px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            {DATE_RANGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {dateRange === 'custom' && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="ptStartDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                From
              </label>
              <input
                id="ptStartDate"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="ptEndDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                To
              </label>
              <input
                id="ptEndDate"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="ptCategory"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Category
          </label>
          <select
            id="ptCategory"
            value={category}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="min-w-[160px] max-w-[230px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        {/* Multi-product selector */}
        <div
          ref={dropdownRef}
          className="relative flex min-w-[240px] flex-col gap-1.5"
        >
          <label className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Products (select up to 5)
          </label>
          <div className="relative w-full">
            <button
              type="button"
              onClick={() => setDropdownOpen((open) => !open)}
              className="flex h-[38px] w-full cursor-pointer items-center justify-between rounded-lg border border-clover-border bg-powder-blush px-3 text-left text-sm font-semibold text-clover-ink transition hover:border-neon-pink focus:outline-none"
            >
              <span className="truncate">
                {appliedProducts.length > 0
                  ? `${appliedProducts.length} product${appliedProducts.length === 1 ? '' : 's'} selected`
                  : 'Select products'}
              </span>
              <span aria-hidden="true">&#9660;</span>
            </button>

            {dropdownOpen && (
              <div className="absolute top-[calc(100%+6px)] left-0 z-1000 w-full rounded-lg border border-[#d8dee8] bg-beige p-2.5 shadow-[0_8px_20px_rgba(0,0,0,0.12)]">
                <div className="max-h-[220px] overflow-y-auto">
                  {!category ? (
                    <span className="block p-2.5 text-[0.85rem] text-clover-muted">
                      Please select a category first.
                    </span>
                  ) : categoryProducts.length === 0 ? (
                    <span className="block p-2.5 text-[0.85rem] text-clover-muted">
                      No products found
                    </span>
                  ) : (
                    categoryProducts.map((name) => {
                      const checked = draftProducts.includes(name);
                      return (
                        <label
                          key={name}
                          className="flex cursor-pointer items-center gap-2 rounded-md p-2 transition hover:bg-powder-blush/55"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProductDraft(name)}
                            className="h-4 w-4 cursor-pointer accent-neon-pink"
                          />
                          <span className="text-[0.85rem] font-semibold text-clover-ink">
                            {name}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>

                <div className="mt-2 border-t border-clover-border pt-2 text-xs font-semibold text-clover-muted">
                  {draftProducts.length} / 5 selected
                </div>

                <button
                  type="button"
                  onClick={applySelectedProducts}
                  className="bg-brand-gradient bg-brand-gradient-hover mt-2.5 w-full cursor-pointer rounded-md border-0 px-3 py-2 font-semibold text-clover-ink transition"
                >
                  OK
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="ptForecast"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Forecast
          </label>
          <select
            id="ptForecast"
            value={forecastHorizon}
            onChange={(e) => setForecastHorizon(Number(e.target.value))}
            className="min-w-[160px] max-w-[230px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            {forecastChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Demand Overview */}
      <h3 className="mt-7 mb-3 text-[0.78rem] font-bold tracking-[0.08em] text-clover-muted uppercase">
        Demand Overview
      </h3>
      <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-neon-pink bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Average Demand
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {overviewStats.average}
          </span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-vibrant-coral bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Predicted
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {overviewStats.predicted}
          </span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-petal-rouge bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Trend Direction
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {overviewStats.direction}
          </span>
        </div>
      </section>

      {/* Historical vs Forecast Chart */}
      <h3 className="mt-7 mb-3 text-[0.78rem] font-bold tracking-[0.08em] text-clover-muted uppercase">
        Historical vs Forecast Demand
      </h3>
      <section className="mb-6 rounded-xl border border-powder-blush bg-beige p-5 shadow-[0_8px_22px_rgba(112,45,68,0.12)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-clover-ink">
            Product Demand Comparison
          </h3>
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-clover-muted">
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-3 w-3 rounded-xs bg-[#e86252]" />
              Historical Demand
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-3 w-3 rounded-xs bg-[#e87ea1]" />
              Forecast Demand
            </span>
          </div>
        </div>

        <div className="h-[400px] rounded-lg bg-beige">
          {comparisonChartConfig ? (
            <ChartCanvas config={comparisonChartConfig} />
          ) : (
            <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-powder-blush text-center text-sm font-semibold text-clover-muted">
              Select a category and up to 5 products (then click OK) to compare
              historical and forecast demand.
            </div>
          )}
        </div>
      </section>

      {/* Product Trends */}
      <h3 className="mt-7 mb-3 text-[0.78rem] font-bold tracking-[0.08em] text-clover-muted uppercase">
        Product Trends
      </h3>
      <section>
        <div className="rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Top Products by Current Demand
          </h3>

          <div className="grid gap-2.5">
            {trendItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-clover-muted">
                No products found for the selected filters.
              </p>
            ) : (
              trendItems.map((item, idx) => (
                <div
                  key={`${item.product}-${idx}`}
                  className="grid grid-cols-[2rem_1fr_auto] items-center gap-2 border-b border-clover-border py-2.5 last:border-b-0"
                >
                  <strong className="text-clover-ink">{idx + 1}</strong>
                  <span className="font-medium text-clover-ink">
                    {item.product}
                  </span>
                  <strong className="rounded-full border border-powder-blush bg-[#f9e5e7] px-3 py-1 text-[0.86rem] whitespace-nowrap text-[#9f2052]">
                    {item.trend_status || 'Unavailable'} &middot;{' '}
                    {item.trend_score == null ? '—' : ptNum(item.trend_score)}
                  </strong>
                </div>
              ))
            )}
          </div>

          <p className="mt-4 border-t border-clover-border pt-3.5 text-[0.82rem] leading-relaxed text-clover-muted">
            <strong>Trend score:</strong> &ge;80 Strongly Trending &middot;
            &ge;60 Trending &middot; &ge;40 Stable &middot; &ge;20 Declining
            &middot; &lt;20 Strongly Declining
          </p>
        </div>
      </section>
    </AppLayout>
  );
}
