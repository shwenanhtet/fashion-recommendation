import { useEffect, useRef } from 'react';
import type { ItemRecommendationsResponse } from '../../types/api';
import {
  classToken,
  formatDecimal,
  formatNumber,
} from '../../utils/formatters';
import { Pagination } from '../Pagination';
import { trendBadgeClass } from './RecommendationTable';

interface DecisionSummaryModalProps {
  open: boolean;
  data: ItemRecommendationsResponse | null;
  contextLabels: {
    history: string;
    coverage: string;
    category: string;
  };
  discountPage: number;
  discountPageSize: number;
  loadingPage: boolean;
  onDiscountPageChange: (page: number) => void;
  onClose: () => void;
}

export function DecisionSummaryModal({
  open,
  data,
  contextLabels,
  discountPage,
  discountPageSize,
  loadingPage,
  onDiscountPageChange,
  onClose,
}: DecisionSummaryModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const tableWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => closeBtnRef.current?.focus(), 0);
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      tableWrapperRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [open, discountPage]);

  if (!open || !data) return null;

  const counts = data.action_counts || {};
  const discounts = data.discount_suggestions || [];
  const discountTotal = Number(
    data.discount_candidate_count ?? discounts.length,
  );
  const activeDiscountPage = Number(data.discount_page || discountPage || 1);
  const discountPages = Number(data.discount_total_pages || 1);
  const effectivePageSize = Number(data.discount_page_size || discountPageSize);
  const displayedFrom = discountTotal
    ? (activeDiscountPage - 1) * effectivePageSize + 1
    : 0;
  const displayedTo = Math.min(
    displayedFrom + discounts.length - 1,
    discountTotal,
  );

  const refillCount =
    (counts.refill_more || 0) +
    (counts.refill_normal || 0) +
    (counts.refill_little || 0);
  const holdCount = counts.do_not_refill || 0;
  const sufficientCount = counts.stock_sufficient || 0;

  const refillMessage = refillCount
    ? `${formatNumber(refillCount)} product${refillCount === 1 ? '' : 's'} require replenishment.`
    : 'no products currently require replenishment.';
  const stockMessage = sufficientCount
    ? `${formatNumber(sufficientCount)} already have sufficient stock, while ${formatNumber(holdCount)} should have refill orders paused.`
    : `${formatNumber(holdCount)} product${holdCount === 1 ? ' should' : 's should'} have refill orders paused.`;
  const actionMessage = discountTotal
    ? `After handling refill priorities, review ${formatNumber(discountTotal)} slow-moving product${discountTotal === 1 ? '' : 's'} for a controlled discount test.`
    : 'No controlled discount action is currently recommended.';

  const narrative = `Across ${formatNumber(data.total_items)} reviewed products, ${refillMessage} ${stockMessage} ${actionMessage}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="decisionSummaryTitle"
      className="fixed inset-0 z-500 grid place-items-center p-0 sm:p-4"
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-[#0f1219]/55 backdrop-blur-[6px]"
      />
      <div className="animate-modal-enter relative flex h-dvh w-screen max-h-dvh flex-col overflow-hidden bg-beige shadow-[0_30px_100px_rgba(23,26,40,0.3)] sm:h-[min(780px,92vh)] sm:max-h-[92vh] sm:w-[min(1120px,95vw)] sm:rounded-[22px]">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-clover-border bg-beige px-4 py-3.5 sm:px-5.5 sm:py-4.5">
          <div className="flex items-center gap-3.5">
            <div
              aria-hidden="true"
              className="bg-brand-gradient hidden h-10 w-10 shrink-0 place-items-center rounded-xl text-clover-ink shadow-[0_5px_14px_rgba(238,38,119,0.22)] sm:grid"
            >
              &#9733;
            </div>
            <div>
              <span className="text-[0.68rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
                Inventory decision center
              </span>
              <h3
                id="decisionSummaryTitle"
                className="mt-0.5 text-[0.94rem] font-bold text-clover-ink sm:text-[1.08rem]"
              >
                Summary &amp; discount opportunities
              </h3>
              <p className="mt-0.5 hidden text-[0.72rem] text-clover-muted sm:block">
                Discount suggestions use {contextLabels.history.toLowerCase()},{' '}
                {contextLabels.coverage.toLowerCase()}, and{' '}
                {contextLabels.category}.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full bg-[#ecf9f4] px-2.5 py-1 text-[0.65rem] font-bold whitespace-nowrap text-[#08765d] sm:inline-flex">
              <span
                aria-hidden="true"
                className="h-[7px] w-[7px] rounded-full bg-[#10b981] shadow-[0_0_0_3px_rgba(16,185,129,0.14)]"
              />
              Current filters
            </span>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close summary and discount suggestions"
              className="grid h-9.5 w-9.5 shrink-0 cursor-pointer place-items-center rounded-xl border-0 bg-powder-blush/55 text-xl text-clover-muted transition hover:rotate-90 hover:bg-[#fde4df] hover:text-clover-danger"
            >
              &times;
            </button>
          </div>
        </header>

        <div className="clover-scrollbar grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-3 sm:p-4 lg:grid-cols-[310px_minmax(0,1fr)] lg:overflow-hidden">
          {/* Left overview sidebar */}
          <aside
            aria-labelledby="inventoryTakeawayTitle"
            className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto"
          >
            <div
              className="rounded-[14px] p-4.5 text-white shadow-[0_10px_24px_rgba(105,36,63,0.22)]"
              style={{
                background:
                  'radial-gradient(circle at 90% 0%, rgba(255, 255, 255, 0.16), transparent 35%), linear-gradient(145deg, #69243f, #b72c65)',
              }}
            >
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2 py-1 text-[0.6rem] font-bold tracking-[0.05em] text-white/90 uppercase">
                <span aria-hidden="true">&#10003;</span> Recommended focus
              </div>
              <h4
                id="inventoryTakeawayTitle"
                className="mt-3 text-base font-bold text-white"
              >
                Inventory takeaway
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-white/85">
                {narrative}
              </p>
            </div>

            <div
              aria-label="Inventory summary metrics"
              className="grid grid-cols-2 gap-2.5"
            >
              {[
                {
                  label: 'Products reviewed',
                  val: data.total_items,
                  accent: 'bg-petal-rouge',
                },
                {
                  label: 'Need refilling',
                  val: refillCount,
                  accent: 'bg-neon-pink',
                },
                {
                  label: 'Pause refills',
                  val: holdCount,
                  accent: 'bg-vibrant-coral',
                },
                {
                  label: 'Discount candidates',
                  val: discountTotal,
                  accent: 'bg-[#a51d55]',
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="relative min-h-[82px] overflow-hidden rounded-xl border border-clover-border bg-beige p-3 shadow-clover-sm"
                >
                  <span
                    className={`absolute inset-y-0 right-0 w-[3px] ${m.accent}`}
                    aria-hidden="true"
                  />
                  <span className="block text-[0.62rem] font-semibold text-clover-muted">
                    {m.label}
                  </span>
                  <strong className="mt-1 block text-xl font-extrabold text-clover-ink">
                    {formatNumber(m.val)}
                  </strong>
                </div>
              ))}
            </div>

            <div className="mt-auto flex gap-2.5 rounded-xl border border-powder-blush bg-powder-blush/35 p-3">
              <span
                aria-hidden="true"
                className="bg-brand-gradient grid h-6 w-6 shrink-0 place-items-center rounded-full font-serif text-xs font-bold text-clover-ink"
              >
                i
              </span>
              <div>
                <strong className="block text-[0.7rem] text-clover-ink">
                  How candidates are selected
                </strong>
                <ul className="mt-2 grid list-none gap-1.5 p-0">
                  {[
                    [
                      'Low demand',
                      'Average sales are one unit per day or less.',
                    ],
                    ['Weak trend', 'The product trend score is below 40.'],
                    [
                      'Stock available',
                      'There are units currently held in inventory.',
                    ],
                    [
                      'No refill needed',
                      'Existing stock already covers forecast demand.',
                    ],
                  ].map(([title, desc]) => (
                    <li key={title} className="relative pl-3.5">
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 left-0 h-1.5 w-1.5 rounded-full bg-neon-pink"
                      />
                      <span className="block text-[0.66rem] font-bold text-clover-ink">
                        {title}
                      </span>
                      <small className="mt-0.5 block text-[0.59rem] leading-snug text-clover-muted">
                        {desc}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>

          {/* Right discount panel */}
          <section
            aria-labelledby="discountItemsTitle"
            className="flex min-h-[400px] flex-col overflow-hidden rounded-[14px] border border-clover-border bg-beige p-4 lg:min-h-0"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="mb-0.5 block text-[0.64rem] font-bold tracking-[0.07em] text-[#9a6700] uppercase">
                  Action opportunity
                </span>
                <h4
                  id="discountItemsTitle"
                  className="m-0 text-[0.95rem] font-bold text-clover-ink"
                >
                  Products to consider discounting
                </h4>
              </div>
              <span className="rounded-full bg-[#fff0cf] px-2.5 py-1 text-[0.7rem] font-bold whitespace-nowrap text-[#8a5b00]">
                {formatNumber(discountTotal)} item
                {discountTotal === 1 ? '' : 's'}
              </span>
            </div>

            <p className="mt-1.5 mb-3 text-[0.75rem] text-clover-muted">
              Ranked by weakest trend and lowest demand. Offer depth also
              considers sales inactivity, surplus severity, and the amount of
              history available. Confirm product margins before publishing an
              offer.
            </p>

            {discounts.length === 0 ? (
              <div className="grid min-h-[240px] flex-1 place-items-center rounded-xl border border-dashed border-[#cfe9df] bg-[#f6fcf9] p-4 text-center">
                <div>
                  <span
                    aria-hidden="true"
                    className="mx-auto mb-2 grid h-10.5 w-10.5 place-items-center rounded-full bg-[#dff8f0] text-lg text-[#08765d]"
                  >
                    &#10003;
                  </span>
                  <strong className="block text-[0.8rem] text-[#08765d]">
                    No discount action needed
                  </strong>
                  <p className="mx-auto mt-1 max-w-[310px] text-[0.68rem] text-clover-muted">
                    No products currently meet both the low-demand and
                    weak-trend criteria.
                  </p>
                </div>
              </div>
            ) : (
              <div
                ref={tableWrapperRef}
                className={`clover-scrollbar min-h-0 flex-1 overflow-auto rounded-[11px] border border-clover-border bg-beige transition-opacity ${
                  loadingPage ? 'opacity-60' : 'opacity-100'
                }`}
              >
                <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <th className="sticky top-0 z-2 w-[46px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-left text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        #
                      </th>
                      <th className="sticky top-0 z-2 w-[190px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-left text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        Product
                      </th>
                      <th className="sticky top-0 z-2 w-[82px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-left text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        Sales
                      </th>
                      <th className="sticky top-0 z-2 w-[105px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-left text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        Trend
                      </th>
                      <th className="sticky top-0 z-2 w-[92px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-left text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        Stock
                      </th>
                      <th className="sticky top-0 z-2 w-[260px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-left text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        Why discount?
                      </th>
                      <th className="sticky top-0 z-2 w-[105px] border-b border-clover-border bg-powder-blush px-2.5 py-2.5 text-center text-[0.61rem] font-bold tracking-[0.045em] text-[#704d59] uppercase">
                        Suggested offer
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {discounts.map((item, idx) => {
                      const rank = displayedFrom + idx;
                      return (
                        <tr
                          key={`${item.product_id}-${rank}`}
                          className="group transition-colors hover:bg-powder-blush"
                        >
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <span
                              aria-label={`Priority ${rank}`}
                              className="grid h-7.5 w-7.5 place-items-center rounded-[9px] bg-[#f9e5e7] text-[0.7rem] font-extrabold text-[#9f2052]"
                            >
                              {rank}
                            </span>
                          </td>
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <strong className="block truncate text-[0.72rem] text-clover-ink">
                              {item.product_name}
                            </strong>
                            <span className="mt-0.5 block text-[0.59rem] text-clover-muted">
                              {item.product_id} &middot; {item.category}{' '}
                              &middot; {item.size || '—'} &middot;{' '}
                              {item.color || '—'}
                            </span>
                          </td>
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <strong className="block text-[0.78rem] text-clover-ink">
                              {formatNumber(item.units_sold)}
                            </strong>
                            <span className="mt-0.5 block text-[0.59rem] text-clover-muted">
                              {formatDecimal(item.average_daily_sales, 2)} / day
                            </span>
                          </td>
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <span
                              className={`inline-flex w-max rounded-full px-2 py-1 text-[0.62rem] font-extrabold ${trendBadgeClass(classToken(item.trend_status))}`}
                            >
                              {formatDecimal(item.trend_score, 0)} / 100
                            </span>
                            <span className="mt-0.5 block text-[0.59rem] text-clover-muted">
                              {item.trend_status}
                            </span>
                          </td>
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <strong className="block text-[0.78rem] text-clover-ink">
                              {formatNumber(item.current_stock)}
                            </strong>
                            <span className="mt-0.5 block text-[0.59rem] text-clover-muted">
                              units available
                            </span>
                          </td>
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <p className="text-[0.64rem] leading-snug text-clover-muted">
                              {item.reason}
                            </p>
                          </td>
                          <td className="border-b border-clover-border bg-beige px-2.5 py-2.5 text-center align-middle text-[0.7rem] group-hover:bg-powder-blush">
                            <span className="inline-flex min-w-[82px] flex-col items-center justify-center rounded-[9px] border border-[#f0d49a] bg-beige px-2 py-1.5 text-[#8a5b00]">
                              <small className="block text-[0.52rem] uppercase">
                                Test at
                              </small>
                              <strong className="block text-[0.75rem]">
                                {formatNumber(item.suggested_discount_percent)}%
                                off
                              </strong>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <Pagination
              currentPage={activeDiscountPage}
              totalPages={discountPages}
              totalItems={discountTotal}
              pageSize={effectivePageSize}
              onPageChange={onDiscountPageChange}
              rangeText={
                discountTotal
                  ? `Showing ${formatNumber(displayedFrom)}-${formatNumber(displayedTo)} of ${formatNumber(discountTotal)} items`
                  : ''
              }
              compact
              ariaLabel="Discount opportunity pages"
            />
          </section>
        </div>

        <footer className="flex shrink-0 flex-col items-stretch justify-between gap-3 border-t border-clover-border bg-beige px-4 py-3 sm:flex-row sm:items-center sm:px-5.5">
          <p className="hidden text-[0.66rem] text-clover-muted sm:block">
            <strong className="text-clover-ink">Tip:</strong> Start with the
            lowest trend score and review results after one sales cycle.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="bg-brand-gradient bg-brand-gradient-hover min-h-[38px] cursor-pointer rounded-lg border-0 px-5 text-sm font-semibold whitespace-nowrap text-clover-ink transition"
          >
            Done reviewing
          </button>
        </footer>
      </div>
    </div>
  );
}
