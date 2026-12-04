import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    __handleKotobaBack?: () => 'HANDLED' | 'EXIT';
  }
}

/**
 * Independent Android Hardware Back Button + Browser History Back Manager.
 * Pops the topmost open UI layer one step at a time; returns 'EXIT' only at the root screen.
 */
export function useBackNavigation(tryGoBackOneStep: () => boolean): void {
  const handlerRef = useRef(tryGoBackOneStep);
  handlerRef.current = tryGoBackOneStep;

  useEffect(() => {
    // 1. Native Android Back Key callback invoked by MainActivity.java OnBackPressedCallback
    window.__handleKotobaBack = () => {
      const handled = handlerRef.current();
      return handled ? 'HANDLED' : 'EXIT';
    };

    // 2. Mobile/Desktop Browser Back Button support via History API guard
    const onPopState = () => {
      const handled = handlerRef.current();
      if (handled) {
        window.history.pushState({ kotobaGuard: true }, '');
      }
    };

    window.history.replaceState({ kotobaGuard: true }, '');
    window.history.pushState({ kotobaGuard: true }, '');
    window.addEventListener('popstate', onPopState);

    return () => {
      delete window.__handleKotobaBack;
      window.removeEventListener('popstate', onPopState);
    };
  }, []);
}
