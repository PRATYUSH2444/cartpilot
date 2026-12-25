import React, { useState } from 'react';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { toFriendlyError } from '../../utils/friendlyError';
import { getShopperDisplayName } from '../../utils/shopperDisplay';
import { BottomSheet, Button, Input } from '../ui';

interface WelcomeSheetProps {
  isOpen: boolean;
  onComplete: () => void;
  userId?: string;
}

export const WelcomeSheet: React.FC<WelcomeSheetProps> = ({ isOpen, onComplete, userId }) => {
  const { user, token, authFetch, setUserProfile } = useAuth();
  const [nameInput, setNameInput] = useState(() => getShopperDisplayName(user?.name) || '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const markDismissed = () => {
    try {
      const key = userId ? `cartpilot_welcome_${userId}` : 'cartpilot_welcome_guest';
      localStorage.setItem(key, 'true');
    } catch {
      // Ignore storage errors
    }
    onComplete();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) {
      onComplete();
      return;
    }
    const trimmed = nameInput.trim();
    if (!trimmed) {
      markDismissed();
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const res = await authFetch(`${API_BASE}/users/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (res.ok && data.success && setUserProfile) {
        setUserProfile({
          ...user,
          ...(data.data || {}),
          name: data.data?.name || trimmed,
        });
        markDismissed();
      } else {
        setError(toFriendlyError(data, "Couldn't save your name right now. Please try again."));
      }
    } catch {
      setError(toFriendlyError('Network error'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      open={Boolean(isOpen && token && user)}
      onClose={markDismissed}
      title="What should we call you?"
      subtitle="Add your name for delivery labels and order updates."
    >
      <form onSubmit={handleSave} className="space-y-4">
        <Input
          id="welcome-name-input"
          label="Your name"
          type="text"
          value={nameInput}
          onChange={(e) => {
            setNameInput(e.target.value);
            if (error) setError(null);
          }}
          placeholder="e.g. Pratyush"
          error={error}
          autoFocus
        />

        <div className="flex items-center gap-2.5 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={markDismissed}
            className="flex-1"
            aria-label="Skip introduction"
          >
            Skip
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSaving}
            disabled={!nameInput.trim()}
            className="flex-1"
          >
            Save
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
};
