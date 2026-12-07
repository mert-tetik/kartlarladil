interface PaymentCurrencyAmount {
  currency: string;
  value: string;
}

interface DigitalGoodsItemDetails {
  itemId: string;
  title: string;
  description?: string;
  price: PaymentCurrencyAmount;
  type?: "product" | "subscription";
  subscriptionPeriod?: string;
  freeTrialPeriod?: string;
  introductoryPrice?: PaymentCurrencyAmount;
  introductoryPricePeriod?: string;
  introductoryPriceCycles?: number;
  iconURLs?: string[];
}

interface DigitalGoodsPurchaseDetails {
  itemId: string;
  purchaseToken: string;
}

interface DigitalGoodsService {
  getDetails(itemIds: string[]): Promise<DigitalGoodsItemDetails[]>;
  listPurchases(): Promise<DigitalGoodsPurchaseDetails[]>;
  listPurchaseHistory(): Promise<DigitalGoodsPurchaseDetails[]>;
  consume(purchaseToken: string): Promise<void>;
}

interface Window {
  getDigitalGoodsService?(provider: "https://play.google.com/billing"): Promise<DigitalGoodsService>;
  FoxiesDeckNativeBilling?: {
    getDetails(itemIdsJson: string): string;
    listPurchases(): string;
    purchase(itemId: string): string;
  };
  FoxiesDeckNativeBillingAsync?: {
    postMessage(message: string): void;
    addEventListener?(type: "message", listener: (event: MessageEvent<string>) => void): void;
    removeEventListener?(type: "message", listener: (event: MessageEvent<string>) => void): void;
    onmessage?: ((event: MessageEvent<string>) => void) | null;
  };
  FoxiesDeckNativeSpeech?: {
    speak(
      text: string,
      languageTag: string,
      rate: number,
    ): boolean;
    speakWithLifecycle?(
      text: string,
      languageTag: string,
      rate: number,
      requestId: string,
    ): boolean;
    speakWithProfile?(
      text: string,
      languageTag: string,
      rate: number,
      voiceGender?: "female" | "male",
      voiceAge?: "young" | "adult" | "elder",
    ): boolean;
    stop(): void;
  };
  FoxiesDeckNativeSpeechStatus?: (requestId: string, state: "start" | "end") => void;
}
