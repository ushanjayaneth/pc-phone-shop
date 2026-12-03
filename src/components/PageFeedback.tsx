import { useLayoutEffect, useRef } from 'react';
import { lightweightMotion, reducedMotion } from '../lib/navigation-feedback';

function SkeletonHeading({ label }: { label: string }) {
  return (
    <div className="skeleton-header">
      <div className="skeleton-heading-copy">
        <span className="skeleton-block skeleton-eyebrow" />
        <span className="skeleton-block skeleton-title" />
        <span className="skeleton-block skeleton-subtitle" />
      </div>
      <div className="skeleton-status-pill">
        <i className="skeleton-live-dot" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function PageLoading({ label, page }: { label: string; page?: string }) {
  const analyticsLayout = page === 'overview' || page === 'reports' || page === 'finance';
  const catalogLayout = page === 'pos' || page === 'products';
  const cardGridLayout = page === 'orders' || page === 'held-bills' || page === 'sales-history';

  return (
    <div className="workspace-loading-shell" role="status" aria-live="polite" aria-busy="true">
      <SkeletonHeading label={label} />

      {analyticsLayout ? (
        <>
          <div className="skeleton-kpi-grid">
            {Array.from({ length: 4 }, (_, index) => (
              <div className="skeleton-surface skeleton-kpi-card" style={{ animationDelay: `${index * 60}ms` }} key={index}>
                <div className="skeleton-row-between">
                  <span className="skeleton-block skeleton-line-sm" />
                  <span className="skeleton-block skeleton-icon-box" />
                </div>
                <span className="skeleton-block skeleton-value" />
                <span className="skeleton-block skeleton-line-xs" />
              </div>
            ))}
          </div>
          <div className="skeleton-bento-grid">
            <div className="skeleton-surface skeleton-chart-card">
              <div className="skeleton-row-between">
                <div className="skeleton-stack">
                  <span className="skeleton-block skeleton-line-md" />
                  <span className="skeleton-block skeleton-line-sm" />
                </div>
                <span className="skeleton-block skeleton-pill-sm" />
              </div>
              <span className="skeleton-block skeleton-chart-total" />
              <div className="skeleton-chart-wave" aria-hidden="true">
                <svg viewBox="0 0 400 120" preserveAspectRatio="none">
                  <path
                    d="M0 95 C 55 82, 85 45, 135 58 C 185 72, 220 28, 275 38 C 325 46, 355 18, 400 24 L 400 120 L 0 120 Z"
                    fill="currentColor"
                    opacity="0.12"
                  />
                  <path
                    d="M0 95 C 55 82, 85 45, 135 58 C 185 72, 220 28, 275 38 C 325 46, 355 18, 400 24"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.28"
                    strokeWidth="2.5"
                  />
                </svg>
              </div>
            </div>
            <div className="skeleton-surface skeleton-side-card">
              <div className="skeleton-row-between">
                <span className="skeleton-block skeleton-line-md" />
                <span className="skeleton-block skeleton-icon-box" />
              </div>
              <div className="skeleton-ring-wrap" aria-hidden="true">
                <span className="skeleton-ring" />
              </div>
              <div className="skeleton-stack">
                <span className="skeleton-block skeleton-line-full" />
                <span className="skeleton-block skeleton-line-lg" />
                <span className="skeleton-block skeleton-line-md" />
              </div>
            </div>
          </div>
        </>
      ) : catalogLayout ? (
        <>
          <div className="skeleton-toolbar">
            <span className="skeleton-block skeleton-search" />
            <span className="skeleton-block skeleton-pill-md" />
          </div>
          <div className="skeleton-tab-row">
            {Array.from({ length: 6 }, (_, index) => (
              <span className="skeleton-block skeleton-tab" key={index} />
            ))}
          </div>
          <div className="skeleton-product-grid">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="skeleton-surface skeleton-product-card" style={{ animationDelay: `${index * 45}ms` }} key={index}>
                <span className="skeleton-block skeleton-media" />
                <div className="skeleton-stack">
                  <span className="skeleton-block skeleton-line-lg" />
                  <span className="skeleton-block skeleton-line-sm" />
                </div>
              </div>
            ))}
          </div>
        </>
      ) : cardGridLayout ? (
        <>
          <div className="skeleton-kpi-grid skeleton-kpi-three">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="skeleton-surface skeleton-kpi-card" style={{ animationDelay: `${index * 55}ms` }} key={index}>
                <span className="skeleton-block skeleton-line-sm" />
                <span className="skeleton-block skeleton-value" />
              </div>
            ))}
          </div>
          <div className="skeleton-product-grid">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="skeleton-surface skeleton-order-card" style={{ animationDelay: `${index * 45}ms` }} key={index}>
                <div className="skeleton-row-between">
                  <span className="skeleton-block skeleton-line-md" />
                  <span className="skeleton-block skeleton-pill-sm" />
                </div>
                <span className="skeleton-block skeleton-line-full" />
                <span className="skeleton-block skeleton-line-lg" />
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="skeleton-kpi-grid skeleton-kpi-three">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="skeleton-surface skeleton-kpi-card" style={{ animationDelay: `${index * 55}ms` }} key={index}>
                <span className="skeleton-block skeleton-line-sm" />
                <span className="skeleton-block skeleton-value" />
              </div>
            ))}
          </div>
          <div className="skeleton-surface skeleton-table-card">
            <div className="skeleton-row-between">
              <span className="skeleton-block skeleton-line-md" />
              <span className="skeleton-block skeleton-search-sm" />
            </div>
            <div className="skeleton-table-rows">
              {Array.from({ length: 5 }, (_, index) => (
                <div className="skeleton-table-row" key={index}>
                  <span className="skeleton-block skeleton-line-md" />
                  <span className="skeleton-block skeleton-line-lg" />
                  <span className="skeleton-block skeleton-pill-sm" />
                  <span className="skeleton-block skeleton-line-sm" />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function RouteProgressBar({ transitionKey }: { transitionKey: string }) {
  const barRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar || reducedMotion() || !bar.animate) return;
    const compact = lightweightMotion();
    const animation = bar.animate(
      [
        { transform: 'scaleX(0.06)', opacity: 0.95 },
        { transform: 'scaleX(0.72)', opacity: 1, offset: 0.48 },
        { transform: 'scaleX(1)', opacity: 0.95, offset: 0.82 },
        { transform: 'scaleX(1)', opacity: 0 },
      ],
      {
        duration: compact ? 340 : 480,
        easing: 'cubic-bezier(.22, 1, .36, 1)',
        fill: 'both',
      },
    );
    return () => animation.cancel();
  }, [transitionKey]);

  return <span ref={barRef} className="route-progress-bar" aria-hidden="true" />;
}

