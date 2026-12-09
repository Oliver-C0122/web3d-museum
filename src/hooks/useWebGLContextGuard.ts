import { useCallback } from 'react';
import { useExhibitionStore } from '../stores/useExhibitionStore';

/**
 * Attaches webglcontextlost / webglcontextrestored lifecycle listeners to the R3F canvas.
 * Prevents default crash handling, automatically steps down quality tier on recovery,
 * and toggles the friendly WebGLFallback overlay.
 */
export function useWebGLContextGuard() {
  const setContextLost = useExhibitionStore((s) => s.setContextLost);
  const setQualityTier = useExhibitionStore((s) => s.setQualityTier);

  return useCallback(
    (canvas: HTMLCanvasElement) => {
      const handleLost = (event: Event) => {
        event.preventDefault();
        setContextLost(true);
        // Downgrade quality tier automatically for safe recovery on memory-constrained mobile GPUs
        setQualityTier('low');
      };

      const handleRestored = () => {
        setContextLost(false);
      };

      canvas.addEventListener('webglcontextlost', handleLost, false);
      canvas.addEventListener('webglcontextrestored', handleRestored, false);

      return () => {
        canvas.removeEventListener('webglcontextlost', handleLost);
        canvas.removeEventListener('webglcontextrestored', handleRestored);
      };
    },
    [setContextLost, setQualityTier]
  );
}
