import type { FlashBoardGenerationRequest } from '../../stores/flashboardStore/types';
import type { ElevenLabsModelRates } from '../elevenLabsService';
import type { CatalogEntry } from './types';

type PricingService = CatalogEntry['service'];

export const FLASHBOARD_PRICING_VERSION = 'flashboard-pricing-local-only-v1';

export interface FlashBoardPriceEstimate {
  compactLabel: string;
  fullLabel: string;
}

export type FlashBoardPriceUnit = 'hosted-credit' | 'kie-credit' | 'usd';

/**
 * Machine-readable pricing used by approval gates. UI labels remain a
 * presentation concern and must never be parsed to recover spend limits.
 */
export interface FlashBoardPriceQuote {
  amount: number;
  exact: true;
  pricingVersion: string;
  unit: FlashBoardPriceUnit;
}

export interface FlashBoardPricingInput {
  duration?: number;
  generateAudio?: boolean;
  imageSize?: string;
  mode?: string;
  modelId?: string;
  modelRates?: ElevenLabsModelRates;
  multiShots?: boolean;
  outputType?: FlashBoardGenerationRequest['outputType'];
  providerId: string;
  service: PricingService;
  text?: string;
  hasVideoInput?: boolean;
}

/**
 * Pricing only ever described hosted spend. The local-only build has no credits and no metered
 * providers, so every quote and estimate is absent. Callers already treat `null` as "no price to
 * show", which keeps approval gates from inventing a spend limit they cannot enforce.
 */
export function getFlashBoardPriceQuote(_input: FlashBoardPricingInput): FlashBoardPriceQuote | null {
  return null;
}

export function getFlashBoardPriceEstimate(
  _input: FlashBoardPricingInput,
): FlashBoardPriceEstimate | null {
  return null;
}

export function getCatalogEntryPriceEstimate(
  _entry: CatalogEntry,
  _overrides: Partial<Omit<FlashBoardPricingInput, 'providerId' | 'service'>> = {},
): FlashBoardPriceEstimate | null {
  return null;
}
