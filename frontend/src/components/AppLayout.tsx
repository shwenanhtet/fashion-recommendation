import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from './ErrorBanner';
import { LoadingOverlay } from './LoadingOverlay';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  matchPaths: string[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: '\u25A0', matchPaths: ['/'] },
  {
    to: '/manage-products',
    label: 'Manage Product',
    icon: '\uD83D\uDED2',
    matchPaths: ['/manage-products', '/add-product', '/edit-product'],
  },
  {
    to: '/add-transaction',
    label: 'Add Transaction',
    icon: '\u2795',
    matchPaths: ['/add-transaction', '/transactions'],
  },
  {
    to: '/product-analysis',
    label: 'Product Analysis',
    icon: '\uD83D\uDCE6',
    matchPaths: ['/product-analysis'],
  },
  {
    to: '/prediction-trends',
    label: 'Prediction & Trends',
    icon: '\uD83D\uDCC8',
    matchPaths: ['/prediction-trends'],
  },
  {
    to: '/recommendations',
    label: 'Recommendations',
    icon: '\u2B50',
    matchPaths: ['/recommendations'],
  },
];

interface AppLayoutProps {
  title: string;
  subtitle: string;
  error?: string | null;
  onDismissError?: () => void;
  loading?: boolean;
  loadingMessage?: string;
  children: ReactNode;
}

export function AppLayout({
  title,
  subtitle,
  error = null,
  onDismissError,
  loading = false,
  loadingMessage = 'Loading...',
  children,
}: AppLayoutProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const displayName = user?.username || 'Admin';
  const avatarInitial = displayName.charAt(0).toUpperCase();

  const isRouteActive = (item: NavItem) => {
    if (item.to === '/') {
      return location.pathname === '/';
    }
    return item.matchPaths.some(
      (prefix) =>
        location.pathname === prefix || location.pathname.startsWith(`${prefix}/`),
    );
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-petal-rouge text-clover-ink">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-90 bg-black/45 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`bg-sidebar-gradient fixed inset-y-0 left-0 z-100 flex w-[260px] flex-col overflow-y-auto text-white transition-transform duration-200 md:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-beige/18 px-5 py-6">
          <div className="grid gap-0.5">
            <h1 className="font-brand text-[1.35rem] leading-[1.2] font-normal text-white">
              Pink Clover
            </h1>
            <p className="text-[0.82rem] font-bold tracking-[0.08em] text-white/88 uppercase">
              Fashion Shop
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg px-2 py-1 text-xl text-white/80 hover:bg-white/10 md:hidden"
          >
            &times;
          </button>
        </div>

        <nav className="flex-1 px-3 py-4" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = isRouteActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`mb-1 flex items-center gap-3 rounded-lg px-4 py-3 text-[0.9rem] no-underline transition duration-200 ${
                  active
                    ? 'bg-brand-gradient font-semibold text-clover-ink shadow-[0_8px_20px_rgba(238,38,119,0.24)]'
                    : 'text-white/86 hover:bg-powder-blush/16 hover:text-white'
                }`}
              >
                <span className="w-5 text-center" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-beige/18 px-5 py-4 text-xs">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-4 py-3 text-left text-[0.9rem] font-semibold text-white/86 transition hover:bg-powder-blush/16 hover:text-white"
          >
            <span className="w-5 text-center" aria-hidden="true">
              {'\uD83D\uDEAA'}
            </span>
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-w-0 flex-1 overflow-x-hidden px-4 pt-4 pb-12 md:ml-[260px] md:px-8 md:pt-6">
        <header className="mb-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="mt-1 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-clover-border bg-beige text-lg font-bold text-clover-ink shadow-clover-sm md:hidden"
            >
              &#9776;
            </button>
            <div>
              <h2 className="text-[1.75rem] leading-tight font-extrabold text-clover-ink">
                {title}
              </h2>
              <p className="mt-1 text-[0.95rem] font-semibold text-clover-muted">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex min-w-[150px] items-center gap-3 self-start rounded-full border border-clover-border bg-beige px-3.5 py-2 shadow-clover-sm">
            <div className="bg-brand-gradient grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full text-base font-bold text-clover-ink uppercase">
              {avatarInitial}
            </div>
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="max-w-[130px] truncate text-[0.88rem] font-bold text-clover-ink">
                {displayName}
              </span>
            </div>
          </div>
        </header>

        {onDismissError && (
          <ErrorBanner message={error} onDismiss={onDismissError} />
        )}

        <LoadingOverlay visible={loading} message={loadingMessage} />

        {children}
      </main>
    </div>
  );
}
