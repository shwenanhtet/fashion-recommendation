import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { MessageBanner } from '../components/MessageBanner';
import type { ProductRecord } from '../types/api';
import { formatPrice } from '../utils/formatters';

export function ManageProductsPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const bannerMessage =
    (location.state as { message?: string } | null)?.message ||
    searchParams.get('message') ||
    null;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const result = await apiFetch<ProductRecord[]>('/api/products');
        if (active) {
          setProducts(Array.isArray(result) ? result : []);
        }
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load products.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return products;
    return products.filter((product) =>
      [
        product.p_id,
        product.product_name,
        product.category,
        product.subcategory,
        product.size,
        product.color,
      ].some((value) => String(value || '').toLowerCase().includes(term)),
    );
  }, [products, searchTerm]);

  return (
    <AppLayout
      title="Manage Product"
      subtitle="View, add, and edit products stored in the database."
    >
      <MessageBanner message={bannerMessage} type="success" />

      <section className="mb-6 flex flex-col flex-wrap justify-between gap-4 rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm md:flex-row md:items-end">
        <div className="flex min-w-[260px] flex-1 flex-col gap-1.5">
          <label
            htmlFor="productSearch"
            className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
          >
            Search Product
          </label>
          <input
            id="productSearch"
            type="search"
            placeholder="Search by product, category, or subcategory"
            autoComplete="off"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/add-product"
            className="bg-brand-gradient bg-brand-gradient-hover inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-[0.9rem] font-semibold text-clover-ink no-underline transition"
          >
            Add Product
          </Link>
          <Link
            to="/add-transaction"
            className="inline-flex items-center gap-2 rounded-lg border border-powder-blush bg-[#f9e5e7] px-5 py-2.5 text-[0.9rem] font-semibold text-[#9f2052] no-underline transition hover:bg-powder-blush"
          >
            Add Transaction
          </Link>
        </div>
      </section>

      <section className="rounded-xl border border-clover-border bg-beige p-5 shadow-clover-sm">
        <div className="mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h3 className="text-base font-bold text-clover-ink">Product List</h3>
            <p className="mt-1 text-[0.9rem] font-semibold text-clover-muted">
              Products stored in the current database.
            </p>
          </div>
          <span className="self-center rounded-full border border-powder-blush bg-[#f9e5e7] px-3 py-1 text-[0.85rem] font-semibold text-[#9f2052]">
            {filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[0.85rem]">
            <thead>
              <tr>
                {[
                  'Product ID',
                  'Product Name',
                  'Category',
                  'Subcategory',
                  'Selling Price',
                  'Cost Price',
                  'Size',
                  'Color',
                  'Current Stock',
                  'Reorder Level',
                  'Actions',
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
                  <td colSpan={11} className="p-8 text-center text-clover-muted">
                    Loading products...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-[#8f2928]">
                    {loadError}
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-clover-muted">
                    No products found.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product, index) => {
                  const id = product.p_id || product.product_id || '';
                  return (
                    <tr
                      key={id || `${product.product_name}-${index}`}
                      className="border-b border-clover-border transition-colors hover:bg-[#e9b0a8]"
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {id || '-'}
                      </td>
                      <td className="px-3 py-2.5 font-medium">
                        {product.product_name || '-'}
                      </td>
                      <td className="px-3 py-2.5">{product.category || '-'}</td>
                      <td className="px-3 py-2.5">
                        {product.subcategory || '-'}
                      </td>
                      <td className="px-3 py-2.5">
                        {formatPrice(product.selling_price ?? product.price)}
                      </td>
                      <td className="px-3 py-2.5">
                        {formatPrice(product.cost_price ?? product.product_cost)}
                      </td>
                      <td className="px-3 py-2.5">{product.size || '-'}</td>
                      <td className="px-3 py-2.5">{product.color || '-'}</td>
                      <td className="px-3 py-2.5">
                        {product.current_stock ?? product.stock_quantity ?? 0}
                      </td>
                      <td className="px-3 py-2.5">
                        {product.reorder_level ?? 0}
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/edit-product/${encodeURIComponent(id)}`}
                          className="bg-brand-gradient bg-brand-gradient-hover inline-flex rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold whitespace-nowrap text-clover-ink no-underline transition"
                        >
                          Edit
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppLayout>
  );
}
