export interface AdminUser {
  username: string;
  role: string;
}

export interface SessionResponse {
  authenticated: boolean;
  user?: AdminUser;
}

export interface AuthResponse {
  message: string;
  user: AdminUser;
  access_token?: string | null;
  token_type?: string;
}

export interface DashboardSummary {
  total_sales: number;
  total_orders: number;
  total_stocks: number;
}

export interface TimeSeriesResponse {
  labels: string[];
  values: number[];
}

export interface CategorySalesItem {
  category: string;
  sales_units: number;
}

export interface CategorySalesResponse {
  categories: string[];
  sales_units: number[];
  items: CategorySalesItem[];
}

export interface TopProductItem {
  product_name: string;
  category: string;
  quantity_sold: number;
}

export interface TopProductsResponse {
  products: TopProductItem[];
}

export interface RecentSaleItem {
  order_id: string;
  date: string;
  product: string;
  category: string;
  quantity: number;
}

export interface RecentSalesResponse {
  sales: RecentSaleItem[];
}

export interface DashboardDataResponse {
  summary: DashboardSummary;
  sales_over_time: TimeSeriesResponse;
  sales_by_category: CategorySalesResponse;
  top_products: TopProductsResponse;
  recent_sales: RecentSalesResponse;
}

export type StockStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL';

export interface StockAnalysisItem {
  productId: string;
  productName: string;
  category: string;
  stockQuantity: number;
  stockStatus: StockStatus;
  sellingPrice: number;
  inventoryValue: number;
}

export interface InventoryFiltersResponse {
  categories: string[];
  products: string[];
  stock_statuses: StockStatus[];
  selected_product_status?: StockStatus | null;
}

export interface ProductRecord {
  p_id?: string;
  product_id?: string;
  product_name: string;
  category: string;
  subcategory: string;
  size?: string;
  color?: string;
  selling_price?: number;
  price?: number;
  cost_price?: number;
  product_cost?: number;
  current_stock?: number;
  stock_quantity?: number;
  reorder_level?: number;
}

export interface ProductCatalogResponse {
  categories: string[];
  subcategories_by_category: Record<string, string[]>;
}

export interface ProductWritePayload {
  product_name: string;
  selling_price: number;
  cost_price: number;
  current_stock: number;
  reorder_level: number;
  category: string;
  subcategory: string;
  size: string;
  color: string;
}

export interface ProductWriteResponse {
  message: string;
  p_id: string;
}

export interface TransactionCatalogProduct {
  inventory_id: string;
  p_id?: string;
  product_id?: string;
  product_name: string;
  category: string;
  subcategory: string;
  size?: string;
  color?: string;
  selling_price?: number;
  price?: number;
  current_stock?: number;
  stock_quantity?: number;
}

export interface TransactionCatalogResponse {
  products: TransactionCatalogProduct[];
  cities: string[];
}

export type SaleChannel = 'Online' | 'Store';
export type PaymentMethod =
  | 'Cash on Delivery'
  | 'KBZPay'
  | 'WavePay'
  | 'AYA Pay'
  | 'CB Pay';

export interface TransactionCreatePayload {
  p_id: string;
  inventory_id: string | null;
  quantity: number;
  city: string;
  sale_channel: SaleChannel;
  payment_method: PaymentMethod;
}

export interface TransactionCreateResponse {
  message: string;
  transaction_id: string;
  transaction_date: string;
  unit_price: number;
  total_amount: number;
}

export interface TransactionHistoryItem {
  transaction_id: string;
  transaction_date: string;
  p_id: string;
  product_name?: string;
  size?: string;
  color?: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  city: string;
  sale_channel: string;
  payment_method: string;
}

export interface HistoricalDemandPoint {
  period: string;
  quantity: number;
  transaction_count: number;
}

export interface ForecastPoint {
  period: string;
  quantity: number;
}

export interface RegressionResult {
  slope: number;
  intercept: number;
}

export interface DemandPredictionResponse {
  available: boolean;
  message?: string | null;
  product: string;
  historical_demand: HistoricalDemandPoint[];
  recent_average_demand?: number | null;
  previous_average_demand?: number | null;
  growth_percentage?: number | null;
  trend_direction?: string | null;
  predicted_period?: string | null;
  predicted_demand?: number | null;
  forecast: ForecastPoint[];
  regression?: RegressionResult | null;
  reasons: string[];
}

export interface ProductTrendItem {
  product: string;
  trend_score?: number | null;
  trend_status?: string | null;
  trend_direction?: string | null;
  demand_growth?: number | null;
  region?: string | null;
  source?: string | null;
  trend_period?: string | null;
  recent_demand?: number | null;
  reasons: string[];
}

export interface ProductTrendsResponse {
  items: ProductTrendItem[];
  trend_status_rule: string;
}

export interface ItemRecommendation {
  product_id: string;
  product_name: string;
  category: string;
  size: string;
  color: string;
  action: string;
  demand_level: string;
  units_sold: number;
  previous_units_sold: number;
  average_daily_sales: number;
  sales_trend_percent: number;
  expected_units_for_stock_period: number;
  fashion_profile: string;
  location_multiplier: number;
  seasonal_multiplier: number;
  festival_multiplier: number;
  adjusted_expected_units: number;
  safety_stock_units: number;
  current_stock: number;
  reorder_level: number;
  target_stock: number;
  recommended_refill_units: number;
  priority_score: number;
  stock_coverage_days: number;
  stock_coverage_status: string;
  trend_score: number;
  trend_status: string;
  revenue: number;
  profit: number;
  margin: number;
  overstock_action?: string | null;
  reason: string;
}

export interface DiscountSuggestion {
  product_id: string;
  product_name: string;
  category: string;
  size: string;
  color: string;
  current_stock: number;
  units_sold: number;
  average_daily_sales: number;
  trend_score: number;
  trend_status: string;
  suggested_discount_percent: number;
  reason: string;
}

export interface ItemRecommendationsResponse {
  lookback_days: number;
  stock_cover_days: number;
  generated_from: string;
  generated_to: string;
  method: string;
  data_source: string;
  location: string;
  location_level: string;
  season: string;
  festival?: string | null;
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
  action_counts: Record<string, number>;
  recommendations: ItemRecommendation[];
  discount_candidate_count: number;
  discount_page: number;
  discount_page_size: number;
  discount_total_pages: number;
  discount_suggestions: DiscountSuggestion[];
}
