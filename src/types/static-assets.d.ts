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
declare const __FOXIESDECK_QUIZ_WORKER_PROFILE__: boolean;
declare const __FOXIESDECK_VITE_QUIZ_WORKER_CATALOG_URL__: string;
