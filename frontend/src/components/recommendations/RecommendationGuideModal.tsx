import { useEffect, useRef } from 'react';

interface RecommendationGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_COLUMNS = [
  {
    num: 1,
    title: 'Product / SKU',
    description:
      'The product name and unique stock code, followed by details such as size, color, and category.',
  },
  {
    num: 2,
    title: 'Profile',
    description:
      'The fashion group used to describe the item. The overall recommendation view may show general.',
  },
  {
    num: 3,
    title: 'Demand',
    description:
      'Low, medium, or high based on average units sold per day in the selected history.',
    formula: 'Sold ÷ history days',
  },
  {
    num: 4,
    title: 'Forecast',
    description:
      'Estimated units customers may need during the selected stock-coverage period.',
    formula: 'Adjusted daily demand × coverage days',
  },
  {
    num: 5,
    title: 'Sold',
    description:
      'Actual units sold during the selected sales-history period.',
  },
  {
    num: 6,
    title: 'Current Stock',
    description: 'Units currently available in inventory.',
  },
  {
    num: 7,
    title: 'Stock Coverage',
    description:
      'Estimated days the current stock will last at the forecast daily demand rate.',
    formula: 'Current stock ÷ daily demand',
  },
  {
    num: 8,
    title: 'Trend',
    description:
      'External popularity score from 0–100. A higher score indicates stronger product interest.',
  },
  {
    num: 9,
    title: 'Target Stock',
    description:
      'Forecast demand plus a 15% safety-stock buffer, rounded up to a whole unit.',
    formula: 'Forecast + 15% safety stock',
  },
  {
    num: 10,
    title: 'Refill Now',
    description: 'Units needed to reach target stock, never below zero.',
    formula: 'Target stock − current stock',
  },
  {
    num: 11,
    title: 'Priority Score',
    description:
      'Urgency from 0–100 combining stockout risk, forecast, trend, growth, sales speed, and profit.',
  },
  {
    num: 12,
    title: 'Action',
    description:
      'The recommended next step: refill more, refill normally, refill a little, pause refill, or keep stock as-is.',
  },
];

