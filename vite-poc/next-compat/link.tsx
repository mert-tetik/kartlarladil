import { forwardRef, type AnchorHTMLAttributes, type ReactNode } from "react";
import { Link as ReactRouterLink } from "react-router";

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | URL;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean | null;
  children?: ReactNode;
};

const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, replace = false, scroll, prefetch: _prefetch, ...props },
  ref,
) {
  const target = href instanceof URL ? href.toString() : href;
  const url = new URL(target, window.location.href);
  if (url.origin !== window.location.origin) return <a {...props} ref={ref} href={target} />;

  return (
    <ReactRouterLink
      {...props}
      ref={ref}
      to={`${url.pathname}${url.search}${url.hash}`}
      replace={replace}
      preventScrollReset={scroll === false}
    />
  );
});

export default Link;
