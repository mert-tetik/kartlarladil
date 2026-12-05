import { lazy, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";

type DynamicModule<P> = ComponentType<P> | { default: ComponentType<P> };
type DynamicOptions = { loading?: () => ReactNode };

export default function dynamic<P extends object = Record<string, unknown>>(
  loader: () => Promise<DynamicModule<P>>,
  options: DynamicOptions = {},
): ComponentType<P> {
  const LazyComponent: LazyExoticComponent<ComponentType<P>> = lazy(async () => {
    const loaded = await loader();
    return "default" in loaded ? loaded : { default: loaded };
  });

  return function DynamicComponent(props: P) {
    return (
      <Suspense fallback={options.loading?.() ?? null}>
        <LazyComponent {...props} />
      </Suspense>
    );
  };
}
