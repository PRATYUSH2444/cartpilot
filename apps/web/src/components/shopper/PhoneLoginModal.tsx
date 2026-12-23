import React, { useState, useEffect } from 'react';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BottomSheet, Button, OtpInput } from '../ui';

const extractError = (err: any, fallback: string): string => {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err.message === 'string') return err.message;
  return fallback;
};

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
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (isOpen) {
      setStep('PHONE');
      setPhoneNumber('');
      setOtpCode('');
      setOtpLength(6);
      setSimulatedCode(null);
      setErrorMessage(null);
      setIsLoading(false);
      setCooldown(60);
    }
  }, [isOpen]);

  useEffect(() => {
    if (step !== 'OTP' || cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, cooldown]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
    setErrorMessage(null);
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (phoneNumber.length < 10) {
      setErrorMessage('Enter a valid 10-digit mobile number.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      if (result.simulatedCode) setSimulatedCode(result.simulatedCode);
      setOtpLength(result.otpLength || 6);
      setOtpCode('');
      setStep('OTP');
      setCooldown(60);
    } else {
      setErrorMessage(extractError(result.error, 'Unable to send OTP. Please try again.'));
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      if (result.simulatedCode) setSimulatedCode(result.simulatedCode);
      setOtpLength(result.otpLength || 6);
      setOtpCode('');
      setCooldown(60);
    } else {
      setErrorMessage(extractError(result.error, 'Unable to resend OTP.'));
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
      setErrorMessage(extractError(result.error, 'Incorrect OTP. Please try again.'));
      setOtpCode('');
    }
  };

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title={step === 'PHONE' ? 'Log in or sign up' : 'Enter OTP'}
      subtitle={
        step === 'PHONE'
          ? 'Enter your mobile number to continue'
          : `Sent to +91 ${phoneNumber.slice(0, 5)} ${phoneNumber.slice(5)}`
      }
      maxWidthClass="sm:max-w-sm"
    >
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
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
            Continue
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
            Verify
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
