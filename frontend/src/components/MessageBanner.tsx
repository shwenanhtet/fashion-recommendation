interface MessageBannerProps {
  message: string | null;
  type?: 'success' | 'error';
  role?: 'status' | 'alert';
}

export function MessageBanner({
  message,
  type = 'success',
  role = 'status',
}: MessageBannerProps) {
  if (!message) return null;

  const styleClasses =
    type === 'error'
      ? 'border-vibrant-coral bg-[#fde4df] text-[#8f2928]'
      : 'border-petal-rouge bg-[#f8e4e9] text-[#802246]';

  return (
    <div
      role={role}
      className={`mb-4 rounded-lg border px-4 py-3.5 text-[0.92rem] font-medium ${styleClasses}`}
    >
      {message}
    </div>
  );
}