type Reveal = 'rise' | 'settle' | 'fade';
const pageDetails: Record<string, { selector: string; reveal: Reveal }> = {
  pos: { selector: '.register-controls, .catalog-tools, .catalog-title', reveal: 'rise' },
  orders: { selector: '.operation-stat', reveal: 'rise' },
  'sales-history': { selector: '.operations-toolbar, .order-card', reveal: 'fade' },
  'held-bills': { selector: '.operations-toolbar, .held-bills-grid .order-card', reveal: 'settle' },
  products: { selector: '.product-summary-card, .products-toolbar, .menu-grid > .product-card', reveal: 'settle' },
  overview: { selector: '.management-stats > *, .management-overview-grid > .panel', reveal: 'rise' },
  tables: { selector: '.floor-table', reveal: 'settle' },
  kitchen: { selector: '.kitchen-column-heading', reveal: 'rise' },
  inventory: { selector: '.management-stats > *, .management-table-panel', reveal: 'rise' },
  production: { selector: '.management-stats > *, .management-table-panel', reveal: 'settle' },
  purchases: { selector: '.management-stats > *, .management-table-panel', reveal: 'rise' },
  customers: { selector: '.management-stats > *, .management-table-panel', reveal: 'settle' },
  team: { selector: '.staff-metrics > *, .tech-section, .management-table-panel', reveal: 'rise' },
  finance: { selector: '.financial-downloads, .profit-summary, .cash-shift-banner, .management-stats > *', reveal: 'rise' },
  reports: { selector: '.financial-downloads, .management-stats > *, .management-reports-grid > .panel, .management-table-panel', reveal: 'rise' },
  settings: { selector: '.preference-heading, .settings-card', reveal: 'settle' },
  devices: { selector: '.staff-metrics > *, .tech-section', reveal: 'settle' },
  repairs: { selector: '.staff-metrics > *, .tech-section', reveal: 'rise' },
};

