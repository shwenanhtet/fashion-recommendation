interface ErrorBannerProps {
  message: string | null;
  onDismiss: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-vibrant-coral bg-[#fde4df] px-4 py-3 text-sm font-medium text-[#8f2928]"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="cursor-pointer border-0 bg-transparent px-1 text-xl leading-none font-bold text-[#8f2928] hover:opacity-75"
      >
        &times;
      </button>
    </div>
  );
}
