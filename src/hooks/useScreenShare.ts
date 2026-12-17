import { useCallback, useEffect, useRef, useState } from 'react';

export function useScreenShare() {
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopScreenShare = useCallback(() => {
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
    setScreenSharing(false);
  }, []);

  const startScreenShare = useCallback(async (): Promise<boolean> => {
    if (screenSharing && streamRef.current) {
      return true;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setScreenError('এই ব্রাউজারে স্ক্রিন শেয়ার সাপোর্ট করে না।');
      return false;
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
        setScreenError('স্ক্রিন ভিডিও পাওয়া যায়নি।');
        return false;
      }

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play().catch(() => {});

      streamRef.current = stream;
      videoRef.current = video;
      setScreenSharing(true);

      videoTrack.onended = () => {
        stopScreenShare();
      };
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel|abort|notallowed|permission|denied/i.test(msg)) {
        setScreenError('স্ক্রিন শেয়ারের অনুমতি দেওয়া হয়নি।');
      } else {
        setScreenError('স্ক্রিন শেয়ার চালু করা যায়নি।');
      }
      return false;
    }
  }, [screenSharing, stopScreenShare]);

  const captureScreenFrame = useCallback((): {
    base64: string;
    mimeType: 'image/jpeg';
  } | null => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    try {
      const maxWidth = 960;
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
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const idx = dataUrl.indexOf(',');
      if (idx === -1) return null;
      return { base64: dataUrl.slice(idx + 1), mimeType: 'image/jpeg' };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopScreenShare();
    };
  }, [stopScreenShare]);

  return {
    screenSharing,
    screenError,
    startScreenShare,
    stopScreenShare,
    captureScreenFrame
  };
}
