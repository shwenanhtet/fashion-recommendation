import type { ItemRecommendation } from '../../types/api';
import { classToken, formatDecimal, formatNumber } from '../../utils/formatters';

const ACTION_LABELS: Record<string, string> = {
  refill_more: 'Refill more',
  refill_normal: 'Refill normal',
  refill_little: 'Refill little',
  stock_sufficient: 'Stock sufficient',
  do_not_refill: 'Do not refill',
};

function demandBadgeClass(token: string): string {
  switch (token) {
    case 'high':
      return 'bg-[#f9dce7] text-[#92204d]';
    case 'medium':
      return 'bg-[#fde2dc] text-[#9e3429]';
    case 'low':
      return 'bg-[#f4edd3] text-[#765f16]';
    default:
      return 'bg-[#fbdedb] text-[#9a302e]';
  }
}

function actionBadgeClass(token: string): string {
  switch (token) {
    case 'refill-more':
      return 'bg-[#f9dce7] text-[#92204d]';
    case 'refill-normal':
      return 'bg-[#fde2dc] text-[#9e3429]';
    case 'refill-little':
      return 'bg-[#f4edd3] text-[#765f16]';
    case 'stock-sufficient':
      return 'bg-[#f5dfe7] text-[#7d3652]';
    default:
      return 'bg-[#fbdedb] text-[#9a302e]';
  }
}

function coverageBadgeClass(token: string): string {
  switch (token) {
    case 'healthy':
      return 'bg-[#f9dce7] text-[#92204d]';
    case 'low':
      return 'bg-[#f4edd3] text-[#765f16]';
    case 'excess':
      return 'bg-[#f5dfe7] text-[#7d3652]';
    default:
      return 'bg-[#fbdedb] text-[#9a302e]';
  }
}

export function trendBadgeClass(token: string): string {
  switch (token) {
    case 'strongly-trending':
      return 'bg-[#f9dce7] text-[#92204d]';
    case 'trending':
      return 'bg-[#fde2dc] text-[#9e3429]';
    case 'stable':
      return 'bg-[#f0eadc] text-[#65545a]';
    default:
      return 'bg-[#fbdedb] text-[#9a302e]';
  }
}

interface RecommendationTableProps {
  items: ItemRecommendation[];
}

export function RecommendationTable({ items }: RecommendationTableProps) {
  return (
    <div className="clover-scrollbar w-full overflow-x-auto overscroll-x-contain rounded-xl border border-clover-border">
      <table className="w-full min-w-[1420px] border-collapse text-[0.85rem]">
        <thead>
          <tr>
            {[
              'Product / SKU',
              'Profile',
              'Demand',
              'Forecast',
              'Sold',
              'Current Stock',
              'Stock Coverage',
              'Trend',
              'Target Stock',
              'Refill Now',
              'Priority Score',
              'Action',
            ].map((header, idx) => (
              <th
                key={header}
                className={`sticky top-0 bg-powder-blush px-3 py-3 text-xs font-semibold tracking-[0.03em] whitespace-nowrap text-[#704d59] uppercase ${
                  idx === 0
                    ? 'left-0 z-3 min-w-[190px] text-left shadow-[1px_0_0_var(--color-clover-border)]'
                    : idx === 1
                      ? 'z-2 text-left'
                      : idx === 11
                        ? 'z-2 text-center'
                        : 'z-2 text-right'
                }`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => {
            const demandClass = classToken(item.demand_level);
            const actionClass = classToken(item.action);
            const coverageClass = classToken(item.stock_coverage_status);
            const trendClass = classToken(item.trend_status);

            return (
              <tr
                key={`${item.product_id}-${idx}`}
                title={item.reason}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="animate-row-enter group border-b border-clover-border bg-beige transition-colors hover:bg-powder-blush"
              >
                <td className="sticky left-0 z-1 min-w-[190px] bg-beige px-3 py-3 align-middle shadow-[1px_0_0_var(--color-clover-border)] transition-colors group-hover:bg-powder-blush">
                  <strong className="block font-semibold text-clover-ink">
                    {item.product_name}
                  </strong>
                  <span className="mt-0.5 block text-xs font-semibold text-clover-muted">
                    {item.product_id} &middot; {item.size || '—'} &middot;{' '}
                    {item.color || '—'} &middot;{' '}
                    {item.category || 'Uncategorized'}
                  </span>
                </td>
                <td className="px-3 py-3 align-middle">
                  {item.fashion_profile}
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap capitalize ${demandBadgeClass(demandClass)}`}
                  >
                    {String(item.demand_level || '').replaceAll('_', ' ')}
                  </span>
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <strong className="block text-[0.86rem] text-clover-ink">
                    {formatNumber(item.expected_units_for_stock_period)}
                  </strong>
                  <span className="mt-0.5 block text-[0.66rem] font-semibold whitespace-nowrap text-clover-muted">
                    units
                  </span>
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  {formatNumber(item.units_sold)}
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  {formatNumber(item.current_stock)}
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap capitalize ${coverageBadgeClass(coverageClass)}`}
                  >
                    {item.stock_coverage_status}
                  </span>
                  <span className="mt-0.5 block text-[0.66rem] font-semibold whitespace-nowrap text-clover-muted">
                    {formatDecimal(item.stock_coverage_days)} days
                  </span>
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap capitalize ${trendBadgeClass(trendClass)}`}
                  >
                    {item.trend_status}
                  </span>
                  <span className="mt-0.5 block text-[0.66rem] font-semibold whitespace-nowrap text-clover-muted">
                    {formatDecimal(item.trend_score, 0)} / 100
                  </span>
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  {formatNumber(item.target_stock)}
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <span className="inline-block rounded-md border border-powder-blush bg-[#f9e5e7] px-2 py-0.5 text-[1.02rem] font-extrabold text-[#9f2052]">
                    {formatNumber(item.recommended_refill_units)}
                  </span>
                  <span className="mt-0.5 block text-[0.66rem] font-semibold whitespace-nowrap text-clover-muted">
                    units
                  </span>
                </td>
                <td className="px-3 py-3 text-right align-middle">
                  <span className="inline-grid h-[30px] w-[38px] place-items-center rounded-lg border border-powder-blush bg-[#f9e5e7] text-[0.78rem] font-extrabold text-[#9f2052]">
                    {formatDecimal(item.priority_score, 0)}
                  </span>
                </td>
                <td className="px-3 py-3 text-center align-middle">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap capitalize ${actionBadgeClass(actionClass)}`}
                  >
                    {ACTION_LABELS[item.action] || item.action}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
