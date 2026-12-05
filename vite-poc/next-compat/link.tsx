import { forwardRef, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "./navigation";

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | URL;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean | null;
  children?: ReactNode;
};

const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, replace = false, scroll: _scroll, prefetch: _prefetch, onClick, ...props },
  ref,
) {
  const router = useRouter();
  const target = href instanceof URL ? href.toString() : href;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || props.target === "_blank"
    ) return;

    const url = new URL(target, window.location.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    if (replace) router.replace(`${url.pathname}${url.search}${url.hash}`);
    else router.push(`${url.pathname}${url.search}${url.hash}`);
  }

  return <a {...props} ref={ref} href={target} onClick={handleClick} />;
});

export default Link;
