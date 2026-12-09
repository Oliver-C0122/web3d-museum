import { useEffect, useMemo } from 'react';
import { useExhibitionStore, type QualityTier } from '../stores/useExhibitionStore';

export interface DeviceProfile {
  tier: QualityTier;
  isMobile: boolean;
  isWeChat: boolean;
  dpr: [number, number];
  maxAnisotropy: number;
  enableVitrineGlass: boolean;
}

function detectInitialProfile(): Omit<DeviceProfile, 'tier'> & { detectedTier: QualityTier } {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      detectedTier: 'high',
      isMobile: false,
      isWeChat: false,
      dpr: [1, 2],
      maxAnisotropy: 8,
      enableVitrineGlass: true,
    };
  }

  const ua = navigator.userAgent || '';
  const isWeChat = /MicroMessenger/i.test(ua);
  const isMobile = /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua) || window.innerWidth < 768;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;

  let detectedTier: QualityTier = 'high';
  if (isMobile) {
    detectedTier = cores <= 4 || mem <= 4 || isWeChat ? 'low' : 'medium';
  } else if (cores <= 4 || mem <= 4) {
    detectedTier = 'medium';
  }

  return {
    detectedTier,
    isMobile,
    isWeChat,
    dpr: detectedTier === 'low' ? [1, 1.5] : [1, 2],
    maxAnisotropy: detectedTier === 'low' ? 2 : detectedTier === 'medium' ? 4 : 8,
    enableVitrineGlass: detectedTier !== 'low',
  };
}

export function useDeviceTier(): DeviceProfile {
  const qualityTier = useExhibitionStore((s) => s.qualityTier);
  const setQualityTier = useExhibitionStore((s) => s.setQualityTier);

  const base = useMemo(() => detectInitialProfile(), []);

  useEffect(() => {
    setQualityTier(base.detectedTier);
  }, [base.detectedTier, setQualityTier]);

  return useMemo<DeviceProfile>(() => {
    const dpr: [number, number] = qualityTier === 'low' ? [1, 1.5] : [1, 2];
    const maxAnisotropy = qualityTier === 'low' ? 2 : qualityTier === 'medium' ? 4 : 8;
    return {
      tier: qualityTier,
      isMobile: base.isMobile,
      isWeChat: base.isWeChat,
      dpr,
      maxAnisotropy,
      enableVitrineGlass: qualityTier !== 'low',
    };
  }, [qualityTier, base.isMobile, base.isWeChat]);
}
