import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../api/client';
import type { ItemRecommendationsResponse } from '../../types/api';
import {
  formatNumber,
  RECOMMENDATION_LOOKBACK_DAYS,
} from '../../utils/formatters';
import { Pagination } from '../Pagination';
import { RecommendationTable } from './RecommendationTable';

export type SuggestionMode = 'city' | 'season' | 'festival';

const SUGGESTION_CONFIG: Record<
  SuggestionMode,
  {
    title: string;
    label: string;
    description: string;
    options?: Array<[string, string]>;
  }
> = {
  city: {
    title: 'Recommendations by City',
    label: 'City',
    description:
      'Top items to refill using sales recorded in the selected city.',
  },
  season: {
    title: 'Recommendations by Season',
    label: 'Myanmar season',
    description:
      'Top items to refill after matching each garment to Myanmar weather.',
    options: [
      ['hot', 'Hot — March to mid-May'],
      ['monsoon', 'Rainy/Monsoon — mid-May to October'],
      ['cool', 'Cool — November to February'],
    ],
  },
  festival: {
    title: 'Recommendations by Festival',
    label: 'Festival',
    description:
      'Top items to refill using festival-specific fashion suitability.',
    options: [
      ['thingyan_new_year', 'Tagu — Thingyan & Myanmar New Year'],
      ['thadingyut', 'Thadingyut — Festival of Lights'],
      ['tazaungdaing', 'Tazaungmon — Tazaungdaing'],
      ['christmas', 'Christmas'],
    ],
  },
};

interface ContextSuggestionModalProps {
  mode: SuggestionMode | null;
  locations: string[];
  lookbackRange: string;
  startDate: string;
  endDate: string;
  stockCoverDays: number;
  category: string;
  onClose: () => void;
}

export function ContextSuggestionModal({
  mode,
  locations,
  lookbackRange,
  startDate,
  endDate,
  stockCoverDays,
  category,
  onClose,
}: ContextSuggestionModalProps) {
  const [selectedValue, setSelectedValue] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ItemRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const selectRef = useRef<HTMLSelectElement | null>(null);

  const options = useMemo<Array<[string, string]>>(() => {
    if (!mode) return [];
    if (mode !== 'city') return SUGGESTION_CONFIG[mode].options || [];
    const ordered = [...locations].sort((a, b) =>
      a === 'Yangon' ? -1 : b === 'Yangon' ? 1 : a.localeCompare(b),
    );
    return ordered.map((loc) => [loc, loc]);
  }, [mode, locations]);

  useEffect(() => {
    if (!mode) return;
    setPage(1);
    setSelectedValue(options[0]?.[0] || '');
    window.setTimeout(() => selectRef.current?.focus(), 0);
  }, [mode, options]);

  useEffect(() => {
    if (!mode) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleEsc);
    };
  }, [mode, onClose]);

  useEffect(() => {
    if (!mode || !selectedValue) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    async function loadSuggestions() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          stock_cover_days: String(Math.max(stockCoverDays, 30)),
          page: String(page),
          page_size: String(pageSize),
          refill_only: 'true',
          season: 'all',
          festival: 'none',
        });

        if (lookbackRange === 'custom') {
          if (startDate) params.set('start_date', startDate);
          if (endDate) params.set('end_date', endDate);
        } else {
          params.set(
            'lookback_days',
            String(Math.max(RECOMMENDATION_LOOKBACK_DAYS[lookbackRange] || 30, 90)),
          );
        }

        if (category !== 'all') params.set('category', category);
        if (mode === 'city') params.set('location', selectedValue);
        if (mode === 'season') params.set('season', selectedValue);
        if (mode === 'festival') params.set('festival', selectedValue);

        const res = await apiFetch<ItemRecommendationsResponse>(
          `/api/dashboard/item-recommendations?${params.toString()}`,
          { signal: controller.signal },
        );
        setData(res);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError(
            err instanceof Error ? err.message : 'Unable to load suggestions.',
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    }

    void loadSuggestions();
    return () => controller.abort();
  }, [
    mode,
    selectedValue,
    page,
    pageSize,
    lookbackRange,
    startDate,
    endDate,
    stockCoverDays,
    category,
  ]);

  if (!mode) return null;

  const config = SUGGESTION_CONFIG[mode];
  const items = data?.recommendations || [];
  const totalItems = data?.total_items || 0;
  const first = totalItems ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, totalItems);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggestionModalTitle"
      className="fixed inset-0 z-500 grid place-items-center p-4"
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-[#0f1219]/55 backdrop-blur-[6px]"
      />
      <div className="animate-modal-enter relative max-h-[88vh] w-[min(1050px,96vw)] overflow-auto rounded-[20px] border border-clover-border bg-beige p-5 shadow-[0_24px_80px_rgba(0,0,0,0.18)] sm:p-7">
        <header className="flex items-start justify-between gap-4 border-b border-black/8 pb-4.5">
          <div>
            <span className="text-[0.68rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
              Top refill suggestions
            </span>
            <h3
              id="suggestionModalTitle"
              className="my-0.5 text-xl font-bold text-clover-ink"
            >
              {config.title}
            </h3>
            <p className="text-[0.84rem] text-clover-muted">
              {config.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close suggestions"
            className="grid h-9.5 w-9.5 shrink-0 cursor-pointer place-items-center rounded-xl border-0 bg-powder-blush/55 text-xl text-clover-muted transition hover:rotate-90 hover:bg-[#fde4df] hover:text-clover-danger"
          >
            &times;
          </button>
        </header>

        <div className="flex flex-col items-stretch justify-between gap-4 py-4.5 sm:flex-row sm:items-end">
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="suggestionValue"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                {config.label}
              </label>
              <select
                ref={selectRef}
                id="suggestionValue"
                value={selectedValue}
                onChange={(e) => {
                  setSelectedValue(e.target.value);
                  setPage(1);
                }}
                className="min-w-[260px] rounded-[10px] border border-clover-border bg-powder-blush px-3.5 py-2.5 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              >
                {options.map(([val, lbl]) => (
                  <option key={val} value={val}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="suggestionPageSize"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Rows per page
              </label>
              <select
                id="suggestionPageSize"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="min-w-[92px] rounded-[10px] border border-clover-border bg-powder-blush px-3.5 py-2.5 text-[0.9rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>

          {data && (
            <span className="self-start rounded-full border border-powder-blush bg-[#f9e5e7] px-3.5 py-1.5 text-xs font-semibold text-[#9f2052] sm:self-auto">
              {formatNumber(totalItems)} context-ranked item
              {totalItems === 1 ? '' : 's'} need refilling &middot; no result
              cap
            </span>
          )}
        </div>

        {loading ? (
          <div
            role="status"
            className="rounded-xl bg-powder-blush/40 p-10 text-center text-sm font-medium text-clover-muted"
          >
            Loading suggestions...
          </div>
        ) : error ? (
          <div className="rounded-xl bg-[#fde4df] p-8 text-center text-sm font-medium text-[#8f2928]">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl bg-powder-blush/40 p-10 text-center text-sm font-medium text-clover-muted">
            No items need refilling for this selection.
          </div>
        ) : (
          <>
            <RecommendationTable items={items} />
            <Pagination
              currentPage={data?.page || page}
              totalPages={data?.total_pages || 1}
              totalItems={totalItems}
              pageSize={data?.page_size || pageSize}
              onPageChange={setPage}
              rangeText={`Showing ${formatNumber(first)}-${formatNumber(last)} of ${formatNumber(totalItems)} context-ranked items`}
              ariaLabel="Focused suggestion pages"
            />
          </>
        )}
      </div>
    </div>
  );
}
