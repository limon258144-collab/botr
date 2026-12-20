import { useCallback, useEffect, useRef, useState } from 'react';

export function useScreenShare() {
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenMode, setScreenMode] = useState<'display' | 'dom' | null>(null);
  const [screenError, setScreenError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<'display' | 'dom' | null>(null);
  const domFrameRef = useRef<{ base64: string; mimeType: 'image/jpeg' } | null>(null);
  const domTimerRef = useRef<number | null>(null);

  const renderTerminalSvgFrame = useCallback(async (): Promise<{
    base64: string;
    mimeType: 'image/jpeg';
  } | null> => {
    try {
      const svg = document.getElementById('tl-terminal-chart-svg');
      if (!svg) return null;
      const cloned = svg.cloneNode(true) as SVGSVGElement;
      if (!cloned.getAttribute('xmlns')) {
        cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      cloned.setAttribute('width', '560');
      cloned.setAttribute('height', '240');
      const serialized = new XMLSerializer().serializeToString(cloned);
      const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);

      return await new Promise((resolve) => {
        let settled = false;
        const t = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 180);

        const img = new Image();
        img.onload = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(t);
          try {
            let canvas = canvasRef.current;
            if (!canvas) {
              canvas = document.createElement('canvas');
              canvasRef.current = canvas;
            }
            canvas.width = 560;
            canvas.height = 240;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.fillStyle = '#0c1324';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.58);
            const idx = dataUrl.indexOf(',');
            resolve(
              idx !== -1 ? { base64: dataUrl.slice(idx + 1), mimeType: 'image/jpeg' } : null
            );
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(t);
            resolve(null);
          }
        };
        img.src = svgUrl;
      });
    } catch {
      return null;
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    if (domTimerRef.current !== null) {
      window.clearInterval(domTimerRef.current);
      domTimerRef.current = null;
    }
    domFrameRef.current = null;
    modeRef.current = null;
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((tr) => {
        try {
          tr.onended = null;
          tr.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // Ignore cleanup errors
      }
      videoRef.current = null;
    }
    setScreenMode(null);
    setScreenSharing(false);
  }, []);

  const activateDomChartWatch = useCallback(async (): Promise<boolean> => {
    modeRef.current = 'dom';
    setScreenMode('dom');
    setScreenError(null);
    setScreenSharing(true);
    const first = await renderTerminalSvgFrame();
    if (first && modeRef.current === 'dom') {
      domFrameRef.current = first;
    }
    if (domTimerRef.current !== null) {
      window.clearInterval(domTimerRef.current);
    }
    domTimerRef.current = window.setInterval(() => {
      if (modeRef.current !== 'dom') return;
      renderTerminalSvgFrame().then((frame) => {
        if (frame && modeRef.current === 'dom') {
          domFrameRef.current = frame;
        }
      });
    }, 1400);
    return true;
  }, [renderTerminalSvgFrame]);

  const startScreenShare = useCallback(async (): Promise<boolean> => {
    if (screenSharing && (streamRef.current || modeRef.current === 'dom')) {
      return true;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      return activateDomChartWatch();
    }

    setScreenError(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 5, max: 12 }
        },
        audio: false
      });

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        return activateDomChartWatch();
      }

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play().catch(() => {});

      streamRef.current = stream;
      videoRef.current = video;
      modeRef.current = 'display';
      setScreenMode('display');
      setScreenSharing(true);

      videoTrack.onended = () => {
        stopScreenShare();
      };
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (name === 'NotSupportedError' || name === 'TypeError' || /not supported|not implemented|getDisplayMedia/i.test(msg)) {
        return activateDomChartWatch();
      }
      if (/cancel|abort|notallowed|permission|denied/i.test(msg)) {
        setScreenError('স্ক্রিন শেয়ারের অনুমতি দেওয়া হয়নি।');
      } else {
        return activateDomChartWatch();
      }
      return false;
    }
  }, [screenSharing, stopScreenShare, activateDomChartWatch]);

  const captureScreenFrame = useCallback((): {
    base64: string;
    mimeType: 'image/jpeg';
  } | null => {
    if (modeRef.current === 'dom') {
      renderTerminalSvgFrame().then((frame) => {
        if (frame && modeRef.current === 'dom') {
          domFrameRef.current = frame;
        }
      });
      return domFrameRef.current;
    }

    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    try {
      const maxWidth = 560;
      const scale = Math.min(1, maxWidth / video.videoWidth);
      const outW = Math.max(320, Math.round(video.videoWidth * scale));
      const outH = Math.max(180, Math.round(video.videoHeight * scale));

      let canvas = canvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvasRef.current = canvas;
      }
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.drawImage(video, 0, 0, outW, outH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.58);
      const idx = dataUrl.indexOf(',');
      if (idx === -1) return null;
      return { base64: dataUrl.slice(idx + 1), mimeType: 'image/jpeg' };
    } catch {
      return null;
    }
  }, [renderTerminalSvgFrame]);

  useEffect(() => {
    return () => {
      stopScreenShare();
    };
  }, [stopScreenShare]);

  return {
    screenSharing,
    screenMode,
    screenError,
    startScreenShare,
    stopScreenShare,
    captureScreenFrame
  };
}
