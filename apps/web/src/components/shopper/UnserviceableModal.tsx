import React from 'react';
import { MapPinOff } from 'lucide-react';
import { BottomSheet, Button } from '../ui';

interface UnserviceableModalProps {
  isOpen: boolean;
  onClose: () => void;
  locality?: string;
}

export const UnserviceableModal: React.FC<UnserviceableModalProps> = ({
  isOpen,
  onClose,
  locality,
}) => {
  return (
    <BottomSheet open={isOpen} onClose={onClose} maxWidthClass="sm:max-w-sm" zIndexClass="z-[1150]">
      <div className="py-4 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-[--brand-soft] text-[--brand] flex items-center justify-center">
          <MapPinOff className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[--ink]">We&apos;ll be back soon</h2>
          <p className="text-sm text-[--mut] max-w-xs mx-auto leading-relaxed">
            Currently we are not delivering to this area
            {locality ? ` (${locality})` : ''}.
          </p>
        </div>
        <Button onClick={onClose} fullWidth className="w-full">
          Change location
        </Button>
      </div>
    </BottomSheet>
  );
};