const detailFrames = (reveal: Reveal, withBlur: boolean): Keyframe[] => {
  const blurStart = withBlur ? 'blur(5px)' : 'none';
  if (reveal === 'rise') {
    return [
      { opacity: 0.42, transform: 'translateY(10px) scale(0.985)', filter: blurStart },
      { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' },
    ];
  }
  if (reveal === 'settle') {
    return [
      { opacity: 0.44, transform: 'scale(0.972)', filter: blurStart },
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
    ];
  }
  return [
    { opacity: 0.36, filter: blurStart },
    { opacity: 1, filter: 'blur(0px)' },
  ];
};

type Scene = { selector: string; frames: Keyframe[]; compact: number; wide: number; duration: number };

const pageScenes: Record<string, Scene> = {
  pos: {
    selector: '.menu-grid > .product-card',
    frames: [
      { opacity: 0.42, transform: 'perspective(720px) translateY(16px) rotateX(6deg) scale(.975)' },
      { opacity: 1, transform: 'none' },
    ],
    compact: 4,
    wide: 8,
    duration: 280,
  },
  orders: {
    selector: '.orders-grid > .order-card',
    frames: [{ opacity: 0.4, transform: 'translateY(10px) scale(0.98)' }, { opacity: 1, transform: 'none' }],
    compact: 3,
    wide: 6,
    duration: 280,
  },
  'held-bills': {
    selector: '.held-bills-grid > .order-card',
    frames: [
      { opacity: 0.4, transform: 'perspective(650px) translateY(12px) rotateX(-5deg) scale(.97)' },
      { opacity: 1, transform: 'none' },
    ],
    compact: 3,
    wide: 6,
    duration: 280,
  },
  overview: {
    selector: '.management-overview-grid .overview-graph-series',
    frames: [
      { opacity: 0.35, clipPath: 'inset(0 100% 0 0)' },
      { opacity: 1, clipPath: 'inset(0 0% 0 0)' },
    ],
    compact: 1,
    wide: 1,
    duration: 620,
  },
  reports: {
    selector: '.management-reports-grid .overview-graph-series',
    frames: [
      { opacity: 0.35, clipPath: 'inset(0 100% 0 0)' },
      { opacity: 1, clipPath: 'inset(0 0% 0 0)' },
    ],
    compact: 1,
    wide: 1,
    duration: 620,
  },
};

export function PageReveal({ page, refreshTick = 0 }: { page: string; refreshTick?: number }) {
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const workspace = marker.current?.parentElement;
    if (!workspace || reducedMotion()) return;

    const compact = lightweightMotion();
    const withBlur = !compact;
    const title = workspace.querySelector('h1');
    const { selector, reveal } = pageDetails[page] ?? {
      selector: '.management-card-heading, .panel',
      reveal: 'fade',
    };
    const details = Array.from(workspace.querySelectorAll<HTMLElement>(selector))
      .filter((node) => !node.contains(title) && !node.parentElement?.closest(selector))
      .slice(0, compact ? 4 : 8);

    const options = {
      duration: compact ? 220 : 320,
      easing: 'cubic-bezier(.22, 1, .36, 1)',
      fill: 'backwards',
    } satisfies KeyframeAnimationOptions;

    // Trigger non-blocking glass sheen across panels during the reveal window.
    workspace.classList.remove('workspace-shimmer-active');
    void workspace.offsetWidth;
    workspace.classList.add('workspace-shimmer-active');
    const shimmerTimer = window.setTimeout(() => {
      workspace.classList.remove('workspace-shimmer-active');
    }, compact ? 300 : 460);

    const frames = detailFrames(reveal, withBlur);
    const animations: Array<Animation | undefined> = [
      title?.animate?.(
        [
          { opacity: 0.42, transform: 'translateY(8px)', filter: withBlur ? 'blur(3px)' : 'none' },
          { opacity: 1, transform: 'translateY(0)', filter: 'blur(0px)' },
        ],
        options,
      ),
      ...details.map((detail, index) =>
        detail.animate?.(frames, {
          ...options,
          delay: Math.min(200, 22 + index * (compact ? 22 : 34)),
        }),
      ),
    ];

    // Animate horizontal progress bars in Overview / Reports lists.
    if (page === 'overview' || page === 'reports') {
      const bars = Array.from(
        workspace.querySelectorAll<HTMLElement>('.top-item-value i, .sales-share i'),
      ).slice(0, compact ? 5 : 10);
      bars.forEach((bar, index) => {
        animations.push(
          bar.animate?.(
            [
              { transform: 'scaleX(0.08)', opacity: 0.4 },
              { transform: 'scaleX(1)', opacity: 1 },
            ],
            {
              duration: compact ? 360 : 520,
              delay: Math.min(280, 90 + index * 38),
              easing: 'cubic-bezier(.22, 1, .36, 1)',
              fill: 'backwards',
            },
          ),
        );
      });
    }

    const scene = pageScenes[page];
    let observer: IntersectionObserver | undefined;
    if (scene) {
      const count = compact ? scene.compact : scene.wide;
      const elements = Array.from(workspace.querySelectorAll(scene.selector)).slice(0, count);
      const near = new Set(
        elements.filter((element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.height > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
        }),
      );
      const waiting = elements.filter((element) => !near.has(element));
      const revealScene = (element: Element, index: number) => {
        animations.push(
          element.animate?.(scene.frames, {
            ...options,
            duration: scene.duration - (compact && page !== 'overview' && page !== 'reports' ? 30 : 0),
            delay: Math.min(120, index * (compact ? 20 : 18)),
          }),
        );
      };
      elements.filter((element) => near.has(element)).forEach(revealScene);
      if (waiting.length && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver((entries) => {
          entries
            .filter((entry) => entry.isIntersecting)
            .forEach(({ target }, index) => {
              observer?.unobserve(target);
              revealScene(target, index);
            });
        });
        waiting.forEach((element) => observer?.observe(element));
      }
    }

    return () => {
      window.clearTimeout(shimmerTimer);
      workspace.classList.remove('workspace-shimmer-active');
      observer?.disconnect();
      animations.forEach((animation) => animation?.cancel());
    };
  }, [page, refreshTick]);

  return <span ref={marker} hidden aria-hidden="true" />;
}
