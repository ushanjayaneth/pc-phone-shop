import { useCallback, useLayoutEffect, useRef } from 'react';
import type { Page } from '../../shared/types';
import '../styles/navigation-feedback.css';

let context: AudioContext | undefined;
let lastTap = -Infinity;

export function playNavigationTap() {
  if (!window.AudioContext || performance.now() - lastTap < 55) return;
  try {
    const audio = (context ??= new AudioContext());
    lastTap = performance.now();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
    const start = audio.currentTime;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(760, start);
    tone.frequency.exponentialRampToValueAtTime(420, start + 0.046);
    volume.gain.setValueAtTime(0.001, start);
    volume.gain.linearRampToValueAtTime(0.052, start + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.054);
    tone.connect(volume);
    volume.connect(audio.destination);
    tone.addEventListener(
      'ended',
      () => {
        tone.disconnect();
        volume.disconnect();
      },
      { once: true },
    );
    tone.start(start);
    tone.stop(start + 0.058);
  } catch {
    // Audio feedback is optional and must never block navigation.
  }
}

export function reducedMotion() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function lightweightMotion() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (memory !== undefined && memory <= 2) || matchMedia('(pointer: coarse)').matches;
}

export function useNavigationFeedback(page: Page | null) {
  const nav = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const movement = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const list = nav.current;
    const marker = highlight.current;
    if (!list || !marker) {
      previous.current = null;
      return;
    }

    const active = list.querySelector<HTMLElement>('[aria-current="page"]');
    const old = previous.current;
    previous.current = active;
    if (!active || !old || old === active || reducedMotion()) return;

    // Touch and memory-constrained devices skip the moving overlay and its
    // geometry reads. The active button changes in the same paint as the route.
    if (lightweightMotion()) return;
    const from = (movement.current ? marker : old).getBoundingClientRect();
    movement.current?.cancel();
    movement.current = null;
    list.classList.remove('nav-is-gliding');
    marker.hidden = true;
    if (!marker.animate) return;

    const area = list.getBoundingClientRect();
    const to = active.getBoundingClientRect();
    if (
      !from.width ||
      !to.width ||
      from.bottom <= area.top ||
      from.top >= area.bottom ||
      to.bottom <= area.top ||
      to.top >= area.bottom
    ) {
      return;
    }

    const style = getComputedStyle(active);
    Object.assign(marker.style, {
      left: `${to.left - area.left + list.scrollLeft}px`,
      top: `${to.top - area.top + list.scrollTop}px`,
      width: `${to.width}px`,
      height: `${to.height}px`,
      background: style.backgroundImage === 'none' ? style.backgroundColor : style.backgroundImage,
      border: style.border,
      borderRadius: style.borderRadius,
      boxShadow: style.boxShadow,
    });
    list.classList.add('nav-is-gliding');
    marker.hidden = false;

    const deltaX = from.left - to.left;
    const deltaY = from.top - to.top;
    const scaleY = from.height / Math.max(1, to.height);
    const animation = marker.animate(
      [
        { transform: `translate(${deltaX}px, ${deltaY}px) scaleY(${scaleY})`, opacity: 0.92 },
        { transform: 'translate(0, 0) scaleY(1.03)', opacity: 1, offset: 0.72 },
        { transform: 'translate(0, 0) scaleY(1)', opacity: 1 },
      ],
      { duration: 310, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );

    movement.current = animation;
    const finish = () => {
      if (movement.current !== animation) return;
      movement.current = null;
      marker.hidden = true;
      list.classList.remove('nav-is-gliding');
    };
    animation.onfinish = finish;
    animation.oncancel = finish;
  }, [page]);

  return { nav, highlight };
}

type FoldSnapshot = {
  sidebarWidth: number;
  icons: Map<Element, DOMRect>;
};

const FOLD_DURATION = 460;
const FOLD_EASING = 'cubic-bezier(.65, 0, .35, 1)';

/**
 * Coordinates the video-inspired sidebar clip-edge fold and FLIP icon glide
 * on desktop viewports without affecting mobile drawer behavior.
 */
export function useSidebarFold(folded: boolean) {
  const sidebarRef = useRef<HTMLElement>(null);
  const snapshotRef = useRef<FoldSnapshot | null>(null);
  const animationsRef = useRef<Animation[]>([]);

  const captureFoldSnapshot = useCallback(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar || reducedMotion() || lightweightMotion() || window.innerWidth <= 1200) {
      snapshotRef.current = null;
      return;
    }
    const icons = new Map<Element, DOMRect>();
    sidebar
      .querySelectorAll('.nav-item > svg, .brand-mark, .avatar')
      .forEach((node) => icons.set(node, node.getBoundingClientRect()));
    snapshotRef.current = {
      sidebarWidth: sidebar.getBoundingClientRect().width,
      icons,
    };
  }, []);

  useLayoutEffect(() => {
    const snapshot = snapshotRef.current;
    snapshotRef.current = null;
    const sidebar = sidebarRef.current;
    if (!snapshot || !sidebar || reducedMotion() || window.innerWidth <= 1200) return;

    animationsRef.current.forEach((animation) => animation.cancel());
    animationsRef.current = [];

    const nextWidth = sidebar.getBoundingClientRect().width;
    const main = sidebar.parentElement?.querySelector<HTMLElement>('.main');
    const running: Animation[] = [];

    if (sidebar.animate && snapshot.sidebarWidth !== nextWidth) {
      running.push(
        sidebar.animate(
          [
            {
              width: `${snapshot.sidebarWidth}px`,
              clipPath: 'inset(0 0 0 0 round 22px)',
            },
            {
              width: `${nextWidth}px`,
              clipPath: 'inset(0 0 0 0 round 0px)',
            },
          ],
          { duration: FOLD_DURATION, easing: FOLD_EASING },
        ),
      );
    }

    if (main?.animate && snapshot.sidebarWidth !== nextWidth) {
      running.push(
        main.animate(
          [
            { marginLeft: `${snapshot.sidebarWidth}px` },
            { marginLeft: `${nextWidth}px` },
          ],
          { duration: FOLD_DURATION, easing: FOLD_EASING },
        ),
      );
    }

    // FLIP each icon so it glides smoothly across the folding panel.
    snapshot.icons.forEach((prevRect, node) => {
      if (!node.isConnected || !('animate' in node)) return;
      const nextRect = node.getBoundingClientRect();
      const dx = prevRect.left - nextRect.left;
      const dy = prevRect.top - nextRect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      running.push(
        (node as HTMLElement).animate(
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0, 0)' },
          ],
          { duration: FOLD_DURATION, easing: FOLD_EASING },
        ),
      );
    });

    if (!folded) {
      const labels = Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          '.brand-wordmark, .nav-label, .nav-item > span, .nav-count, .hub-status > span, .user-details',
        ),
      ).slice(0, 22);
      labels.forEach((element, index) => {
        if (!element.animate) return;
        running.push(
          element.animate(
            [
              { opacity: 0, transform: 'translateX(-8px)' },
              { opacity: 1, transform: 'translateX(0)' },
            ],
            {
              duration: 280,
              delay: Math.min(180, 90 + index * 14),
              easing: 'cubic-bezier(.22, 1, .36, 1)',
              fill: 'backwards',
            },
          ),
        );
      });
    }

    animationsRef.current = running;
    return () => {
      running.forEach((animation) => animation.cancel());
      animationsRef.current = [];
    };
  }, [folded]);

  return { sidebarRef, captureFoldSnapshot };
}
