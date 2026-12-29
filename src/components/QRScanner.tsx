'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, X } from 'lucide-react';

interface QRScannerProps {
  onScan: (roomCode: string) => void;
  triggerRef?: { current: (() => void) | null };
  hideTrigger?: boolean;
}

type Html5QrcodeInstance = import('html5-qrcode').Html5Qrcode;

let scannerQueue: Promise<void> = Promise.resolve();
let activeScannerOwner: symbol | null = null;
let activeScanner: Html5QrcodeInstance | null = null;

function enqueueScannerTask(task: () => Promise<void>) {
  const operation = scannerQueue.then(task, task);
  scannerQueue = operation.catch((error: unknown) => {
    console.error('QR scanner cleanup failed:', error);
  });
  return scannerQueue;
}

async function stopAndReleaseScanner(
  scanner: Html5QrcodeInstance | null,
  owner: symbol,
  container: HTMLDivElement | null
) {
  const streams = new Set<MediaStream>();
  const mediaElements = Array.from(container?.querySelectorAll<HTMLMediaElement>('video, audio') ?? []);
  for (const element of mediaElements) {
    if (element.srcObject instanceof MediaStream) streams.add(element.srcObject);
  }

  if (scanner && activeScanner === scanner) {
    try {
      if (scanner.isScanning) await scanner.stop();
    } catch (error) {
      console.error('Unable to stop QR scanner:', error);
    }

    try {
      await scanner.clear();
    } catch (error) {
      console.error('Unable to clear QR scanner:', error);
    }
    activeScanner = null;
  }

  for (const stream of streams) {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch (error) {
        console.error('Unable to stop QR camera track:', error);
      }
    }
  }
  for (const element of mediaElements) element.srcObject = null;
  container?.replaceChildren();
  if (activeScannerOwner === owner) activeScannerOwner = null;
}

export function QRScanner({ onScan, triggerRef, hideTrigger = false }: QRScannerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState('');
  const scannerRef = useRef<Html5QrcodeInstance | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const ownerRef = useRef(Symbol('qr-scanner'));
  const onScanRef = useRef(onScan);
  const scanHandledRef = useRef(false);
  const stopRequestedRef = useRef(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const owner = ownerRef.current;
    const container = containerRef.current;

    void enqueueScannerTask(async () => {
      if (cancelled) return;
      if (activeScannerOwner && activeScannerOwner !== owner) {
        setError('Another camera scanner is already active. Close it before scanning again.');
        setIsOpen(false);
        return;
      }

      activeScannerOwner = owner;
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) {
          await stopAndReleaseScanner(null, owner, container);
          return;
        }

        const scanner = new Html5Qrcode('qr-reader');
        scannerRef.current = scanner;
        activeScanner = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          (decodedText) => {
            if (scanHandledRef.current) return;
            scanHandledRef.current = true;
            let roomCode = decodedText;
            try {
              const url = new URL(decodedText);
              const room = url.searchParams.get('room');
              if (room) roomCode = room;
            } catch {
              // Not a URL, use as-is.
            }

            void enqueueScannerTask(async () => {
              await stopAndReleaseScanner(scanner, owner, container);
              if (scannerRef.current === scanner) scannerRef.current = null;
              if (cancelled || stopRequestedRef.current) return;
              stopRequestedRef.current = true;
              setCameraReady(false);
              setIsOpen(false);
              onScanRef.current(roomCode);
            });
          },
          () => {}
        );

        if (cancelled) {
          await stopAndReleaseScanner(scanner, owner, container);
          if (scannerRef.current === scanner) scannerRef.current = null;
        } else {
          setCameraReady(true);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await stopAndReleaseScanner(scannerRef.current, owner, container);
        scannerRef.current = null;
        if (!cancelled) {
          if (message.includes('NotAllowedError') || message.includes('Permission')) {
            setError('Camera permission denied. Tap the "aA" in Safari address bar > Website Settings > Camera > Allow');
          } else if (message.includes('NotFoundError')) {
            setError('No camera found on this device.');
          } else {
            setError('Camera error: ' + message);
          }
          setIsOpen(false);
        }
      }
    });

    return () => {
      cancelled = true;
      stopRequestedRef.current = true;
      void enqueueScannerTask(async () => {
        const scanner = scannerRef.current;
        await stopAndReleaseScanner(scanner, owner, container);
        if (scannerRef.current === scanner) scannerRef.current = null;
      });
    };
  }, [isOpen]);

  const handleOpen = useCallback(() => {
    setError('');
    setCameraReady(false);
    scanHandledRef.current = false;
    stopRequestedRef.current = false;
    setIsOpen(true);
  }, []);

  useEffect(() => {
    if (!triggerRef) return;
    triggerRef.current = handleOpen;
    return () => {
      triggerRef.current = null;
    };
  }, [handleOpen, triggerRef]);

  const stopScanner = () => {
    stopRequestedRef.current = true;
    setCameraReady(false);
    setIsOpen(false);
  };

  if (isOpen) {
    return (
      <div className="fixed inset-0 z-50 h-dvh w-screen overflow-hidden bg-black">
        <div className="relative h-full w-full">
          <div className="absolute inset-0 z-0 flex items-center justify-center">
            <div id="qr-reader" ref={containerRef} className="w-full max-w-sm" />
            {!cameraReady && (
              <p className="absolute z-10 text-sm text-white">Starting camera...</p>
            )}
          </div>
          <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between pt-[calc(env(safe-area-inset-top)+0.75rem)] px-4 pb-3">
            <h2 className="text-sm font-semibold text-white">Scan QR Code</h2>
            <button
              type="button"
              onClick={stopScanner}
              aria-label="Close QR scanner"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-full border border-white/20 bg-slate-950/75 px-4 text-white backdrop-blur-sm"
            >
              <X size={20} aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hideTrigger && !error) return null;

  return (
    <div>
      {!hideTrigger && (
        <button
          onClick={handleOpen}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-500 py-3.5 text-base font-semibold text-white shadow-[0_8px_28px_rgba(37,99,235,0.22)] transition-opacity active:opacity-90"
        >
          <Camera size={22} />
          Scan QR Code
        </button>
      )}
      {error && <p className="mt-2 text-center text-sm text-rose-300">{error}</p>}
    </div>
  );
}
