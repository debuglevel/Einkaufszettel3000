import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'

export interface QrScannerViewProps {
  title: string
  hint: string
  /** Called once with the decoded QR content; the stream stops afterwards. */
  onResult(text: string): void
  /** Called when the camera is denied, unavailable or scanning is unsupported. */
  onError(message: string): void
}

/** Minimal structural type for the BarcodeDetector API (not in the DOM lib yet). */
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>
}

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

function getBarcodeDetectorConstructor(): BarcodeDetectorConstructor | null {
  const candidate = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
  return candidate ?? null
}

/**
 * Camera QR scanner (user feedback): uses the platform BarcodeDetector API when
 * available; browsers without it show a hint and the manual link entry is used
 * instead (no extra dependency per project rules).
 */
export default function QrScannerView(props: QrScannerViewProps): ReactElement {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const stoppedRef = useRef(false)

  useEffect(() => {
    const Detector = getBarcodeDetectorConstructor()
    if (Detector === null) {
      props.onError('Dieser Browser unterstützt kein Kamera-Scannen — bitte den Link einfügen.')
      return
    }
    let stream: MediaStream | null = null
    let interval: ReturnType<typeof setInterval> | null = null
    const detector = new Detector({ formats: ['qr_code'] })

    const stop = (): void => {
      stoppedRef.current = true
      if (interval !== null) clearInterval(interval)
      stream?.getTracks().forEach((track) => track.stop())
    }

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (stoppedRef.current) {
          stop()
          return
        }
        const video = videoRef.current
        if (video === null) return
        video.srcObject = stream
        await video.play().catch(() => {})
        interval = setInterval(() => {
          void detector.detect(video).then((results) => {
            if (stoppedRef.current) return
            const first = results[0]
            if (first !== undefined && first.rawValue !== '') {
              stop()
              props.onResult(first.rawValue)
            }
          }).catch(() => {})
        }, 250)
      } catch (cause) {
        stoppedRef.current = true
        props.onError(cause instanceof DOMException && cause.name === 'NotAllowedError'
          ? 'Kamera-Zugriff wurde verweigert.'
          : 'Kamera nicht verfügbar.')
      }
    })()

    return stop
  }, [props.onResult, props.onError])

  const Detector = getBarcodeDetectorConstructor()

  if (Detector === null) {
    return (
      <div className="card p-4" data-testid="qr-scanner">
        <h2 className="text-base font-bold">{props.title}</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Dieser Browser unterstützt kein Kamera-Scannen. Bitte den Einladungslink unten einfügen.
        </p>
      </div>
    )
  }

  return (
    <div className="card p-4" data-testid="qr-scanner">
      <h2 className="text-base font-bold">{props.title}</h2>
      <p className="mt-1 text-sm text-ink-muted">{props.hint}</p>
      <video
        ref={videoRef}
        className="mt-2 aspect-video w-full rounded-xl bg-ink/10 object-cover"
        playsInline
        muted
      />
    </div>
  )
}
