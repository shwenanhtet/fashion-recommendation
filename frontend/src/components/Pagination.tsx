import { formatNumber } from '../utils/formatters';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  rangeText?: string;
  compact?: boolean;
  ariaLabel?: string;
}

function visiblePageEntries(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const ordered = [...new Set([1, total, current - 1, current, current + 1])]
    .filter((page) => page >= 1 && page <= total)
    .sort((a, b) => a - b);

  const entries: Array<number | 'ellipsis'> = [];
  ordered.forEach((page, index) => {
    if (index > 0 && page - ordered[index - 1] > 1) {
      entries.push('ellipsis');
    }
    entries.push(page);
  });
  return entries;
}

export function Pagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  rangeText,
  compact = false,
  ariaLabel = 'Pagination',
}: PaginationProps) {
  if (!totalItems) return null;

  const first = (currentPage - 1) * pageSize + 1;
  const last = Math.min(currentPage * pageSize, totalItems);
  const entries = visiblePageEntries(currentPage, totalPages);

  const btnSizeClass = compact
    ? 'h-8 min-w-8 rounded-lg px-2.5 text-[0.7rem]'
    : 'h-9 min-w-9 rounded-[10px] px-2.5 text-[0.8rem]';

  return (
    <nav
      aria-label={ariaLabel}
      className="mt-4 flex flex-col items-start justify-between gap-3 border-t border-clover-border pt-4 sm:flex-row sm:items-center"
    >
      <span className="text-[0.82rem] font-semibold text-clover-muted">
        {rangeText ??
          `Showing ${formatNumber(first)}-${formatNumber(last)} of ${formatNumber(totalItems)} items`}
      </span>

      <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className={`${btnSizeClass} cursor-pointer border border-clover-border bg-beige font-semibold text-clover-ink transition hover:border-petal-rouge hover:bg-powder-blush hover:text-[#9f2052] disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Previous
        </button>

        <div className="flex items-center gap-1.5">
          {entries.map((entry, idx) =>
            entry === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="min-w-6 text-center text-clover-muted"
              >
                ...
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                aria-current={entry === currentPage ? 'page' : undefined}
                onClick={() => onPageChange(entry)}
                className={`${btnSizeClass} cursor-pointer border font-semibold transition ${
                  entry === currentPage
                    ? 'bg-brand-gradient border-neon-pink text-clover-ink shadow-[0_2px_8px_rgba(238,38,119,0.28)]'
                    : 'border-clover-border bg-beige text-clover-ink hover:border-petal-rouge hover:bg-powder-blush hover:text-[#9f2052]'
                }`}
              >
                {entry}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className={`${btnSizeClass} cursor-pointer border border-clover-border bg-beige font-semibold text-clover-ink transition hover:border-petal-rouge hover:bg-powder-blush hover:text-[#9f2052] disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
