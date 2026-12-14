import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, apiJson } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { MessageBanner } from '../components/MessageBanner';
import type {
  PaymentMethod,
  SaleChannel,
  TransactionCatalogProduct,
  TransactionCatalogResponse,
  TransactionCreateResponse,
} from '../types/api';
import { formatUtcTimestamp } from '../utils/formatters';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash on Delivery',
  'KBZPay',
  'WavePay',
  'AYA Pay',
  'CB Pay',
];

function getProductId(product?: TransactionCatalogProduct | null): string {
  return product?.p_id || product?.product_id || '';
}

function getSelectionId(product: TransactionCatalogProduct): string {
  return product.inventory_id || getProductId(product);
}

function getPrice(product?: TransactionCatalogProduct | null): number {
  return Number(product?.selling_price ?? product?.price ?? 0);
}

function getStock(product?: TransactionCatalogProduct | null): number {
  return Number(product?.current_stock ?? product?.stock_quantity ?? 0);
}

function productSelectionLabel(product: TransactionCatalogProduct): string {
  const variant = [product.size, product.color].filter(Boolean).join(' / ');
  return `${product.product_name || 'Unnamed product'}${variant ? ` — ${variant}` : ''}`;
}

export function AddTransactionPage() {
  const [products, setProducts] = useState<TransactionCatalogProduct[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [subcategoryFilter, setSubcategoryFilter] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');

  const [transactionIdDisplay, setTransactionIdDisplay] = useState(
    'Generated when saved',
  );
  const [savedTimestamp, setSavedTimestamp] = useState<string | null>(null);
  const [clockDisplay, setClockDisplay] = useState(() =>
    new Date().toLocaleString(),
  );
  const [quantity, setQuantity] = useState('1');
  const [city, setCity] = useState('');
  const [saleChannel, setSaleChannel] = useState<SaleChannel | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  const comboboxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!savedTimestamp) {
        setClockDisplay(new Date().toLocaleString());
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [savedTimestamp]);

  const loadCatalog = useCallback(async () => {
    const catalog = await apiFetch<TransactionCatalogResponse>(
      '/api/transactions/catalog',
    );
    setProducts(Array.isArray(catalog.products) ? catalog.products : []);
    setCities(Array.isArray(catalog.cities) ? catalog.cities : []);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      try {
        const catalog = await apiFetch<TransactionCatalogResponse>(
          '/api/transactions/catalog',
        );
        if (!active) return;
        setProducts(Array.isArray(catalog.products) ? catalog.products : []);
        setCities(Array.isArray(catalog.cities) ? catalog.cities : []);
      } catch (err) {
        if (active) {
          setBanner({
            message:
              err instanceof Error
                ? err.message
                : 'Unable to load transaction form.',
            type: 'error',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        comboboxRef.current &&
        !comboboxRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  const categories = useMemo(
    () =>
      [...new Set(products.map((p) => p.category).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [products],
  );

  const subcategories = useMemo(
    () =>
      [
        ...new Set(
          products
            .filter((p) => p.category === categoryFilter)
            .map((p) => p.subcategory)
            .filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [products, categoryFilter],
  );

  const selectedProduct = useMemo(
    () => products.find((p) => getSelectionId(p) === selectedId) ?? null,
    [products, selectedId],
  );

  const matchingProducts = useMemo(() => {
    if (!categoryFilter) return [];
    const term = productSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        p.category === categoryFilter &&
        (!subcategoryFilter || p.subcategory === subcategoryFilter) &&
        (!term ||
          [p.product_name, p.size, p.color, getProductId(p)].some((val) =>
            String(val || '').toLowerCase().includes(term),
          )),
    );
  }, [products, categoryFilter, subcategoryFilter, productSearch]);

  const numericQty = Math.max(0, Number(quantity || 0));
  const unitPrice = getPrice(selectedProduct);
  const totalAmount = unitPrice * numericQty;

  const handleCategoryChange = (nextCategory: string) => {
    setCategoryFilter(nextCategory);
    setSubcategoryFilter('');
    setSelectedId('');
    setProductSearch('');
    setDropdownOpen(false);
  };

  const handleSubcategoryChange = (nextSubcategory: string) => {
    setSubcategoryFilter(nextSubcategory);
    setSelectedId('');
    setProductSearch('');
    setDropdownOpen(false);
  };

  const handleChooseProduct = (product: TransactionCatalogProduct) => {
    setSelectedId(getSelectionId(product));
    setProductSearch(productSelectionLabel(product));
    setDropdownOpen(false);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setDropdownOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (categoryFilter) {
        setDropdownOpen(true);
        window.setTimeout(() => firstOptionRef.current?.focus(), 0);
      }
    }
  };

  const resetForm = () => {
    setCategoryFilter('');
    setSubcategoryFilter('');
    setSelectedId('');
    setProductSearch('');
    setDropdownOpen(false);
    setTransactionIdDisplay('Generated when saved');
    setSavedTimestamp(null);
    setClockDisplay(new Date().toLocaleString());
    setQuantity('1');
    setCity('');
    setSaleChannel('');
    setPaymentMethod('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBanner(null);

    if (!selectedProduct) {
      setBanner({
        message: 'Please select a product from the searchable product dropdown.',
        type: 'error',
      });
      return;
    }
    if (!saleChannel || !paymentMethod) {
      setBanner({
        message: 'Please select both sale channel and payment method.',
        type: 'error',
      });
      return;
    }

    setSaving(true);
    try {
      const result = await apiJson<TransactionCreateResponse>(
        '/api/transactions',
        'POST',
        {
          p_id: getProductId(selectedProduct),
          inventory_id: selectedProduct.inventory_id || null,
          quantity: Number(quantity),
          city: city.trim(),
          sale_channel: saleChannel,
          payment_method: paymentMethod,
        },
      );

      setTransactionIdDisplay(result.transaction_id);
      setSavedTimestamp(result.transaction_date);
      setBanner({
        message: `${result.message} ID: ${result.transaction_id}. Total: ${Number(result.total_amount).toFixed(2)}`,
        type: 'success',
      });
      await loadCatalog();
      window.setTimeout(resetForm, 1400);
    } catch (err) {
      setBanner({
        message:
          err instanceof Error ? err.message : 'Unable to save transaction.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  let assignedFirstRef = false;

  return (
    <AppLayout
      title="Add Transaction"
      subtitle="Record a sale using the current product price and real-time transaction date."
      loading={loading}
      loadingMessage="Loading transaction form..."
    >
      <section className="rounded-xl border border-clover-border bg-beige p-6 shadow-clover-sm">
        <div className="mb-4 flex flex-col items-start justify-between gap-4 sm:flex-row">
          <div>
            <h3 className="text-base font-bold text-clover-ink">
              New Transaction
            </h3>
            <p className="mt-1 text-[0.9rem] font-semibold text-clover-muted">
              Choose a category, narrow by subcategory, then search for the product you need.
            </p>
          </div>
          <Link
            to="/transactions"
            className="font-semibold text-neon-pink no-underline hover:underline"
          >
            View Transaction History
          </Link>
        </div>

        <MessageBanner
          message={banner?.message ?? null}
          type={banner?.type}
          role="alert"
        />

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-6">
          {/* 1. Product Picker */}
          <section
            aria-labelledby="productPickerTitle"
            className="rounded-lg border border-clover-border bg-powder-blush p-4.5"
          >
            <h4
              id="productPickerTitle"
              className="mb-4 text-base font-bold text-clover-ink"
            >
              1. Select a Product
            </h4>

            <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="categoryFilter"
                  className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
                >
                  Category
                </label>
                <select
                  id="categoryFilter"
                  required
                  value={categoryFilter}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-lg border border-clover-border bg-beige px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
                >
                  <option value="">Select Category</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="subcategoryFilter"
                  className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
                >
                  Subcategory (Optional)
                </label>
                <select
                  id="subcategoryFilter"
                  disabled={!categoryFilter || subcategories.length === 0}
                  value={subcategoryFilter}
                  onChange={(e) => handleSubcategoryChange(e.target.value)}
                  className="w-full rounded-lg border border-clover-border bg-beige px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none disabled:cursor-not-allowed disabled:text-[#5b3442] disabled:opacity-80"
                >
                  <option value="">All Subcategories</option>
                  {subcategories.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="relative flex flex-col gap-1.5">
              <label
                htmlFor="productSearch"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Product
              </label>
              <div ref={comboboxRef} className="relative">
                <input
                  ref={searchInputRef}
                  id="productSearch"
                  type="search"
                  placeholder={
                    categoryFilter
                      ? 'Search by product name, size, color, or ID'
                      : 'Select a category first'
                  }
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls="productDropdown"
                  aria-expanded={dropdownOpen}
                  disabled={!categoryFilter}
                  value={productSearch}
                  onFocus={() => {
                    if (categoryFilter) setDropdownOpen(true);
                  }}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setSelectedId('');
                    setDropdownOpen(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  className="w-full rounded-lg border border-clover-border bg-beige py-3 pr-11 pl-3.5 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none disabled:cursor-not-allowed disabled:text-[#5b3442] disabled:opacity-80"
                />
                <button
                  type="button"
                  aria-label="Open product options"
                  disabled={!categoryFilter}
                  onClick={() => {
                    if (!dropdownOpen) {
                      setDropdownOpen(true);
                      searchInputRef.current?.focus();
                    } else {
                      setDropdownOpen(false);
                    }
                  }}
                  className="absolute top-px right-px bottom-px w-10 cursor-pointer rounded-r-lg border-0 border-l border-clover-border bg-beige text-clover-muted disabled:cursor-not-allowed disabled:opacity-75"
                >
                  &#9662;
                </button>

                {dropdownOpen && categoryFilter && (
                  <div
                    id="productDropdown"
                    role="listbox"
                    className="absolute top-[calc(100%+0.4rem)] right-0 left-0 z-20 min-w-full overflow-hidden rounded-lg border border-clover-border bg-beige shadow-[0_12px_30px_rgba(35,35,60,0.16)]"
                  >
                    <div
                      aria-hidden="true"
                      className="grid grid-cols-[minmax(180px,2fr)_minmax(55px,0.6fr)_minmax(80px,0.8fr)_minmax(90px,0.8fr)_minmax(60px,0.55fr)] items-center gap-2.5 bg-powder-blush px-3.5 py-2.5 text-[0.68rem] font-bold tracking-[0.03em] text-[#704d59] uppercase"
                    >
                      <span>Product Name</span>
                      <span>Size</span>
                      <span>Color</span>
                      <span>Unit Price</span>
                      <span>Stock</span>
                    </div>

                    <div className="max-h-[260px] overflow-y-auto">
                      {matchingProducts.length === 0 ? (
                        <div className="p-4 text-center text-[0.86rem] text-clover-muted">
                          No matching products found.
                        </div>
                      ) : (
                        matchingProducts.map((item) => {
                          const id = getSelectionId(item);
                          const selected = id === selectedId;
                          const stock = getStock(item);
                          const disabled = stock <= 0;
                          const assignRef = !disabled && !assignedFirstRef;
                          if (assignRef) assignedFirstRef = true;

                          return (
                            <button
                              key={id}
                              ref={assignRef ? firstOptionRef : undefined}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              disabled={disabled}
                              onClick={() => handleChooseProduct(item)}
                              className={`grid w-full cursor-pointer grid-cols-[minmax(180px,2fr)_minmax(55px,0.6fr)_minmax(80px,0.8fr)_minmax(90px,0.8fr)_minmax(60px,0.55fr)] items-center gap-2.5 border-0 border-b border-clover-border px-3.5 py-3 text-left text-[0.84rem] text-clover-ink transition last:border-b-0 hover:bg-[#e9b0a8] focus:bg-[#e9b0a8] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
                                selected ? 'bg-[#e9b0a8]' : 'bg-beige'
                              }`}
                            >
                              <span className="truncate font-semibold">
                                {item.product_name || '-'}
                              </span>
                              <span>{item.size || '-'}</span>
                              <span>{item.color || '-'}</span>
                              <span>{getPrice(item).toFixed(2)}</span>
                              <span
                                className={
                                  disabled
                                    ? 'font-semibold text-clover-danger'
                                    : ''
                                }
                              >
                                {stock}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
              <span className="text-[0.8rem] font-semibold text-clover-muted">
                {selectedProduct
                  ? `${getProductId(selectedProduct)} selected.`
                  : categoryFilter
                    ? `${matchingProducts.length} matching products available.`
                    : 'Select a category to enable product search.'}
              </span>
            </div>
          </section>

          {/* 2. Transaction Details */}
          <h4 className="m-0 text-base font-bold text-clover-ink">
            2. Transaction Details
          </h4>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="transaction_id"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Transaction ID
              </label>
              <input
                id="transaction_id"
                type="text"
                value={transactionIdDisplay}
                readOnly
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-muted"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="transaction_date"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Transaction Date &amp; Time
              </label>
              <input
                id="transaction_date"
                type="text"
                value={
                  savedTimestamp
                    ? formatUtcTimestamp(savedTimestamp)
                    : clockDisplay
                }
                readOnly
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-muted"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="p_id"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Product ID
              </label>
              <input
                id="p_id"
                name="p_id"
                type="text"
                placeholder="Select a product above"
                value={getProductId(selectedProduct)}
                readOnly
                required
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-muted"
              />
              <span className="text-[0.8rem] font-semibold text-clover-muted">
                {selectedProduct
                  ? `${selectedProduct.product_name}: ${getStock(selectedProduct)} units available.`
                  : 'No product selected.'}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="unit_price"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Unit Price
              </label>
              <input
                id="unit_price"
                type="text"
                value={unitPrice.toFixed(2)}
                readOnly
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-muted"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="quantity"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Quantity
              </label>
              <input
                id="quantity"
                name="quantity"
                type="number"
                min={1}
                step={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="total_amount"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Total Amount
              </label>
              <input
                id="total_amount"
                type="text"
                value={totalAmount.toFixed(2)}
                readOnly
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-muted"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="city"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                City
              </label>
              <input
                id="city"
                name="city"
                type="text"
                list="cityOptions"
                maxLength={100}
                placeholder="Select or enter a city"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
              <datalist id="cityOptions">
                {cities.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="sale_channel"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Sale Channel
              </label>
              <select
                id="sale_channel"
                name="sale_channel"
                required
                value={saleChannel}
                onChange={(e) => setSaleChannel(e.target.value as SaleChannel | '')}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              >
                <option value="">Select Sale Channel</option>
                <option value="Online">Online</option>
                <option value="Store">Store</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="payment_method"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Payment Method
              </label>
              <select
                id="payment_method"
                name="payment_method"
                required
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as PaymentMethod | '')
                }
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              >
                <option value="">Select Payment Method</option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className="bg-brand-gradient bg-brand-gradient-hover cursor-pointer rounded-lg border-0 px-5 py-2.5 text-[0.9rem] font-semibold text-clover-ink transition disabled:cursor-not-allowed disabled:opacity-70"
            >
              {saving ? 'Saving...' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </section>
    </AppLayout>
  );
}
