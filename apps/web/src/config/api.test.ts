import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('import', { meta: { env: {} } });

import { isRealRazorpayKey } from './api';

describe('Razorpay key classification (test + live keys vs placeholders)', () => {
  it('recognizes both Razorpay Test and Live keys as real gateway keys', () => {
    expect(isRealRazorpayKey('rzp_test_1234567890AbCd')).toBe(true);
    expect(isRealRazorpayKey('rzp_live_9876543210XyZw')).toBe(true);
  });

  it('rejects placeholder, empty, or malformed keys so local sandbox only triggers intentionally', () => {
    expect(isRealRazorpayKey('rzp_test_placeholder')).toBe(false);
    expect(isRealRazorpayKey('rzp_live_placeholder')).toBe(false);
    expect(isRealRazorpayKey('')).toBe(false);
    expect(isRealRazorpayKey(null)).toBe(false);
    expect(isRealRazorpayKey(undefined)).toBe(false);
  });
});
