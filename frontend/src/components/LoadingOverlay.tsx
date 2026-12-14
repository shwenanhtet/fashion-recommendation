interface LoadingOverlayProps {
  visible: boolean;
  message?: string;
}

export function LoadingOverlay({
  visible,
  message = 'Loading...',
}: LoadingOverlayProps) {
  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-200 flex flex-col items-center justify-center gap-4 bg-petal-rouge/90 backdrop-blur-[2px]"
      role="status"
      aria-live="polite"
    >
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-clover-border border-t-neon-pink" />
      <p className="text-sm font-semibold text-clover-ink">{message}</p>
    </div>
  );
}
