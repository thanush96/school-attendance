'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, X } from 'lucide-react';

interface QRScannerProps {
  onScan: (roomCode: string) => void;
  triggerRef?: { current: (() => void) | null };
}

export function QRScanner({ onScan, triggerRef }: QRScannerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const scannerRef = useRef<unknown>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      const scanner = scannerRef.current as { isScanning?: boolean; stop?: () => Promise<void> } | null;
      if (scanner?.isScanning) {
        scanner.stop?.().catch(() => {});
      }
    };
  }, []);

  // Start scanner after the div is rendered
  const initScanner = useCallback(async () => {
    if (!ready) return;

    try {
      // First request camera permission explicitly
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      // Stop the test stream immediately
      stream.getTracks().forEach(track => track.stop());

      // Now start html5-qrcode
      const { Html5Qrcode } = await import('html5-qrcode');
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          let roomCode = decodedText;
          try {
            const url = new URL(decodedText);
            const room = url.searchParams.get('room');
            if (room) roomCode = room;
          } catch {
            // Not a URL, use as-is
          }
          scanner.stop().then(() => {
            setIsOpen(false);
            setReady(false);
            onScan(roomCode);
          });
        },
        () => {}
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('NotAllowedError') || message.includes('Permission')) {
        setError('Camera permission denied. Tap the "aA" in Safari address bar > Website Settings > Camera > Allow');
      } else if (message.includes('NotFoundError')) {
        setError('No camera found on this device.');
      } else {
        setError('Camera error: ' + message);
      }
      setIsOpen(false);
      setReady(false);
    }
  }, [ready, onScan]);

  useEffect(() => {
    if (ready) {
      const timer = window.setTimeout(() => { void initScanner(); }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [ready, initScanner]);

  const handleOpen = useCallback(() => {
    setError('');
    setIsOpen(true);
    // Small delay to let the div render first
    setTimeout(() => setReady(true), 100);
  }, []);

  useEffect(() => {
    if (!triggerRef) return;
    triggerRef.current = handleOpen;
    return () => {
      triggerRef.current = null;
    };
  }, [handleOpen, triggerRef]);

  const stopScanner = () => {
    const scanner = scannerRef.current as { isScanning?: boolean; stop?: () => Promise<void> } | null;
    if (scanner?.isScanning) {
      scanner.stop?.().catch(() => {});
    }
    scannerRef.current = null;
    setIsOpen(false);
    setReady(false);
  };

  if (isOpen) {
    return (
      <div className="fixed inset-0 z-50 bg-black">
        <div className="relative h-full">
          <button
            onClick={stopScanner}
            className="absolute top-4 right-4 z-10 p-2 bg-white/80 rounded-full"
          >
            <X size={24} />
          </button>
          <div className="flex items-center justify-center h-full">
            <div id="qr-reader" className="w-full max-w-sm" />
            {!ready && (
              <p className="absolute text-white text-sm">Starting camera...</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={handleOpen}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-500 py-3.5 text-base font-semibold text-white shadow-[0_8px_28px_rgba(37,99,235,0.22)] transition-opacity active:opacity-90"
      >
        <Camera size={22} />
        Scan QR Code
      </button>
      {error && <p className="mt-2 text-center text-sm text-rose-300">{error}</p>}
    </div>
  );
}
