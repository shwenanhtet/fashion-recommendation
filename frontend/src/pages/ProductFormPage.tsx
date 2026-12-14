import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { apiFetch, apiJson } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { MessageBanner } from '../components/MessageBanner';
import type {
  ProductCatalogResponse,
  ProductRecord,
  ProductWriteResponse,
} from '../types/api';

export function ProductFormPage() {
  const { productId: paramId } = useParams<{ productId?: string }>();
  const [searchParams] = useSearchParams();
  const productId = paramId || searchParams.get('product_id') || undefined;
  const isEdit = Boolean(productId);
  const navigate = useNavigate();

  const [catalog, setCatalog] = useState<ProductCatalogResponse>({
    categories: [],
    subcategories_by_category: {},
  });

  const [productName, setProductName] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [currentStock, setCurrentStock] = useState('');
  const [reorderLevel, setReorderLevel] = useState('');
  const [category, setCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function loadForm() {
      setLoading(true);
      setBanner(null);
      try {
        const catalogData = await apiFetch<ProductCatalogResponse>(
          '/api/products/catalog',
        );
        if (!active) return;
        setCatalog(catalogData);

        if (productId) {
          const product = await apiFetch<ProductRecord>(
            `/api/products/${encodeURIComponent(productId)}`,
          );
          if (!active) return;
          setProductName(product.product_name || '');
          setSellingPrice(String(product.selling_price ?? product.price ?? 0));
          setCostPrice(String(product.cost_price ?? product.product_cost ?? 0));
          setCurrentStock(
            String(product.current_stock ?? product.stock_quantity ?? 0),
          );
          setReorderLevel(String(product.reorder_level ?? 0));
          setCategory(product.category || '');
          setSubcategory(product.subcategory || '');
          setSize(product.size || '');
          setColor(product.color || '');
        }
      } catch (err) {
        if (active) {
          setBanner({
            message:
              err instanceof Error
                ? err.message
                : 'Failed to load product form data.',
            type: 'error',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadForm();
    return () => {
      active = false;
    };
  }, [productId]);

  const subcategories = category
    ? catalog.subcategories_by_category[category] || []
    : [];

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    setSubcategory('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBanner(null);
    setSaving(true);

    const payload = {
      product_name: productName.trim(),
      selling_price: Number(sellingPrice),
      cost_price: Number(costPrice),
      current_stock: Number(currentStock),
      reorder_level: Number(reorderLevel),
      category,
      subcategory,
      size: size.trim(),
      color: color.trim(),
    };

    try {
      const endpoint = productId
        ? `/api/products/${encodeURIComponent(productId)}`
        : '/api/products';
      const result = await apiJson<ProductWriteResponse>(
        endpoint,
        productId ? 'PUT' : 'POST',
        payload,
      );

      const successMessage =
        result.message ||
        (productId
          ? 'Product updated successfully.'
          : 'Product added successfully.');

      setBanner({ message: successMessage, type: 'success' });

      if (!productId) {
        setProductName('');
        setSellingPrice('');
        setCostPrice('');
        setCurrentStock('');
        setReorderLevel('');
        setCategory('');
        setSubcategory('');
        setSize('');
        setColor('');
      }

      window.setTimeout(() => {
        navigate('/manage-products', {
          state: { message: successMessage },
        });
      }, 700);
    } catch (err) {
      setBanner({
        message:
          err instanceof Error ? err.message : 'Unable to save product.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout
      title={isEdit ? 'Edit Product' : 'Add Product'}
      subtitle={
        isEdit
          ? 'Update this product and save the changes to the database.'
          : 'Create a new product and save it directly to the database.'
      }
      loading={loading}
      loadingMessage="Loading product form..."
    >
      <section className="rounded-xl border border-clover-border bg-beige p-6 shadow-clover-sm">
        <div className="mb-4 flex flex-col items-start justify-between gap-4 sm:flex-row">
          <div>
            <h3 className="text-base font-bold text-clover-ink">
              {isEdit ? 'Edit Product Information' : 'Add New Product'}
            </h3>
            <p className="mt-1 text-[0.9rem] font-semibold text-clover-muted">
              Categories and subcategories come from the current database records only.
            </p>
          </div>
          <Link
            to="/manage-products"
            className="font-semibold text-neon-pink no-underline hover:underline"
          >
            Back to Manage Product
          </Link>
        </div>

        <MessageBanner
          message={banner?.message ?? null}
          type={banner?.type}
          role="alert"
        />

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label
                htmlFor="product_name"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Product Name
              </label>
              <input
                id="product_name"
                name="product_name"
                type="text"
                required
                maxLength={120}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="selling_price"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Selling Price
              </label>
              <input
                id="selling_price"
                name="selling_price"
                type="number"
                min={0}
                step="0.01"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="cost_price"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Cost Price
              </label>
              <input
                id="cost_price"
                name="cost_price"
                type="number"
                min={0}
                step="0.01"
                required
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="current_stock"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Current Stock
              </label>
              <input
                id="current_stock"
                name="current_stock"
                type="number"
                min={0}
                step={1}
                required
                value={currentStock}
                onChange={(e) => setCurrentStock(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="reorder_level"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Reorder Level
              </label>
              <input
                id="reorder_level"
                name="reorder_level"
                type="number"
                min={0}
                step={1}
                required
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="category"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Category
              </label>
              <select
                id="category"
                name="category"
                required
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              >
                <option value="">Select Category</option>
                {catalog.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="subcategory"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Subcategory
              </label>
              <select
                id="subcategory"
                name="subcategory"
                required
                disabled={subcategories.length === 0}
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none disabled:cursor-not-allowed disabled:text-[#5b3442] disabled:opacity-80"
              >
                <option value="">Select Subcategory</option>
                {subcategories.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="size"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Size
              </label>
              <input
                id="size"
                name="size"
                type="text"
                maxLength={50}
                placeholder="e.g. M"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="color"
                className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
              >
                Color
              </label>
              <input
                id="color"
                name="color"
                type="text"
                maxLength={50}
                placeholder="e.g. Black"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush px-3.5 py-3 text-[0.95rem] font-semibold text-clover-ink focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className="bg-brand-gradient bg-brand-gradient-hover cursor-pointer rounded-lg border-0 px-5 py-2.5 text-[0.9rem] font-semibold text-clover-ink transition disabled:cursor-not-allowed disabled:opacity-70"
            >
              {saving
                ? 'Saving...'
                : isEdit
                  ? 'Update Product'
                  : 'Save Product'}
            </button>
          </div>
        </form>
      </section>
    </AppLayout>
  );
}
