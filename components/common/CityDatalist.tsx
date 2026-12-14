'use client';

import { PK_CITIES } from '@/lib/data/pk-cities';

/** Shared datalist id — use with `<input list={PK_CITY_LIST_ID} />`. */
export const PK_CITY_LIST_ID = 'pk-city-suggestions';
/** Uppercase variant (courier APIs expect `KARACHI` style names). */
export const PK_CITY_LIST_UPPER_ID = 'pk-city-suggestions-upper';

interface CityDatalistProps {
  id?: string;
  uppercase?: boolean;
}

/**
 * Native city suggestions (SSOT = `lib/data/pk-cities.ts`).
 * Gives every free-text city input in the app the same searchable suggestions
 * without a custom dropdown — mobile keyboards show it as a picker.
 */
export default function CityDatalist({ id = PK_CITY_LIST_ID, uppercase = false }: CityDatalistProps) {
  return (
    <datalist id={id}>
      {PK_CITIES.map((c) => (
        <option key={c} value={uppercase ? c.toUpperCase() : c} />
      ))}
    </datalist>
  );
}
