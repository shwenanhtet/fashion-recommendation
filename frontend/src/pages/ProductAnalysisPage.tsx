import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import { apiFetch } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { ChartCanvas } from '../components/ChartCanvas';
import type {
  DashboardDataResponse,
  InventoryFiltersResponse,
  StockAnalysisItem,
  StockStatus,
} from '../types/api';
import {
  CHART_COLORS,
  DATE_RANGE_OPTIONS,
  formatNumber,
} from '../utils/formatters';

const PA_STATUS_LABELS: Record<StockStatus, string> = {
  NORMAL: 'Sufficient',
  LOW_STOCK: 'Low Stock',
  OUT_OF_STOCK: 'Out of Stock',
};

function createBarConfig(
  labels: string[],
  values: number[],
  datasetLabel: string,
  horizontal = false,
): ChartConfiguration<'bar'> {
  return {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: datasetLabel,
          data: values,
          backgroundColor: labels.map(
            (_, idx) => CHART_COLORS[idx % CHART_COLORS.length],
          ),
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
      },
      scales: {
        x: { beginAtZero: true },
        y: { beginAtZero: true },
      },
    },
  };
}

export function ProductAnalysisPage() {
  const [dateRange, setDateRange] = useState('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [product, setProduct] = useState('');
  const [status, setStatus] = useState<StockStatus | ''>('');

  const [categories, setCategories] = useState<string[]>([]);
  const [products, setProducts] = useState<string[]>([]);
  const [lockedProductStatus, setLockedProductStatus] =
    useState<StockStatus | null>(null);

  const [dashboardData, setDashboardData] =
    useState<DashboardDataResponse | null>(null);
  const [stockList, setStockList] = useState<StockAnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const appendDateParams = useCallback(
    (params: URLSearchParams) => {
      if (dateRange === 'custom') {
        if (startDate) params.set('start_date', startDate);
        if (endDate) params.set('end_date', endDate);
      } else {
        params.set('date_range', dateRange);
      }
    },
    [dateRange, startDate, endDate],
  );

  const refreshInventoryFilters = useCallback(
    async (
      nextCategory: string,
      nextProduct: string,
      includeCategories = false,
    ) => {
      const params = new URLSearchParams();
      appendDateParams(params);
      if (nextCategory) params.set('category', nextCategory);
      if (nextProduct) params.set('product', nextProduct);

      const data = await apiFetch<InventoryFiltersResponse>(
        `/api/inventory/filters?${params.toString()}`,
      );

      if (includeCategories) {
        setCategories(data.categories || []);
      }
      setProducts(data.products || []);

      const validProduct =
        nextProduct && data.products.includes(nextProduct) ? nextProduct : '';
      if (validProduct !== nextProduct) {
        setProduct(validProduct);
      }

      if (validProduct) {
        const autoStatus = data.selected_product_status || 'OUT_OF_STOCK';
        setLockedProductStatus(autoStatus);
        setStatus(autoStatus);
      } else {
        setLockedProductStatus(null);
      }
    },
    [appendDateParams],
  );

  const loadAnalysis = useCallback(
    async (
      activeCategory: string,
      activeProduct: string,
      activeStatus: StockStatus | '',
      statusLocked: boolean,
    ) => {
      setLoading(true);
      setError(null);
      try {
        const salesParams = new URLSearchParams();
        appendDateParams(salesParams);
        if (activeCategory) salesParams.set('category', activeCategory);
        if (activeProduct) salesParams.set('product', activeProduct);
        salesParams.set('limit', '50');
        salesParams.set('top_limit', '50');
        salesParams.set('recent_limit', '1');

        const stockParams = new URLSearchParams();
        if (activeCategory) stockParams.set('category', activeCategory);
        if (!statusLocked && activeStatus) {
          stockParams.set('status', activeStatus);
        }

        const [dashRes, stockRes] = await Promise.all([
          apiFetch<DashboardDataResponse>(
            `/api/dashboard/data?${salesParams.toString()}`,
          ),
          apiFetch<StockAnalysisItem[]>(
            `/api/product-analysis/stock-analysis?${stockParams.toString()}`,
          ),
        ]);

        setDashboardData(dashRes);
        setStockList(Array.isArray(stockRes) ? stockRes : []);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load product analysis.',
        );
      } finally {
        setLoading(false);
      }
    },
    [appendDateParams],
  );

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        await refreshInventoryFilters('', '', true);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load product analysis filters.',
          );
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [refreshInventoryFilters]);

  useEffect(() => {
    if (dateRange === 'custom' && !startDate && !endDate) return;
    void loadAnalysis(category, product, status, Boolean(lockedProductStatus));
  }, [
    dateRange,
    startDate,
    endDate,
    category,
    product,
    status,
    lockedProductStatus,
    loadAnalysis,
  ]);

  const handleDateRangeChange = async (nextRange: string) => {
    setDateRange(nextRange);
    if (nextRange !== 'custom') {
      try {
        const params = new URLSearchParams({ date_range: nextRange });
        if (category) params.set('category', category);
        if (product) params.set('product', product);
        const data = await apiFetch<InventoryFiltersResponse>(
          `/api/inventory/filters?${params.toString()}`,
        );
        setProducts(data.products || []);
      } catch {
        // Keep current options on transient filter refresh failure
      }
    }
  };

  const handleCategoryChange = async (nextCategory: string) => {
    setCategory(nextCategory);
    setProduct('');
    setLockedProductStatus(null);
    await refreshInventoryFilters(nextCategory, '', false);
  };

  const handleProductChange = async (nextProduct: string) => {
    setProduct(nextProduct);
    if (!nextProduct) {
      setLockedProductStatus(null);
      setStatus('');
    }
    await refreshInventoryFilters(category, nextProduct, false);
  };

  const filteredSales = useMemo(() => {
    const raw = dashboardData?.top_products?.products || [];
    return product ? raw.filter((item) => item.product_name === product) : raw;
  }, [dashboardData, product]);

  const filteredInventory = useMemo(
    () =>
      product
        ? stockList.filter((item) => item.productName === product)
        : stockList,
    [stockList, product],
  );

  const ascendingSales = useMemo(
    () => [...filteredSales].sort((a, b) => a.quantity_sold - b.quantity_sold),
    [filteredSales],
  );

  const productChartConfig = useMemo(
    () =>
      createBarConfig(
        filteredSales.slice(0, 10).map((x) => x.product_name),
        filteredSales.slice(0, 10).map((x) => x.quantity_sold),
        'Units',
        true,
      ),
    [filteredSales],
  );

  const categoryChartConfig = useMemo(() => {
    const catRes = dashboardData?.sales_by_category;
    return createBarConfig(
      catRes?.categories || [],
      catRes?.sales_units || [],
      'Units',
      false,
    );
  }, [dashboardData]);

  const stockChartConfig = useMemo(() => {
    const stockByCategory: Record<string, number> = {};
    filteredInventory.forEach((item) => {
      stockByCategory[item.category] =
        (stockByCategory[item.category] || 0) + item.stockQuantity;
    });
    return createBarConfig(
      Object.keys(stockByCategory),
      Object.values(stockByCategory),
      'Stock',
      false,
    );
  }, [filteredInventory]);

  const statusCounts = useMemo(() => {
    const counts: Record<StockStatus, number> = {
      NORMAL: 0,
      LOW_STOCK: 0,
      OUT_OF_STOCK: 0,
    };
    filteredInventory.forEach((item) => {
      counts[item.stockStatus] = (counts[item.stockStatus] || 0) + 1;
    });
    return counts;
  }, [filteredInventory]);

  return (
    <AppLayout
      title="Product Analysis"
      subtitle="Detailed product, category & inventory analysis"
      error={error}
      onDismissError={() => setError(null)}
      loading={loading}
      loadingMessage="Loading product analysis..."
    >
      {/* Filters */}
      <section className="mb-6 flex flex-wrap items-end gap-4 rounded-xl border border-clover-border bg-beige px-5 py-4 shadow-clover-sm">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="paDate"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Date Range
          </label>
          <select
            id="paDate"
            value={dateRange}
            onChange={(e) => void handleDateRangeChange(e.target.value)}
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
                htmlFor="paStartDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                From
              </label>
              <input
                id="paStartDate"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-w-[160px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="paEndDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                To
              </label>
              <input
                id="paEndDate"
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
            htmlFor="paCategory"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Category
          </label>
          <select
            id="paCategory"
            value={category}
            onChange={(e) => void handleCategoryChange(e.target.value)}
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

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="paProduct"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Product
          </label>
          <select
            id="paProduct"
            value={product}
            onChange={(e) => void handleProductChange(e.target.value)}
            className="min-w-[160px] max-w-[230px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            <option value="">All Products</option>
            {products.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="paStatus"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Stock Status
          </label>
          <select
            id="paStatus"
            disabled={Boolean(lockedProductStatus)}
            title={
              lockedProductStatus
                ? 'Stock status is determined automatically for the selected product.'
                : ''
            }
            value={lockedProductStatus ?? status}
            onChange={(e) => setStatus(e.target.value as StockStatus | '')}
            className="min-w-[160px] max-w-[230px] rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none disabled:cursor-not-allowed disabled:text-[#5b3442] disabled:opacity-80"
          >
            {lockedProductStatus ? (
              <option value={lockedProductStatus}>
                {PA_STATUS_LABELS[lockedProductStatus]}
              </option>
            ) : (
              <>
                <option value="">All Statuses</option>
                {(Object.keys(PA_STATUS_LABELS) as StockStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {PA_STATUS_LABELS[key]}
                  </option>
                ))}
              </>
            )}
          </select>
        </div>
      </section>

      {/* Performance Overview */}
      <h3 className="mt-7 mb-3 text-[0.78rem] font-bold tracking-[0.08em] text-clover-muted uppercase">
        Performance Overview
      </h3>
      <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-neon-pink bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Products
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {formatNumber(filteredInventory.length)}
          </span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-vibrant-coral bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Top Seller
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {filteredSales.length
              ? `${formatNumber(filteredSales[0].quantity_sold)} units`
              : '—'}
          </span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-petal-rouge bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Low Seller
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {ascendingSales.length
              ? `${formatNumber(ascendingSales[0].quantity_sold)} units`
              : '—'}
          </span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-clover-border border-l-4 border-l-powder-blush bg-beige p-5 shadow-clover-sm">
          <span className="text-[0.8rem] font-semibold tracking-[0.03em] text-clover-muted uppercase">
            Low Stock
          </span>
          <span className="text-2xl font-bold text-clover-ink">
            {`${filteredInventory.filter((x) => x.stockStatus !== 'NORMAL').length} products`}
          </span>
        </div>
      </section>

      {/* Product Performance */}
      <h3 className="mt-7 mb-3 text-[0.78rem] font-bold tracking-[0.08em] text-clover-muted uppercase">
        Product Performance
      </h3>
      <section className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-powder-blush bg-beige p-5 shadow-[0_8px_22px_rgba(112,45,68,0.12)]">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Sales Units by Product
          </h3>
          <div className="relative h-[300px] rounded-lg bg-beige">
            <ChartCanvas config={productChartConfig} />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-powder-blush bg-beige p-5 shadow-[0_8px_22px_rgba(112,45,68,0.12)]">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Sales Units by Category
          </h3>
          <div className="relative h-[300px] rounded-lg bg-beige">
            <ChartCanvas config={categoryChartConfig} />
          </div>
        </div>
      </section>

      {/* Inventory Analysis */}
      <h3 className="mt-7 mb-3 text-[0.78rem] font-bold tracking-[0.08em] text-clover-muted uppercase">
        Inventory Analysis
      </h3>
      <section className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-powder-blush bg-beige p-5 shadow-[0_8px_22px_rgba(112,45,68,0.12)]">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Stock Level by Category
          </h3>
          <div className="relative h-[300px] rounded-lg bg-beige">
            <ChartCanvas config={stockChartConfig} />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm">
          <h3 className="mb-4 text-base font-bold text-clover-ink">
            Stock Status
          </h3>
          <div className="grid gap-3.5 py-2">
            {(
              [
                ['NORMAL', 'Sufficient', 'bg-clover-success'],
                ['LOW_STOCK', 'Low Stock', 'bg-vibrant-coral'],
                ['OUT_OF_STOCK', 'Out of Stock', 'bg-clover-danger'],
              ] as const
            ).map(([key, label, dotColor]) => (
              <div
                key={key}
                className="flex items-center justify-between rounded-lg bg-powder-blush/45 px-4 py-3.5"
              >
                <span className="flex items-center gap-2.5 font-semibold text-clover-ink">
                  <span
                    className={`h-3 w-3 rounded-full ${dotColor}`}
                    aria-hidden="true"
                  />
                  {label}
                </span>
                <strong className="text-base font-bold text-clover-ink">
                  {statusCounts[key]}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </section>
    </AppLayout>
  );
}
