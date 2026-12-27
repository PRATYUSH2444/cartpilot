import React, { useState, useEffect } from 'react';
import { ArrowLeft, AlertCircle, Info } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { toFriendlyError } from '../../utils/friendlyError';
import { BottomSheet, Button, OtpInput } from '../ui';

interface PhoneLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const PhoneLoginModal: React.FC<PhoneLoginModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { sendPhoneOtp, loginWithPhoneOtp } = useAuth();

  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpLength, setOtpLength] = useState(6);
  const [otpCode, setOtpCode] = useState('');
  const [simulatedCode, setSimulatedCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setStep('PHONE');
      setPhoneNumber('');
      setOtpCode('');
      setOtpLength(6);
      setSimulatedCode(null);
      setErrorMessage(null);
      setNoticeMessage(null);
      setIsLoading(false);
      setCooldown(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
    if (errorMessage) setErrorMessage(null);
    if (noticeMessage) setNoticeMessage(null);
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (phoneNumber.length < 10) {
      setErrorMessage('Please enter a 10-digit mobile number.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      if (result.simulatedCode) setSimulatedCode(result.simulatedCode);
      setOtpLength(result.otpLength || 6);
      setOtpCode('');
      setStep('OTP');
      setCooldown(result.cooldownSeconds ?? 30);
    } else if (result.hasActiveOtp) {
      const waitSecs = result.retryAfterSeconds ?? 15;
      setOtpCode('');
      setCooldown(waitSecs);
      setNoticeMessage('A code was just sent to your number. Enter it below.');
      setStep('OTP');
    } else if (
      result.code?.includes('RATE_LIMIT') ||
      result.code === 'TOO_MANY_REQUESTS' ||
      Boolean(result.retryAfterSeconds)
    ) {
      setNoticeMessage(
        toFriendlyError(
          result.error,
          'You have requested a few codes recently. Please check your SMS inbox or try again shortly.'
        )
      );
    } else {
      setErrorMessage(
        toFriendlyError(result.error, "We couldn't send the code right now. Please try again.")
      );
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      if (result.simulatedCode) setSimulatedCode(result.simulatedCode);
      setOtpLength(result.otpLength || 6);
      setOtpCode('');
      setCooldown(result.cooldownSeconds ?? 30);
      setNoticeMessage('Sent a fresh code to your phone.');
    } else if (result.hasActiveOtp && result.retryAfterSeconds) {
      setCooldown(result.retryAfterSeconds);
      setNoticeMessage('Your previous code is still active — please enter it above.');
    } else {
      setErrorMessage(
        toFriendlyError(result.error, "Couldn't send a new code right now. Please try again.")
      );
    }
  };

  const triggerVerification = async (codeToVerify: string) => {
    if (isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    const result = await loginWithPhoneOtp(`+91${phoneNumber}`, codeToVerify);
    setIsLoading(false);

    if (result.success) {
      onSuccess?.();
      onClose();
    } else {
      setNoticeMessage(null);
      setErrorMessage(
        toFriendlyError(result.error, "That code didn't match. Please double-check and try again.")
      );
      setOtpCode('');
    }
  };

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title={step === 'PHONE' ? 'Log in or sign up' : 'Enter verification code'}
      subtitle={
        step === 'PHONE'
          ? 'Enter your mobile number to continue'
          : `Sent to +91 ${phoneNumber.slice(0, 5)} ${phoneNumber.slice(5)}`
      }
      maxWidthClass="sm:max-w-sm"
    >
      {noticeMessage && !errorMessage && (
        <div
          role="status"
          className="mb-4 p-3 rounded-[--r-md] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] text-xs flex items-start gap-2.5 leading-relaxed"
        >
          <Info className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5" />
          <span>{noticeMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-[--r-md] bg-[var(--warn-soft)] border border-[var(--line)] text-[var(--ink)] text-xs flex items-start gap-2.5 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {step === 'PHONE' ? (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div className="flex items-center rounded-[--r-md] bg-[--bg] border border-[--line] focus-within:border-[--brand] min-h-[48px] px-3.5">
            <span className="text-sm font-semibold text-[--ink-2] pr-3 mr-3 border-r border-[--line] select-none">
              +91
            </span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={phoneNumber}
              onChange={handlePhoneChange}
              placeholder="10-digit mobile number"
              autoFocus
              className="w-full bg-transparent text-base text-[--ink] placeholder:text-[--mut] focus:outline-none tabular-nums"
            />
          </div>

          <Button type="submit" fullWidth loading={isLoading} disabled={phoneNumber.length < 10}>
            {isLoading ? 'Sending OTP…' : 'Continue'}
          </Button>
        </form>
      ) : (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              setStep('PHONE');
              setOtpCode('');
              setErrorMessage(null);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[--brand] hover:underline cursor-pointer min-h-[36px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Change number</span>
          </button>

          {simulatedCode && (
            <button
              type="button"
              onClick={() => {
                setOtpCode(simulatedCode);
                if (simulatedCode.length === otpLength) {
                  triggerVerification(simulatedCode);
                }
              }}
              className="w-full p-2.5 rounded-[--r-sm] bg-[--brand-soft] text-[--brand] text-xs font-semibold text-center cursor-pointer tabular-nums"
            >
              Dev OTP: {simulatedCode} (tap to fill)
            </button>
          )}

          <OtpInput
            length={otpLength}
            value={otpCode}
            onChange={setOtpCode}
            onComplete={triggerVerification}
            disabled={isLoading}
          />

          <Button
            fullWidth
            loading={isLoading}
            disabled={otpCode.length < otpLength}
            onClick={() => triggerVerification(otpCode)}
          >
            {isLoading ? 'Verifying…' : 'Verify'}
          </Button>

          <div className="text-center text-xs text-[--mut]">
            {cooldown > 0 ? (
              <span className="tabular-nums">Resend OTP in {cooldown}s</span>
            ) : (
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={isLoading}
                className="font-semibold text-[--brand] hover:underline cursor-pointer min-h-[36px] px-2"
              >
                Resend OTP
              </button>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
