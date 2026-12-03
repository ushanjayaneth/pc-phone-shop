import { useEffect, useRef } from 'react';
import { lightweightMotion, reducedMotion } from '../lib/navigation-feedback';

/**
 * Animates numeric values visually while keeping the exact formatted string
 * immediately available in the DOM for assistive tech and automated checks.
 */
export function AnimatedValue({
  value,
  format,
  animate = true,
  triggerKey,
  className = '',
  duration = 520,
}: {
  value: number;
  format: (amount: number) => string;
  animate?: boolean;
  triggerKey?: string | number;
  className?: string;
  duration?: number;
}) {
  const visual = useRef<HTMLSpanElement>(null);
  const previousValue = useRef<number | null>(null);
  const lastTrigger = useRef<string | number | undefined>(undefined);
  const formatted = format(value);

  useEffect(() => {
    const element = visual.current;
    if (!element) return;
    element.textContent = formatted;

    const triggerChanged = triggerKey !== undefined && triggerKey !== lastTrigger.current;
    const startFrom = triggerChanged || previousValue.current === null ? 0 : previousValue.current;
    previousValue.current = value;
    lastTrigger.current = triggerKey;

    if (!animate || reducedMotion() || startFrom === value || !('IntersectionObserver' in window)) {
      return;
    }

    let frame = 0;
    let cancelled = false;
    const spanDuration = lightweightMotion() ? Math.min(duration, 380) : duration;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        if (cancelled) return;

        const started = performance.now();
        let nextPaint = 0;
        element.textContent = format(startFrom);

        const tick = (now: number) => {
          if (cancelled) return;
          const progress = Math.min(1, (now - started) / spanDuration);
          const eased = 1 - Math.pow(1 - progress, 3);
          if (progress === 1 || now >= nextPaint) {
            element.textContent =
              progress === 1
                ? formatted
                : format(Math.round(startFrom + (value - startFrom) * eased));
            nextPaint = now + 24;
          }
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.25 },
    );

    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      element.textContent = formatted;
    };
  }, [animate, duration, format, formatted, triggerKey, value]);

  return (
    <span className={`animated-metric-value profit-animated-amount ${className}`.trim()}>
      <span className="sr-only">{formatted}</span>
      <span className="animated-metric-width profit-amount-width" aria-hidden="true">
        {formatted}
      </span>
      <span ref={visual} className="animated-metric-display profit-amount-display" aria-hidden="true">
        {formatted}
      </span>
    </span>
  );
}
