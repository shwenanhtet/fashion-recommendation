import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import { apiFetch } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { ChartCanvas } from '../components/ChartCanvas';
import type { DashboardDataResponse, StockAnalysisItem } from '../types/api';
import { DATE_RANGE_OPTIONS, formatNumber, formatShortDate } from '../utils/formatters';

export function DashboardPage() {
  const [dateRange, setDateRange] = useState('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('all');
  const [product, setProduct] = useState('');

  const [categories, setCategories] = useState<string[]>([]);
  const [inventoryCatalog, setInventoryCatalog] = useState<StockAnalysisItem[]>([]);
  const [data, setData] = useState<DashboardDataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    async function loadFilters() {
      try {
        const [catRes, stockRes] = await Promise.all([
          apiFetch<{ categories: string[] }>('/api/dashboard/categories'),
          apiFetch<StockAnalysisItem[]>('/api/product-analysis/stock-analysis'),
        ]);
        if (!active) return;
        setCategories(catRes.categories || []);
        setInventoryCatalog(Array.isArray(stockRes) ? stockRes : []);
      } catch {
        // Non-critical filter metadata
      }
    }
    void loadFilters();
    return () => {
      active = false;
    };
  }, []);

  const productOptions = useMemo(() => {
    const names = [
      ...new Set(
        inventoryCatalog
          .filter((item) => category === 'all' || item.category === category)
          .map((item) => item.productName),
      ),
    ];
    return names.sort();
  }, [inventoryCatalog, category]);

  useEffect(() => {
    if (product && !productOptions.includes(product)) {
      setProduct('');
    }
  }, [product, productOptions]);

  const loadDashboard = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (dateRange === 'custom') {
        if (startDate) params.set('start_date', startDate);
        if (endDate) params.set('end_date', endDate);
      } else {
        params.set('date_range', dateRange);
      }
      if (category && category !== 'all') {
        params.set('category', category);
      }
      if (product) {
        params.set('product', product);
      }
      params.set('top_limit', '10');
      params.set('recent_limit', '10');

      const response = await apiFetch<DashboardDataResponse>(
        `/api/dashboard/data?${params.toString()}`,
        { signal: controller.signal },
      );
      setData(response);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while loading dashboard data.',
        );
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }, [dateRange, startDate, endDate, category, product]);

  useEffect(() => {
    if (dateRange === 'custom' && !startDate && !endDate) {
      return;
    }
    void loadDashboard();
    return () => {
      abortRef.current?.abort();
    };
  }, [dateRange, startDate, endDate, loadDashboard]);

  const salesChartConfig = useMemo<ChartConfiguration<'line'> | null>(() => {
    const series = data?.sales_over_time;
    if (!series || !series.labels.length) return null;

    return {
      type: 'line',
      data: {
        labels: series.labels,
        datasets: [
          {
            label: 'Sales Units',
            data: series.values,
            borderColor: '#ee2677',
            backgroundColor: '#ee267722',
            fill: true,
            tension: 0.3,
            pointRadius: series.labels.length > 60 ? 0 : 3,
            pointHoverRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => `Sales Units: ${formatNumber(Number(ctx.raw))}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxTicksLimit: 10, maxRotation: 0 },
          },
          y: {
            beginAtZero: true,
            ticks: {
              callback: (v) => formatNumber(Number(v)),
            },
          },
        },
      },
    };
  }, [data]);

  const topProducts = data?.top_products?.products || [];
  const recentSales = data?.recent_sales?.sales || [];

  return (
    <AppLayout
      title="Dashboard"
      subtitle="Sales overview & product performance"
      error={error}
      onDismissError={() => setError(null)}
      loading={loading}
      loadingMessage="Loading dashboard data..."
    >
      {/* Filters */}
      <section className="mb-6 flex flex-wrap items-end gap-4 rounded-xl border border-clover-border bg-beige px-5 py-4 shadow-clover-sm">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="dateRange"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Date Range
          </label>
          <select
            id="dateRange"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            {DATE_RANGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.value === 'custom' ? 'Custom' : opt.label}
              </option>
            ))}
          </select>
        </div>

        {dateRange === 'custom' && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="startDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                From
              </label>
              <input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="endDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                To
              </label>
              <input
                id="endDate"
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
            htmlFor="categoryFilter"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Category
          </label>
          <select
            id="categoryFilter"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="productFilter"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Product
          </label>
          <select
            id="productFilter"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            <option value="">All Products</option>
            {productOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-neon-pink bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Total Sales (Units)
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {data ? formatNumber(data.summary.total_sales) : '—'}
          </span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-vibrant-coral bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Total Orders
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {data ? formatNumber(data.summary.total_orders) : '—'}
          </span>
        </div>
        <div className="col-span-2 flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-petal-rouge bg-beige p-5 shadow-clover-sm md:col-span-1">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Total Stocks
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {data ? formatNumber(data.summary.total_stocks) : '—'}
          </span>
        </div>
      </section>

      {/* Chart */}
      <section className="mb-6">
        <div className="rounded-xl border border-powder-blush bg-beige p-5 shadow-[0_8px_22px_rgba(112,45,68,0.12)]">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Sales Units Over Time
          </h3>
          <div className="relative h-[280px] rounded-lg bg-beige">
            {salesChartConfig ? (
              <ChartCanvas config={salesChartConfig} className="max-h-[320px]" />
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg bg-beige/95 text-sm font-medium text-clover-muted">
                {loading
                  ? 'Loading chart...'
                  : 'No sales units data for selected filters.'}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Data Tables */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Top-Selling Products
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[0.85rem]">
              <thead>
                <tr>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    #
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Product
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Category
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Qty Sold
                  </th>
                </tr>
              </thead>
              <tbody>
                {topProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="p-8 text-center text-clover-muted"
                    >
                      {loading
                        ? 'Loading...'
                        : 'No products found for selected filters.'}
                    </td>
                  </tr>
                ) : (
                  topProducts.map((item, idx) => (
                    <tr
                      key={`${item.product_name}-${idx}`}
                      className="border-b border-clover-border transition-colors hover:bg-[#e9b0a8]"
                    >
                      <td className="px-3 py-2.5">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-medium">
                        {item.product_name}
                      </td>
                      <td className="px-3 py-2.5">{item.category}</td>
                      <td className="px-3 py-2.5">
                        {formatNumber(item.quantity_sold)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Recent Transactions
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[0.85rem]">
              <thead>
                <tr>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Order ID
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Date
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Product
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Category
                  </th>
                  <th className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] text-[#704d59] uppercase">
                    Qty
                  </th>
                </tr>
              </thead>
              <tbody>
                {recentSales.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="p-8 text-center text-clover-muted"
                    >
                      {loading
                        ? 'Loading...'
                        : 'No recent sales for selected filters.'}
                    </td>
                  </tr>
                ) : (
                  recentSales.map((sale, idx) => (
                    <tr
                      key={`${sale.order_id}-${idx}`}
                      className="border-b border-clover-border transition-colors hover:bg-[#e9b0a8]"
                    >
                      <td className="px-3 py-2.5">{sale.order_id}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {formatShortDate(sale.date)}
                      </td>
                      <td className="px-3 py-2.5 font-medium">{sale.product}</td>
                      <td className="px-3 py-2.5">{sale.category}</td>
                      <td className="px-3 py-2.5">
                        {formatNumber(sale.quantity)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </AppLayout>
  );
}
