export const SEED_APP_IDS = ['pomelo', 'coconut', 'cherry', 'banana', 'grape'] as const;
export type SeedAppId = (typeof SEED_APP_IDS)[number];

// No receiver is registered. Validation and consent are required before activation.
export interface SeedNoteExchangeV1 {
  version: 1;
  sourceApp: SeedAppId;
  sourceRecordUuid: string;
  title: string;
  text: string;
}
