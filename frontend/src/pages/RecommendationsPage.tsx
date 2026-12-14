import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { Pagination } from '../components/Pagination';
import {
  ContextSuggestionModal,
  type SuggestionMode,
} from '../components/recommendations/ContextSuggestionModal';
import { DecisionSummaryModal } from '../components/recommendations/DecisionSummaryModal';
import { RecommendationGuideModal } from '../components/recommendations/RecommendationGuideModal';
import { RecommendationTable } from '../components/recommendations/RecommendationTable';
import type { ItemRecommendationsResponse } from '../types/api';
import {
  DATE_RANGE_OPTIONS,
  formatDecimal,
  formatNumber,
  formatShortDate,
  RECOMMENDATION_LOOKBACK_DAYS,
} from '../utils/formatters';

const DISCOUNT_PAGE_SIZE = 10;

export function RecommendationsPage() {
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [lookbackRange, setLookbackRange] = useState('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [stockCoverDays, setStockCoverDays] = useState(14);
  const [category, setCategory] = useState('all');

  const [currentPage, setCurrentPage] = useState(1);
  const [discountPage, setDiscountPage] = useState(1);

  const [categories, setCategories] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [data, setData] = useState<ItemRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [discountLoading, setDiscountLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeSuggestionMode, setActiveSuggestionMode] =
    useState<SuggestionMode | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [decisionOpen, setDecisionOpen] = useState(false);

  const mainAbortRef = useRef<AbortController | null>(null);
  const discountAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCurrentPage(1);
      setDiscountPage(1);
      setSearchQuery(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    async function loadCategories() {
      try {
        const res = await apiFetch<{ categories: string[] }>(
          '/api/dashboard/recommendation-categories',
        );
        if (active) setCategories(res.categories || []);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load recommendation categories.',
          );
        }
      }
    }
    void loadCategories();
    return () => {
      active = false;
    };
  }, []);

  const buildRecommendationParams = useCallback(
    (pageValue: number, pageSizeValue: number, discountPageValue: number) => {
      const params = new URLSearchParams({
        stock_cover_days: String(stockCoverDays),
        season: 'all',
        festival: 'none',
        page: String(pageValue),
        page_size: String(pageSizeValue),
        discount_page: String(discountPageValue),
        discount_page_size: String(DISCOUNT_PAGE_SIZE),
      });
      if (lookbackRange === 'custom') {
        if (startDate) params.set('start_date', startDate);
        if (endDate) params.set('end_date', endDate);
      } else {
        params.set(
          'lookback_days',
          String(RECOMMENDATION_LOOKBACK_DAYS[lookbackRange] || 30),
        );
      }
      if (category !== 'all') params.set('category', category);
      if (searchQuery) params.set('search', searchQuery);
      return params;
    },
    [lookbackRange, startDate, endDate, stockCoverDays, category, searchQuery],
  );

  useEffect(() => {
    if (lookbackRange === 'custom' && !startDate && !endDate) return;

    mainAbortRef.current?.abort();
    const controller = new AbortController();
    mainAbortRef.current = controller;

    async function loadMain() {
      setLoading(true);
      setError(null);
      try {
        const params = buildRecommendationParams(currentPage, 15, discountPage);
        const res = await apiFetch<ItemRecommendationsResponse>(
          `/api/dashboard/item-recommendations?${params.toString()}`,
          { signal: controller.signal },
        );
        setData(res);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load recommendations.',
          );
        }
      } finally {
        if (mainAbortRef.current === controller) {
          mainAbortRef.current = null;
          setLoading(false);
        }
      }
    }

    void loadMain();
    return () => controller.abort();
  }, [
    lookbackRange,
    startDate,
    endDate,
    currentPage,
    discountPage,
    buildRecommendationParams,
  ]);

  const handleDiscountPageChange = async (nextPage: number) => {
    discountAbortRef.current?.abort();
    const controller = new AbortController();
    discountAbortRef.current = controller;
    setDiscountLoading(true);
    try {
      const params = buildRecommendationParams(1, 1, nextPage);
      const res = await apiFetch<ItemRecommendationsResponse>(
        `/api/dashboard/item-recommendations?${params.toString()}`,
        { signal: controller.signal },
      );
      setDiscountPage(nextPage);
      setData((prev) =>
        prev
          ? {
              ...prev,
              discount_page: res.discount_page,
              discount_page_size: res.discount_page_size,
              discount_total_pages: res.discount_total_pages,
              discount_candidate_count: res.discount_candidate_count,
              discount_suggestions: res.discount_suggestions,
            }
          : res,
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load discount opportunities.',
        );
      }
    } finally {
      if (discountAbortRef.current === controller) {
        discountAbortRef.current = null;
        setDiscountLoading(false);
      }
    }
  };

  const openSuggestion = async (mode: SuggestionMode) => {
    if (mode === 'city' && locations.length === 0) {
      try {
        const res = await apiFetch<{ locations: string[] }>(
          '/api/dashboard/recommendation-locations',
        );
        setLocations(res.locations || []);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load city options.',
        );
        return;
      }
    }
    setActiveSuggestionMode(mode);
  };

  const items = data?.recommendations || [];
  const counts = data?.action_counts || {};
  const discountTotal = Number(
    data?.discount_candidate_count ?? data?.discount_suggestions?.length ?? 0,
  );

  const trendOpportunities = useMemo(
    () =>
      items
        .filter(
          (item) =>
            Number(item.trend_score) >= 60 &&
            Number(item.recommended_refill_units) > 0,
        )
        .sort((a, b) => Number(b.trend_score) - Number(a.trend_score))
        .slice(0, 4),
    [items],
  );

  const contextLabels = useMemo(() => {
    const historyLabel =
      DATE_RANGE_OPTIONS.find((opt) => opt.value === lookbackRange)?.label ||
      `${lookbackRange} days`;
    const coverageLabel = `Next ${stockCoverDays} days`;
    const categoryLabel =
      category === 'all' ? 'All Categories' : category || 'All Categories';
    return {
      history: historyLabel,
      coverage: coverageLabel,
      category: categoryLabel,
    };
  }, [lookbackRange, stockCoverDays, category]);

  return (
    <AppLayout
      title="Stock Recommendations"
      subtitle="Sales-based refill guidance for every product"
      error={error}
      onDismissError={() => setError(null)}
    >
      {/* Intro Hero */}
      <section className="bg-recommendation-hero relative mb-6 flex flex-col items-start justify-between gap-6 overflow-hidden rounded-2xl p-6 text-clover-ink shadow-[0_18px_38px_rgba(168,43,86,0.22)] lg:flex-row lg:items-center">
        <div className="relative z-1 min-w-0">
          <span className="text-[0.68rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
            Inventory planning
          </span>
          <h3 className="my-1 text-[1.3rem] font-bold text-clover-ink">
            How much stock should you refill?
          </h3>
          <p className="text-[0.88rem] text-clover-ink">
            {data
              ? `Overall sales from ${formatShortDate(data.generated_from)} to ${formatShortDate(data.generated_to)}, covering the next ${data.stock_cover_days} days.`
              : 'Choose a sales history and future coverage period to calculate refill quantities.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          aria-haspopup="dialog"
          className="relative z-1 flex w-full max-w-[360px] cursor-pointer items-center gap-3.5 rounded-2xl border-2 border-white/92 bg-beige px-4 py-3.5 text-left text-[#762044] shadow-[0_12px_28px_rgba(31,24,87,0.24)] transition hover:-translate-y-0.5 hover:scale-[1.01] hover:bg-powder-blush"
        >
          <span
            aria-hidden="true"
            className="bg-brand-gradient grid h-11.5 w-11.5 shrink-0 place-items-center rounded-[13px] text-[1.05rem] font-extrabold text-clover-ink"
          >
            ?
          </span>
          <span className="grid min-w-0 gap-0.5">
            <small className="text-[0.58rem] font-extrabold tracking-[0.1em] text-neon-pink uppercase">
              Help &amp; guide
            </small>
            <strong className="text-[0.96rem] leading-tight text-clover-ink">
              About recommendations
            </strong>
            <small className="text-[0.68rem] text-clover-muted">
              Column meanings, formulas, and actions
            </small>
          </span>
          <span
            aria-hidden="true"
            className="ml-auto flex items-center gap-1 rounded-lg bg-[#f9e5e7] px-2.5 py-1.5 text-[0.65rem] font-bold whitespace-nowrap text-[#a51d55]"
          >
            Open guide <b>&#8594;</b>
          </span>
        </button>
      </section>

      {/* Filters */}
      <section
        aria-label="Recommendation filters"
        className="mb-6 flex flex-wrap items-end gap-4 rounded-xl border border-clover-border bg-beige px-5 py-4 shadow-clover-sm"
      >
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1.5">
          <label
            htmlFor="recommendationSearch"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Search products
          </label>
          <div className="flex w-full">
            <input
              id="recommendationSearch"
              type="search"
              placeholder="Name, SKU, size, color..."
              autoComplete="off"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="min-w-0 flex-1 rounded-l-[10px] border border-r-0 border-clover-border bg-powder-blush px-3.5 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setCurrentPage(1);
                setDiscountPage(1);
                setSearchQuery(searchInput.trim());
              }}
              aria-label="Search recommendations"
              className="bg-brand-gradient bg-brand-gradient-hover cursor-pointer rounded-r-[10px] border border-neon-pink px-4 py-2 font-semibold text-clover-ink transition"
            >
              Search
            </button>
          </div>
        </div>

        <div className="flex flex-[1_1_150px] flex-col gap-1.5">
          <label
            htmlFor="lookbackDays"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Date Range
          </label>
          <select
            id="lookbackDays"
            value={lookbackRange}
            onChange={(e) => {
              setLookbackRange(e.target.value);
              setCurrentPage(1);
              setDiscountPage(1);
            }}
            className="w-full rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            {DATE_RANGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {lookbackRange === 'custom' && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="recommendationStartDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                From
              </label>
              <input
                id="recommendationStartDate"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setCurrentPage(1);
                  setDiscountPage(1);
                }}
                className="rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="recommendationEndDate"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                To
              </label>
              <input
                id="recommendationEndDate"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setCurrentPage(1);
                  setDiscountPage(1);
                }}
                className="rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex flex-[1_1_150px] flex-col gap-1.5">
          <label
            htmlFor="stockCoverDays"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Stock coverage
          </label>
          <select
            id="stockCoverDays"
            value={stockCoverDays}
            onChange={(e) => {
              setStockCoverDays(Number(e.target.value));
              setCurrentPage(1);
              setDiscountPage(1);
            }}
            className="w-full rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            <option value={7}>Next 7 days</option>
            <option value={14}>Next 14 days</option>
            <option value={30}>Next 30 days</option>
            <option value={60}>Next 60 days</option>
          </select>
        </div>

        <div className="flex flex-[1_1_150px] flex-col gap-1.5">
          <label
            htmlFor="categoryFilter"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Category
          </label>
          <select
            id="categoryFilter"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setCurrentPage(1);
              setDiscountPage(1);
            }}
            className="w-full rounded-lg border border-clover-border bg-powder-blush px-3 py-2 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Summary Stats */}
      <section
        aria-label="Recommendation summary"
        className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        {[
          {
            label: 'Refill more',
            value: counts.refill_more || 0,
            border: 'border-l-neon-pink',
          },
          {
            label: 'Refill normal',
            value: counts.refill_normal || 0,
            border: 'border-l-vibrant-coral',
          },
          {
            label: 'Refill little',
            value: counts.refill_little || 0,
            border: 'border-l-powder-blush',
          },
          {
            label: 'Stock sufficient',
            value: counts.stock_sufficient || 0,
            border: 'border-l-petal-rouge',
          },
          {
            label: 'Do not refill',
            value: counts.do_not_refill || 0,
            border: 'border-l-[#a52f3a]',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`flex items-center justify-between rounded-[14px] border border-clover-border border-l-4 ${stat.border} bg-beige px-4.5 py-4 text-[0.82rem] font-medium shadow-clover-sm transition hover:-translate-y-0.5 hover:shadow-clover-md`}
          >
            <span className="leading-tight text-clover-ink">{stat.label}</span>
            <strong className="animate-count-pop text-[1.4rem] font-extrabold text-clover-ink">
              {stat.value}
            </strong>
          </div>
        ))}
      </section>

      {/* Trend Opportunities */}
      {!loading && trendOpportunities.length > 0 && (
        <section
          aria-labelledby="trendOpportunitiesTitle"
          className="mb-6 rounded-[14px] border border-[#e7e4f6] bg-beige p-5 shadow-clover-sm"
        >
          <div className="mb-3.5">
            <span className="text-[0.68rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
              Emerging demand
            </span>
            <h3
              id="trendOpportunitiesTitle"
              className="m-0 text-[0.92rem] font-bold text-clover-ink"
            >
              Trend-driven refill opportunities
            </h3>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {trendOpportunities.map((item) => (
              <div
                key={item.product_id}
                className="grid min-w-[min(100%,330px)] flex-[1_1_330px] grid-cols-[minmax(150px,1fr)_auto_auto] items-center gap-3 rounded-[11px] border border-[#e8e4ff] bg-beige px-3.5 py-3 shadow-xs"
              >
                <div className="min-w-0">
                  <strong className="block truncate text-[0.82rem] text-clover-ink">
                    {item.product_name}
                  </strong>
                  <span className="block text-[0.68rem] text-clover-muted">
                    {item.product_id} &middot; {item.trend_status}
                  </span>
                </div>
                <div className="text-center">
                  <strong className="block text-base text-[#a51d55]">
                    {formatDecimal(item.trend_score, 0)}
                  </strong>
                  <span className="block text-[0.68rem] text-clover-muted">
                    trend score
                  </span>
                </div>
                <div className="rounded-full bg-[#dcf7ee] px-2.5 py-1 text-[0.72rem] font-bold whitespace-nowrap text-[#08765d]">
                  +{formatNumber(item.recommended_refill_units)} units
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Recommendations Card */}
      <section className="mb-6 min-w-0 rounded-2xl border border-clover-border bg-beige p-4 shadow-clover-sm sm:p-6">
        {loading ? (
          <div
            role="status"
            className="rounded-xl bg-powder-blush/35 p-10 text-center text-[0.88rem] font-medium text-clover-muted"
          >
            Loading stock recommendations...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl bg-powder-blush/35 p-10 text-center text-[0.88rem] font-medium text-clover-muted">
            No recommendation data is available for this category.
          </div>
        ) : (
          <>
            <RecommendationTable items={items} />
            <Pagination
              currentPage={data?.page || currentPage}
              totalPages={data?.total_pages || 1}
              totalItems={data?.total_items || 0}
              pageSize={data?.page_size || 15}
              onPageChange={setCurrentPage}
              ariaLabel="Recommendation pages"
            />
          </>
        )}
        <p className="mt-3.5 text-[0.8rem] font-semibold text-clover-muted">
          Main recommendations use overall sales demand. Use a focused
          suggestion below for city, season, or festival context.
        </p>
      </section>

      {/* Focused Context Suggestions */}
      <section
        aria-labelledby="suggestionTitle"
        className="mb-6 rounded-2xl border border-clover-border bg-beige p-5 shadow-clover-sm sm:p-6"
      >
        <div className="mb-5 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="text-[0.68rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
              Focused suggestions
            </span>
            <h3
              id="suggestionTitle"
              className="mt-0.5 text-[1.1rem] font-bold text-clover-ink"
            >
              Explore stock needs by context
            </h3>
          </div>
          <p className="max-w-[430px] text-[0.8rem] text-clover-muted sm:text-right">
            Open one focused view at a time. Results are context-ranked and
            include every product that needs refilling.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {(
            [
              ['city', '\uD83D\uDCCD', 'By City', 'Use local transaction demand'],
              [
                'season',
                '\u2600',
                'By Season',
                'Match fashion to Myanmar weather',
              ],
              [
                'festival',
                '\u2728',
                'By Festival',
                'See festival-specific fashion demand',
              ],
            ] as const
          ).map(([mode, icon, heading, desc]) => (
            <button
              key={mode}
              type="button"
              onClick={() => void openSuggestion(mode)}
              className="group relative grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-3.5 overflow-hidden rounded-[14px] border border-[#efd1ce] p-4.5 text-left text-clover-ink transition duration-300 hover:-translate-y-0.5 hover:border-petal-rouge hover:shadow-[0_12px_28px_rgba(199,57,109,0.16)]"
              style={{
                background: 'linear-gradient(145deg, #eeebd0, #ebb3a9)',
              }}
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#f8dfe3] text-xl text-[#a51d55] transition group-hover:scale-108">
                {icon}
              </span>
              <span>
                <strong className="block text-[0.92rem] font-semibold">
                  {heading}
                </strong>
                <small className="mt-0.5 block text-[0.74rem] leading-snug text-clover-muted">
                  {desc}
                </small>
              </span>
              <span className="text-lg text-neon-pink transition group-hover:translate-x-1">
                &rarr;
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Bottom Decision Center Launcher */}
      <section
        aria-labelledby="decisionLaunchTitle"
        className="mb-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-2xl border border-[#d9d4ff] bg-beige p-4.5 shadow-[0_8px_28px_rgba(76,65,154,0.1)] md:grid-cols-[auto_minmax(220px,1fr)_auto_auto]"
      >
        <div
          aria-hidden="true"
          className="bg-brand-gradient grid h-11.5 w-11.5 place-items-center rounded-[14px] text-xl text-clover-ink shadow-[0_7px_18px_rgba(238,38,119,0.28)]"
        >
          &#9733;
        </div>
        <div className="min-w-0">
          <span className="text-[0.68rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
            Inventory decision center
          </span>
          <h3
            id="decisionLaunchTitle"
            className="mt-0.5 text-base font-bold text-clover-ink"
          >
            Your next actions are ready
          </h3>
          <p className="mt-0.5 text-[0.76rem] text-clover-muted">
            {loading || !data
              ? 'Refreshing decisions for the selected filters...'
              : `${contextLabels.history} · ${contextLabels.coverage} · ${contextLabels.category}`}
          </p>
        </div>

        <div className="col-span-2 min-w-[112px] rounded-[11px] border border-clover-border bg-powder-blush px-3 py-2 text-center md:col-span-1">
          <span className="block text-[0.6rem] font-semibold text-clover-muted">
            Discount opportunities
          </span>
          <strong className="mt-0.5 block text-[1.12rem] font-extrabold text-clover-ink">
            {loading || !data ? '—' : formatNumber(discountTotal)}
          </strong>
        </div>

        <button
          type="button"
          disabled={loading || !data}
          onClick={() => setDecisionOpen(true)}
          className="bg-brand-gradient bg-brand-gradient-hover col-span-2 inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border-0 px-5 text-[0.9rem] font-semibold whitespace-nowrap text-clover-ink transition disabled:cursor-wait disabled:opacity-58 md:col-span-1"
        >
          Open decision center <span aria-hidden="true">&rarr;</span>
        </button>
      </section>

      {/* Modals */}
      <ContextSuggestionModal
        mode={activeSuggestionMode}
        locations={locations}
        lookbackRange={lookbackRange}
        startDate={startDate}
        endDate={endDate}
        stockCoverDays={stockCoverDays}
        category={category}
        onClose={() => setActiveSuggestionMode(null)}
      />

      <RecommendationGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />

      <DecisionSummaryModal
        open={decisionOpen}
        data={data}
        contextLabels={contextLabels}
        discountPage={discountPage}
        discountPageSize={DISCOUNT_PAGE_SIZE}
        loadingPage={discountLoading}
        onDiscountPageChange={(p) => void handleDiscountPageChange(p)}
        onClose={() => setDecisionOpen(false)}
      />
    </AppLayout>
  );
}
