declare module "*.webp" {
  interface StaticWebpAsset {
    src: string;
    width: number;
    height: number;
    blurDataURL?: string;
    blurWidth?: number;
    blurHeight?: number;
  }

  const asset: StaticWebpAsset;
  export default asset;
}

declare module "virtual:foxiesdeck-next-fonts.css";
