import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingOverlay } from './LoadingOverlay';

export function ProtectedRoute() {
  const { user, isChecking } = useAuth();
  const location = useLocation();

  if (isChecking) {
    return <LoadingOverlay visible message="Verifying session..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { user, isChecking } = useAuth();

  if (isChecking) {
    return <LoadingOverlay visible message="Checking session..." />;
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
