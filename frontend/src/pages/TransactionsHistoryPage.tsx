import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import type { TransactionHistoryItem } from '../types/api';
import { formatPrice, formatUtcTimestamp } from '../utils/formatters';

function productDescription(row: TransactionHistoryItem): string {
  const variant = [row.size, row.color].filter(Boolean).join(' / ');
  return `${row.product_name || '-'}${variant ? ` — ${variant}` : ''}`;
}

export function TransactionsHistoryPage() {
  const [transactions, setTransactions] = useState<TransactionHistoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      setLoading(true);
      setError(null);
      try {
        const result = await apiFetch<TransactionHistoryItem[]>(
          '/api/transactions?limit=500',
        );
        if (active) {
          setTransactions(Array.isArray(result) ? result : []);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load transactions.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadHistory();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return transactions;
    return transactions.filter((row) =>
      [
        row.transaction_id,
        row.p_id,
        row.product_name,
        row.size,
        row.color,
        row.city,
        row.sale_channel,
        row.payment_method,
      ].some((value) => String(value || '').toLowerCase().includes(term)),
    );
  }, [transactions, searchTerm]);

  return (
    <AppLayout
      title="Transaction History"
      subtitle="Review transactions saved in the database."
    >
      <section className="mb-6 flex flex-col flex-wrap justify-between gap-4 rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm md:flex-row md:items-end">
        <div className="flex min-w-[260px] flex-1 flex-col gap-1.5">
          <label
            htmlFor="transactionSearch"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Search Transactions
          </label>
          <input
            id="transactionSearch"
            type="search"
            placeholder="Transaction ID, product, city, channel..."
            autoComplete="off"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/add-transaction"
            className="bg-brand-gradient bg-brand-gradient-hover inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-[0.9rem] font-semibold text-clover-ink no-underline transition"
          >
            Add Transaction
          </Link>
        </div>
      </section>

      <section className="rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm">
        <div className="mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h3 className="text-base font-bold text-clover-ink">
              Saved Transactions
            </h3>
            <p className="mt-1 text-[0.9rem] font-semibold text-clover-muted">
              Most recent transactions appear first.
            </p>
          </div>
          <span className="self-center rounded-full border border-powder-blush bg-[#f9e5e7] px-3 py-1 text-[0.85rem] font-semibold text-[#9f2052]">
            {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[0.85rem]">
            <thead>
              <tr>
                {[
                  'Transaction ID',
                  'Date & Time',
                  'Product',
                  'Product ID',
                  'Qty',
                  'Unit Price',
                  'Total',
                  'City',
                  'Channel',
                  'Payment',
                ].map((header) => (
                  <th
                    key={header}
                    className="bg-powder-blush px-3 py-2.5 text-left text-xs font-semibold tracking-[0.03em] whitespace-nowrap text-[#704d59] uppercase"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-clover-muted">
                    Loading transactions...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-[#8f2928]">
                    {error}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-clover-muted">
                    No transactions found.
                  </td>
                </tr>
              ) : (
                filtered.map((row, index) => (
                  <tr
                    key={`${row.transaction_id}-${index}`}
                    className="border-b border-clover-border transition-colors hover:bg-[#e9b0a8]"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {row.transaction_id || '-'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {formatUtcTimestamp(row.transaction_date)}
                    </td>
                    <td className="px-3 py-2.5 font-medium">
                      {productDescription(row)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {row.p_id || '-'}
                    </td>
                    <td className="px-3 py-2.5">{row.quantity ?? 0}</td>
                    <td className="px-3 py-2.5">
                      {formatPrice(row.unit_price, 2)}
                    </td>
                    <td className="px-3 py-2.5">
                      {formatPrice(row.total_amount, 2)}
                    </td>
                    <td className="px-3 py-2.5">{row.city || '-'}</td>
                    <td className="px-3 py-2.5">{row.sale_channel || '-'}</td>
                    <td className="px-3 py-2.5">{row.payment_method || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppLayout>
  );
}
