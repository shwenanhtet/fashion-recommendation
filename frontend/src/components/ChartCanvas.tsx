import { useEffect, useRef } from 'react';
import Chart, { type ChartConfiguration, type ChartType } from 'chart.js/auto';

interface ChartCanvasProps<TType extends ChartType = ChartType> {
  config: ChartConfiguration<TType> | null;
  className?: string;
}

export function ChartCanvas<TType extends ChartType = ChartType>({
  config,
  className = '',
}: ChartCanvasProps<TType>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<TType> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    if (!config) return;

    chartRef.current = new Chart(canvas, config);

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [config]);

  return (
    <canvas
      ref={canvasRef}
      className={`rounded-lg bg-beige ${className}`.trim()}
    />
  );
}
