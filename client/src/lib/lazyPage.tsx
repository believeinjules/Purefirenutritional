import { type ComponentType, type CSSProperties, lazy, Suspense } from "react";

type Importer<T extends ComponentType<any>> = () => Promise<{ default: T }>;

const resolved = new Map<Importer<any>, ComponentType<any>>();
const inflight = new Map<Importer<any>, Promise<ComponentType<any>>>();

/**
 * Resolve a lazy page module into a sync cache. Used by prerender (so
 * renderToString never suspends) and by the client boot (so createRoot does
 * not replace prerendered HTML with a fallback).
 */
export function preloadLazy<T extends ComponentType<any>>(importer: Importer<T>): Promise<T> {
  const cached = resolved.get(importer);
  if (cached) return Promise.resolve(cached as T);
  let pending = inflight.get(importer);
  if (!pending) {
    pending = importer().then((mod) => {
      resolved.set(importer, mod.default);
      inflight.delete(importer);
      return mod.default;
    });
    inflight.set(importer, pending);
  }
  return pending as Promise<T>;
}

/**
 * Invisible fallback: if a client navigation hits a chunk that is still
 * loading, keep the layout and don't flash a spinner over prerendered HTML.
 * Direct loads should have preloaded the route before mount, so this is unused.
 */
const hiddenFallbackStyle: CSSProperties = { display: "none" };

export function lazyPage<T extends ComponentType<any>>(importer: Importer<T>): T {
  const Lazy = lazy(importer);

  function LazyPage(props: any) {
    const Ready = resolved.get(importer);
    if (Ready) return <Ready {...props} />;
    return (
      <Suspense fallback={<div aria-hidden="true" style={hiddenFallbackStyle} />}>
        <Lazy {...props} />
      </Suspense>
    );
  }

  return LazyPage as unknown as T;
}
