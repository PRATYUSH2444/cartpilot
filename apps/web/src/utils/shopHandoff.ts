export interface ShopHandoffPayload {
  tab?: 'assistant' | 'browse';
  dish?: string;
  servings?: number;
  pincode?: string;
  createdAt?: number;
}

const STORAGE_KEY = 'cartpilot_pending_shop_handoff';
const HANDOFF_TTL_MS = 15 * 60 * 1000;
const PINCODE_RE = /^[1-9][0-9]{5}$/;

export function normalizeHandoffServings(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 2;
  return Math.max(1, Math.min(8, Math.round(parsed)));
}

export function normalizeHandoffPincode(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value.trim();
  return PINCODE_RE.test(clean) ? clean : undefined;
}

export function buildShopHandoffUrl(params: {
  tab?: 'assistant' | 'browse';
  dish?: string | null;
  servings?: number | null;
  pincode?: string | null;
}): string {
  const search = new URLSearchParams();
  search.set('tab', params.tab === 'browse' ? 'browse' : 'assistant');
  if (params.dish && params.dish.trim().length > 0 && params.tab !== 'browse') {
    search.set('dish', params.dish.trim());
    search.set('servings', String(normalizeHandoffServings(params.servings ?? 2)));
  }
  const cleanPin = normalizeHandoffPincode(params.pincode);
  if (cleanPin) {
    search.set('pincode', cleanPin);
  }
  return `/shop?${search.toString()}`;
}

export function parseShopHandoffSearch(search: string): ShopHandoffPayload | null {
  try {
    const params = new URLSearchParams(search);
    const tabParam = params.get('tab');
    const dish = params.get('dish')?.trim() || undefined;
    const servingsRaw = params.get('servings');
    const servings = servingsRaw ? normalizeHandoffServings(servingsRaw) : undefined;
    const pincode = normalizeHandoffPincode(params.get('pincode'));
    if (!dish && !pincode && !tabParam) return null;
    return {
      tab: tabParam === 'browse' ? 'browse' : 'assistant',
      dish,
      servings,
      pincode,
    };
  } catch {
    return null;
  }
}

export function savePendingShopHandoff(payload: ShopHandoffPayload): void {
  if (typeof window === 'undefined') return;
  try {
    if (!payload.dish && !payload.pincode) return;
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...payload,
        createdAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function consumePendingShopHandoff(): ShopHandoffPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as ShopHandoffPayload;
    if (parsed.createdAt && Date.now() - parsed.createdAt > HANDOFF_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
