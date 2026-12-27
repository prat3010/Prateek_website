/**
 * Canonical Indian states and union territories used to validate client
 * billing state values before persisting them and computing GST place of
 * supply (intra-state CGST+SGST vs inter-state IGST).
 */
export const INDIAN_STATES_AND_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

const CANONICAL_BY_LOWER = new Map<string, string>(
  INDIAN_STATES_AND_UTS.map((state) => [state.toLowerCase(), state])
);

const STATE_ALIASES: Record<string, string> = {
  'new delhi': 'Delhi',
  'delhi ncr': 'Delhi',
  'nct of delhi': 'Delhi',
  'national capital territory of delhi': 'Delhi',
  'orissa': 'Odisha',
  'pondicherry': 'Puducherry',
  'uttaranchal': 'Uttarakhand',
  'j&k': 'Jammu and Kashmir',
  'jammu & kashmir': 'Jammu and Kashmir',
  'andaman & nicobar islands': 'Andaman and Nicobar Islands',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'a & n islands': 'Andaman and Nicobar Islands',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra & nagar haveli and daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra and nagar haveli and daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra & nagar haveli and daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
};

const ALIAS_BY_LOWER = new Map<string, string>(
  Object.entries(STATE_ALIASES).map(([alias, canonical]) => [alias.toLowerCase(), canonical])
);

/**
 * Returns the canonical Indian state/UT name when `value` is a recognized
 * state or common alias, otherwise null.
 */
export function normalizeIndianState(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const key = cleaned.toLowerCase();
  return CANONICAL_BY_LOWER.get(key) ?? ALIAS_BY_LOWER.get(key) ?? null;
}