export function RecommendationGuideModal({
  open,
  onClose,
}: RecommendationGuideModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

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

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recommendationGuideTitle"
      className="fixed inset-0 z-500 grid place-items-center p-0 sm:p-4"
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-[#0f1219]/55 backdrop-blur-[6px]"
      />
      <div className="animate-modal-enter relative flex h-dvh w-screen max-h-dvh flex-col overflow-hidden bg-beige shadow-[0_24px_80px_rgba(0,0,0,0.18)] sm:h-auto sm:max-h-[92vh] sm:w-[min(1280px,96vw)] sm:rounded-[20px] sm:border sm:border-clover-border">
        <header className="flex items-center justify-between gap-4 border-b border-black/8 bg-beige px-4 py-4 sm:px-6.5 sm:py-5.5">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="bg-brand-gradient grid h-13 w-13 shrink-0 place-items-center rounded-[15px] text-xl font-extrabold text-clover-ink shadow-[0_7px_16px_rgba(238,38,119,0.22)]"
            >
              ?
            </span>
            <div>
              <span className="text-[0.74rem] font-bold tracking-[0.1em] text-[#a51d55] uppercase">
                Recommendation guide
              </span>
              <h3
                id="recommendationGuideTitle"
                className="my-0.5 text-2xl font-bold text-clover-ink"
              >
                What do these columns mean?
              </h3>
              <p className="text-[0.92rem] text-clover-muted">
                Understand how each value supports your stock decision.
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close recommendation guide"
            className="grid h-11.5 w-11.5 shrink-0 cursor-pointer place-items-center rounded-xl border-0 bg-powder-blush/55 text-2xl text-clover-muted transition hover:rotate-90 hover:bg-[#fde4df] hover:text-clover-danger"
          >
            &times;
          </button>
        </header>

        <div className="clover-scrollbar overflow-y-auto px-4 py-5 sm:px-6.5">
          {/* Reading path */}
          <div
            aria-label="How to read a recommendation row"
            className="mb-4.5 grid grid-cols-1 items-center gap-3 rounded-[14px] border border-powder-blush bg-powder-blush/45 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1.35fr_auto_1.35fr_auto_0.85fr]"
          >
            <div className="flex items-center gap-2.5">
              <span className="bg-brand-gradient grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-xs font-extrabold text-clover-ink">
                1
              </span>
              <div>
                <strong className="block text-[0.9rem]">Identify</strong>
                <small className="text-xs text-clover-muted">
                  Product and profile
                </small>
              </div>
            </div>
            <i
              aria-hidden="true"
              className="hidden text-center text-base text-[#a51d55] not-italic lg:block"
            >
              &#8594;
            </i>
            <div className="flex items-center gap-2.5">
              <span className="bg-brand-gradient grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-xs font-extrabold text-clover-ink">
                2
              </span>
              <div>
                <strong className="block text-[0.9rem]">
                  Understand demand
                </strong>
                <small className="text-xs text-clover-muted">
                  Demand, forecast, sold and trend
                </small>
              </div>
            </div>
            <i
              aria-hidden="true"
              className="hidden text-center text-base text-[#a51d55] not-italic lg:block"
            >
              &#8594;
            </i>
            <div className="flex items-center gap-2.5">
              <span className="bg-brand-gradient grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-xs font-extrabold text-clover-ink">
                3
              </span>
              <div>
                <strong className="block text-[0.9rem]">Compare stock</strong>
                <small className="text-xs text-clover-muted">
                  Current, coverage, target and refill
                </small>
              </div>
            </div>
            <i
              aria-hidden="true"
              className="hidden text-center text-base text-[#a51d55] not-italic lg:block"
            >
              &#8594;
            </i>
            <div className="flex items-center gap-2.5">
              <span className="bg-brand-gradient grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-xs font-extrabold text-clover-ink">
                4
              </span>
              <div>
                <strong className="block text-[0.9rem]">Decide</strong>
                <small className="text-xs text-clover-muted">
                  Priority score and action
                </small>
              </div>
            </div>
          </div>

          <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
            {GUIDE_COLUMNS.map((col) => (
              <li
                key={col.num}
                className="flex items-start gap-3 rounded-[13px] border border-clover-border bg-powder-blush/25 p-4"
              >
                <span className="grid h-7.5 w-7.5 shrink-0 place-items-center rounded-[9px] bg-[#f9e5e7] text-xs font-extrabold text-[#9f2052]">
                  {col.num}
                </span>
                <div>
                  <strong className="mb-1 block text-base text-clover-ink">
                    {col.title}
                  </strong>
                  <p className="m-0 text-[0.9rem] leading-relaxed text-clover-muted">
                    {col.description}
                  </p>
                  {col.formula && (
                    <code className="mt-2 inline-block rounded-md bg-[#f9e5e7] px-2 py-1 font-sans text-[0.8rem] font-semibold text-[#9f2052]">
                      {col.formula}
                    </code>
                  )}
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <p className="m-0 rounded-r-lg border-l-4 border-l-neon-pink bg-powder-blush/35 px-4 py-3.5 text-[0.84rem] leading-relaxed text-clover-muted">
              <strong className="text-clover-ink">How to prioritize:</strong>{' '}
              Start with the highest Priority Score, confirm the Refill Now
              quantity, then check Trend before ordering.
            </p>
            <p className="m-0 rounded-r-lg border-l-4 border-l-neon-pink bg-powder-blush/35 px-4 py-3.5 text-[0.84rem] leading-relaxed text-clover-muted">
              <strong className="text-clover-ink">Focused suggestions:</strong>{' '}
              City, Season, and Festival views include every refill-needed
              product through pagination, using at least 90 days of history and
              a 30-day stock target.
            </p>
          </div>
        </div>

        <footer className="flex flex-col items-stretch justify-between gap-4 border-t border-clover-border bg-beige px-4 py-4 sm:flex-row sm:items-center sm:px-6.5">
          <p className="m-0 text-[0.8rem] text-clover-muted">
            Detailed formulas and an example are also available in{' '}
            <strong className="text-clover-ink">
              RECOMMENDATION_COLUMNS.md
            </strong>
            .
          </p>
          <button
            type="button"
            onClick={onClose}
            className="bg-brand-gradient bg-brand-gradient-hover min-h-[44px] cursor-pointer rounded-lg border-0 px-5.5 text-[0.82rem] font-semibold whitespace-nowrap text-clover-ink transition"
          >
            Got it
          </button>
        </footer>
      </div>
    </div>
  );
}
