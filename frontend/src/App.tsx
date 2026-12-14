import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { AddTransactionPage } from './pages/AddTransactionPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ManageProductsPage } from './pages/ManageProductsPage';
import { PredictionTrendsPage } from './pages/PredictionTrendsPage';
import { ProductAnalysisPage } from './pages/ProductAnalysisPage';
import { ProductFormPage } from './pages/ProductFormPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { TransactionsHistoryPage } from './pages/TransactionsHistoryPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/login.html" element={<Navigate to="/login" replace />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/manage-products" element={<ManageProductsPage />} />
            <Route path="/add-product" element={<ProductFormPage />} />
            <Route path="/edit-product/:productId" element={<ProductFormPage />} />
            <Route path="/add-transaction" element={<AddTransactionPage />} />
            <Route path="/transactions" element={<TransactionsHistoryPage />} />
            <Route path="/product-analysis" element={<ProductAnalysisPage />} />
            <Route path="/prediction-trends" element={<PredictionTrendsPage />} />
            <Route path="/recommendations" element={<RecommendationsPage />} />

            {/* Legacy .html route compatibility */}
            <Route path="/index.html" element={<Navigate to="/" replace />} />
            <Route
              path="/manage-products.html"
              element={<Navigate to="/manage-products" replace />}
            />
            <Route
              path="/add-product.html"
              element={<Navigate to="/add-product" replace />}
            />
            <Route
              path="/add-transaction.html"
              element={<Navigate to="/add-transaction" replace />}
            />
            <Route
              path="/transactions.html"
              element={<Navigate to="/transactions" replace />}
            />
            <Route
              path="/product-analysis.html"
              element={<Navigate to="/product-analysis" replace />}
            />
            <Route
              path="/prediction-trends.html"
              element={<Navigate to="/prediction-trends" replace />}
            />
            <Route
              path="/recommendations.html"
              element={<Navigate to="/recommendations" replace />}
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
