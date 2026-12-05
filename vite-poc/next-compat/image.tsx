import { forwardRef, type CSSProperties, type ImgHTMLAttributes } from "react";

type StaticImageData = { src: string; width?: number; height?: number; blurDataURL?: string };
type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string | StaticImageData;
  fill?: boolean;
  priority?: boolean;
  quality?: number;
  unoptimized?: boolean;
  placeholder?: "blur" | "empty";
  blurDataURL?: string;
  sizes?: string;
};

const Image = forwardRef<HTMLImageElement, ImageProps>(function Image(
  { src, fill = false, priority = false, quality: _quality, unoptimized: _unoptimized,
    placeholder: _placeholder, blurDataURL: _blurDataURL, style, ...props },
  ref,
) {
  const resolvedSrc = typeof src === "string" ? src : src.src;
  const fillStyle: CSSProperties | undefined = fill
    ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style }
    : style;

  return (
    <img
      {...props}
      ref={ref}
      src={resolvedSrc}
      style={fillStyle}
      loading={priority ? "eager" : props.loading}
      decoding={priority ? "sync" : props.decoding ?? "async"}
    />
  );
});

export default Image;
