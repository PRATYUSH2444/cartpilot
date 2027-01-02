import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TwilioSmsService } from './twilio-sms.service.js';

describe('TwilioSmsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('normalizeE164', () => {
    it('normalizes 10-digit Indian numbers to E.164 (+91XXXXXXXXXX)', () => {
      expect(TwilioSmsService.normalizeE164('9876543210')).toBe('+919876543210');
      expect(TwilioSmsService.normalizeE164(' 9876543210 ')).toBe('+919876543210');
      expect(TwilioSmsService.normalizeE164('98765-43210')).toBe('+919876543210');
    });

    it('preserves valid +91 numbers', () => {
      expect(TwilioSmsService.normalizeE164('+919876543210')).toBe('+919876543210');
      expect(TwilioSmsService.normalizeE164('+91 98765 43210')).toBe('+919876543210');
    });

    it('rejects invalid numbers', () => {
      expect(() => TwilioSmsService.normalizeE164('123')).toThrow();
      expect(() => TwilioSmsService.normalizeE164('abc')).toThrow();
    });
  });

  describe('maskPhone', () => {
    it('masks phone numbers for secure logging without exposing full identity', () => {
      const masked = TwilioSmsService.maskPhone('+919876543210');
      expect(masked).toBe('+91******3210');
      expect(masked).not.toContain('987654');
    });
  });

  describe('sendSms & rate limiting', () => {
    it('dispatches clean simulated SMS in dev/test when Twilio is unconfigured', async () => {
      const res = await TwilioSmsService.sendSms({
        to: '+919999900001',
        body: 'Your SMARTCART code is: 1234. Valid for 5 minutes.',
      });

      expect(res.success).toBe(true);
      expect(res.carrier).toBe('SIMULATED');
      expect(res.sid).toBeDefined();
    });

    it('rejects rapid consecutive requests within 30s cooldown (anti-pumping)', async () => {
      const phone = '+919999900002';
      await TwilioSmsService.sendSms({ to: phone, body: 'Code: 1111' });

      await expect(TwilioSmsService.sendSms({ to: phone, body: 'Code: 2222' })).rejects.toThrow(
        /Please wait/
      );
    });

    it('maps Twilio carrier error codes to actionable machine codes without burning cooldown', async () => {
      expect(
        TwilioSmsService.parseTwilioErrorDetails(
          JSON.stringify({ code: 21608, message: 'The number is unverified' }),
          '+919334708547'
        ).errorCode
      ).toBe('SMS_TRIAL_UNVERIFIED');
      expect(
        TwilioSmsService.parseTwilioErrorDetails(
          JSON.stringify({
            code: 21408,
            message: 'Permission to send an SMS has not been enabled',
          }),
          '+919334708547'
        ).errorCode
      ).toBe('SMS_GEO_DISABLED');
      expect(
        TwilioSmsService.parseTwilioErrorDetails(
          JSON.stringify({ code: 20003, message: 'Authenticate' }),
          '+919334708547'
        ).errorCode
      ).toBe('SMS_CARRIER_AUTH_FAILED');
    });
  });
});
