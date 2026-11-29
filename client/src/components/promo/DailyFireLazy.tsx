import { lazy, Suspense, useEffect, useState } from "react";

const DailyFirePopup = lazy(() => import("./DailyFirePopup"));

/**
 * Overlay only. The popup module is not on the critical path: it is fetched
 * after mount, and the component itself already waits before opening.
 */
export default function DailyFireLazy() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <DailyFirePopup />
    </Suspense>
  );
}
