import { type RefObject } from 'react';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export default function ProgramMotion({ paper }: { paper: RefObject<HTMLDivElement | null> }) {
  useGSAP(() => {
    const media = gsap.matchMedia();
    let mounted = true;
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const root = paper.current;
      if (!root) return;
      const cover = root.querySelector<HTMLElement>('[data-cover-motion]');
      if (cover) {
        gsap.fromTo(cover, { yPercent: 2, scale: 1.075 }, {
          yPercent: -2, scale: 1.075, ease: 'none',
          scrollTrigger: { trigger: cover.parentElement, start: 'clamp(top top)', end: 'bottom top', scrub: true },
        });
      }
      const reading = root.querySelector<HTMLElement>('[data-program-progress]');
      const navigation = root.querySelector<HTMLElement>('.program-nav');
      if (reading && navigation) {
        gsap.fromTo(reading, { scaleX: 0 }, {
          scaleX: 1, ease: 'none',
          scrollTrigger: { trigger: navigation, start: 'top top', endTrigger: root, end: 'bottom bottom', scrub: true },
        });
      }
      void document.fonts.ready.then(() => { if (mounted) ScrollTrigger.refresh(); });
    });
    return () => { mounted = false; media.revert(); };
  }, { scope: paper });
  return null;
}
