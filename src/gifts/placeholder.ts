import { defineGift, type GiftDefinition, type GiftMetadata } from './types.ts';
/** Existing tiles remain receipt-only placeholders, not persistent or animated modes. */
export function definePlaceholderGift(metadata: Omit<GiftMetadata,'durationMs'|'prompt'>): GiftDefinition {
  return defineGift({ ...metadata, durationMs:0, prompt:`${metadata.name} received`,
    onEnter() {}, onFrame() {}, onExit() {} });
}
