import { describe, expect, it } from 'vitest';
import { extractOtpCooldownSeconds, toFriendlyError } from './friendlyError';

describe('friendlyError', () => {
  it('turns OTP cooldown messages into calm guidance and extracts wait seconds', () => {
    const raw = {
      error: {
        code: 'OTP_COOLDOWN_ACTIVE',
        message: 'Please wait 14 second(s) before requesting a new OTP',
        details: { waitSeconds: 14, hasActiveOtp: true },
      },
    };

    expect(extractOtpCooldownSeconds(raw)).toBe(14);
    expect(toFriendlyError(raw)).toBe(
      'Your code is already on its way. Enter it below, or try again in 14s.'
    );
    expect(toFriendlyError('Please wait 8 second(s) before requesting a new OTP')).toBe(
      'Your code is already on its way. Enter it below, or try again in 8s.'
    );
  });

  it('humanizes attempt(s), network errors, and auth token internals', () => {
    expect(toFriendlyError('Incorrect OTP code. 1 attempt(s) remaining.')).toBe(
      "That code didn't match. Please try again (1 try left)."
    );
    expect(toFriendlyError('Authentication token missing or invalid')).toBe(
      'Please sign in to continue.'
    );
    expect(toFriendlyError(new TypeError('Failed to fetch'))).toBe(
      'Having trouble connecting right now. Please check your internet and try again.'
    );
    expect(toFriendlyError('Catalog unavailable (503)')).toBe(
      'Store items are taking a moment to load.'
    );
  });
});
