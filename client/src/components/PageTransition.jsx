import { useLayoutEffect, useRef, useState } from 'react';

const EXIT_MS = 365;

export function PageTransition({ pageKey, children }) {
  const [shownKey, setShownKey] = useState(pageKey);
  const shownContent = useRef(children);
  const exiting = pageKey !== shownKey;

  if (!exiting) shownContent.current = children;

  useLayoutEffect(() => {
    if (!exiting) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finish = () => {
      window.scrollTo(0, 0);
      setShownKey(pageKey);
    };
    if (reducedMotion) {
      finish();
      return;
    }
    const timer = window.setTimeout(finish, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [exiting, pageKey]);

  return <div key={shownKey} className={'page-transition' + (exiting ? ' page-transition-exit' : '')}
    aria-hidden={exiting || undefined} inert={exiting ? '' : undefined}>
    {shownContent.current}
  </div>;
}