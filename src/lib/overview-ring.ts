import { useEffect, useRef } from 'react';
import { lightweightMotion, reducedMotion } from './navigation-feedback';

export function useOverviewRing(enabled: boolean, motionKey = '') {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ring.current;
    if (!enabled || !element || reducedMotion() || !('IntersectionObserver' in window)) return;

    const animations: Animation[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.2)) return;
        observer.disconnect();
        const svg = element.querySelector('svg');
        const track = svg?.querySelector<SVGCircleElement>('circle:first-child');
        if (!svg?.animate || !track) return;

        const compact = lightweightMotion();
        const duration = compact ? 540 : 680;
        const timing = { duration, easing: 'cubic-bezier(.22, 1, .36, 1)' };
        const accent = getComputedStyle(element).getPropertyValue('--mint').trim() || '#64d9ff';

        animations.push(
          track.animate(
            [
              { stroke: accent, strokeOpacity: 0.52, strokeDasharray: '377 377', strokeDashoffset: 377 },
              { stroke: accent, strokeOpacity: 0.42, strokeDasharray: '377 377', strokeDashoffset: 45, offset: 0.7 },
              {
                stroke: track.getAttribute('stroke') ?? accent,
                strokeOpacity: 1,
                strokeDasharray: '377 377',
                strokeDashoffset: 0,
              },
            ],
            timing,
          ),
          svg.animate([{ rotate: '-72deg', opacity: 0.35 }, { rotate: '0deg', opacity: 1 }], timing),
        );

        const segments = Array.from(svg.querySelectorAll<SVGCircleElement>('circle:not(:first-child)'));
        segments.forEach((segment, index) => {
          const dasharray = segment.getAttribute('stroke-dasharray') ?? '0 377';
          const targetOffset = Number(segment.getAttribute('stroke-dashoffset') ?? '0');
          const arcLength = Number(dasharray.split(' ')[0] || 0);
          if (!segment.animate || arcLength <= 0) return;

          animations.push(
            segment.animate(
              [
                { strokeDasharray: `0 377`, strokeDashoffset: targetOffset, opacity: 0.35 },
                { strokeDasharray: dasharray, strokeDashoffset: targetOffset, opacity: 1 },
              ],
              {
                duration: compact ? 480 : 620,
                delay: 70 + index * (compact ? 45 : 65),
                easing: 'cubic-bezier(.22, 1, .36, 1)',
                fill: 'backwards',
              },
            ),
          );
        });
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      animations.forEach((animation) => animation.cancel());
    };
  }, [enabled, motionKey]);

  return ring;
}
