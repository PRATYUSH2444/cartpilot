import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, Trash2, Check, Loader2, AlertCircle } from 'lucide-react';
import { BottomSheet, Button } from '../ui';

interface AvatarModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentAvatarUrl?: string;
  userName: string;
  userInitial: string;
  onSaveAvatar: (newAvatarUrl: string) => Promise<boolean>;
}

const PRESET_AVATARS = [
  {
    id: 'chef',
    label: 'Avatar 1',
    url: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=400&auto=format&fit=crop&q=80',
  },
  {
    id: 'farmer',
    label: 'Avatar 2',
    url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&auto=format&fit=crop&q=80',
  },
  {
    id: 'shopper',
    label: 'Avatar 3',
    url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80',
  },
  {
    id: 'gourmet',
    label: 'Avatar 4',
    url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
  },
  {
    id: 'wellness',
    label: 'Avatar 5',
    url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
  },
  {
    id: 'vip',
    label: 'Avatar 6',
    url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80',
  },
];

export const AvatarModal: React.FC<AvatarModalProps> = ({
  isOpen,
  onClose,
  currentAvatarUrl = '',
  userName,
  userInitial,
  onSaveAvatar,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string>(currentAvatarUrl);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLiveCameraActive, setIsLiveCameraActive] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsLiveCameraActive(false);
  };

  useEffect(() => {
    if (isOpen) {
      setPreviewUrl(currentAvatarUrl || '');
      setErrorMessage(null);
      setIsLiveCameraActive(false);
    } else {
      stopLiveCamera();
    }
  }, [isOpen, currentAvatarUrl]);

  const handleStartLiveCamera = async () => {
    setErrorMessage(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });

      streamRef.current = stream;
      setIsLiveCameraActive(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);
    } catch {
      cameraInputRef.current?.click();
    }
  };

  const handleCaptureFromWebcam = () => {
    if (!videoRef.current) return;
    try {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      const size = 360;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const minDim = Math.min(video.videoWidth || 640, video.videoHeight || 640);
      const startX = ((video.videoWidth || 640) - minDim) / 2;
      const startY = ((video.videoHeight || 640) - minDim) / 2;

      ctx.drawImage(video, startX, startY, minDim, minDim, 0, 0, size, size);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      setPreviewUrl(dataUrl);
      stopLiveCamera();
    } catch {
      setErrorMessage('Could not capture photo. Try choosing an image instead.');
      stopLiveCamera();
    }
  };

  const compressAndProcessFile = (file: File) => {
    setIsProcessing(true);
    setErrorMessage(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const size = 360;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setPreviewUrl(e.target?.result as string);
            setIsProcessing(false);
            return;
          }

          const minDim = Math.min(img.width, img.height);
          const startX = (img.width - minDim) / 2;
          const startY = (img.height - minDim) / 2;

          ctx.drawImage(img, startX, startY, minDim, minDim, 0, 0, size, size);
          setPreviewUrl(canvas.toDataURL('image/jpeg', 0.85));
        } catch {
          setPreviewUrl(e.target?.result as string);
        } finally {
          setIsProcessing(false);
        }
      };
      img.onerror = () => {
        setIsProcessing(false);
        setErrorMessage('Could not read that image. Try another file.');
      };
      img.src = e.target?.result as string;
    };
    reader.onerror = () => {
      setIsProcessing(false);
      setErrorMessage('Could not read image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please choose a JPEG, PNG, or WebP image.');
      return;
    }
    compressAndProcessFile(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const ok = await onSaveAvatar(previewUrl);
      if (ok) {
        onClose();
      } else {
        setErrorMessage("Couldn't save your photo right now. Please try again.");
      }
    } catch {
      setErrorMessage("Couldn't connect right now. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      open={isOpen}
      onClose={() => {
        stopLiveCamera();
        onClose();
      }}
      title="Profile photo"
      subtitle="Upload, capture, or pick an avatar"
      maxWidthClass="sm:max-w-md"
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button
            variant="secondary"
            disabled={isSaving}
            onClick={() => {
              stopLiveCamera();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving || isProcessing}>
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Save photo</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {errorMessage && (
          <div className="p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-col items-center justify-center">
          {isLiveCameraActive ? (
            <div className="relative w-40 h-40 rounded-full overflow-hidden border-2 border-[--brand] bg-black flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
              <Button size="sm" onClick={handleCaptureFromWebcam} className="absolute bottom-2.5">
                <Camera className="w-3.5 h-3.5" />
                Capture
              </Button>
            </div>
          ) : (
            <div className="relative">
              <div className="w-28 h-28 rounded-full border border-[--line] p-1 bg-[--bg] flex items-center justify-center overflow-hidden">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={userName}
                    className="w-full h-full rounded-full object-cover"
                    onError={() => setPreviewUrl('')}
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-[--surface-2] text-[--ink] font-bold text-3xl flex items-center justify-center">
                    {userInitial}
                  </div>
                )}

                {isProcessing && (
                  <div className="absolute inset-0 bg-black/60 rounded-full flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[--brand]" />
                  </div>
                )}
              </div>

              {previewUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl('');
                    stopLiveCamera();
                  }}
                  className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-[--danger] text-white border-2 border-[--surface] flex items-center justify-center cursor-pointer"
                  aria-label="Remove photo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {userName && <p className="mt-2.5 text-sm font-semibold text-[--ink]">{userName}</p>}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="secondary" onClick={handleStartLiveCamera}>
            <Camera className="w-4 h-4 text-[--brand]" />
            <span>Take photo</span>
          </Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-4 h-4 text-[--brand]" />
            <span>Upload file</span>
          </Button>

          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
          <input
            type="file"
            ref={cameraInputRef}
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        <div className="space-y-2.5">
          <span className="text-xs font-semibold text-[--ink-2] block">Or choose an avatar</span>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {PRESET_AVATARS.map((preset) => {
              const isSelected = previewUrl === preset.url;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    stopLiveCamera();
                    setPreviewUrl(preset.url);
                  }}
                  className={`relative rounded-[--r-md] overflow-hidden aspect-square border-2 transition-colors cursor-pointer ${
                    isSelected ? 'border-[--brand]' : 'border-[--line] hover:border-[--mut]'
                  }`}
                  title={preset.label}
                >
                  <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                  {isSelected && (
                    <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                      <Check className="w-4 h-4 text-white" />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
