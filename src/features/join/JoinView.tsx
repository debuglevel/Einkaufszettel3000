/**
 * Join view (SPEC §7, joiner side): rendered when the app is opened with a
 * `#/join/<base64url(payload)>` link. Purely presentational — the state machine
 * lives in `useJoin`.
 */

import { useState } from 'react'
import type { ReactElement } from 'react'

export type JoinPhase = 'form' | 'submitting' | 'pending' | 'joined' | 'error'

export interface JoinViewProps {
  payloadValid: boolean
  expired: boolean
  kind: 'device' | 'person' | null
  phase: JoinPhase
  errorMessage: string | null
  confirmationCode: string | null
  groupName: string | null
  onSubmit(input: { name: string; deviceName: string }): void
  onFinish(): void
}

export default function JoinView(props: JoinViewProps): ReactElement {
  const [name, setName] = useState('')
  const [deviceName, setDeviceName] = useState('')
  const submitting = props.phase === 'submitting'

  if (!props.payloadValid) {
    return (
      <section className="flex flex-col gap-4 py-8" aria-label="Einladung">
        <h2 className="text-xl font-bold">Einladung</h2>
        <p className="font-semibold text-danger" role="alert">Dieser Einladungslink ist ungültig.</p>
        <button type="button" className="btn btn-primary" onClick={props.onFinish}>Weiter zur App</button>
      </section>
    )
  }

  if (props.expired) {
    return (
      <section className="flex flex-col gap-4 py-8" aria-label="Einladung">
        <h2 className="text-xl font-bold">Einladung</h2>
        <p className="font-semibold text-danger" role="alert">Dieser Einladungslink ist abgelaufen.</p>
        <button type="button" className="btn btn-primary" onClick={props.onFinish}>Weiter zur App</button>
      </section>
    )
  }

  if (props.phase === 'joined') {
    return (
      <section className="flex flex-col gap-4 py-8" aria-label="Einladung">
        <div className="card p-6 text-center">
          <p aria-hidden="true" className="text-4xl">🎉</p>
          <h2 className="mt-2 text-xl font-bold">Du bist der Gruppe beigetreten.</h2>
          {props.groupName !== null && <p className="mt-1 text-sm text-ink-muted">{`Gruppe: ${props.groupName}`}</p>}
        </div>
        <button type="button" className="btn btn-primary" onClick={props.onFinish}>Weiter zur App</button>
      </section>
    )
  }

  if (props.phase === 'pending') {
    return (
      <section className="flex flex-col gap-4 py-8" aria-label="Einladung">
        <div className="card p-6 text-center">
          <h2 className="text-xl font-bold">Warte auf Bestätigung</h2>
          {props.confirmationCode !== null && (
            <>
              <p className="mt-2 text-sm text-ink-muted">Bestätigungscode</p>
              <p className="text-3xl font-bold tracking-[0.3em] text-primary">{props.confirmationCode}</p>
            </>
          )}
          <p className="mt-2 text-sm text-ink-muted">
            Warte auf Bestätigung. Das Gerät, das dich eingeladen hat, muss die App einmal öffnen.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={props.onFinish}>Abbrechen und zur App</button>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-4 py-8" aria-label="Einladung">
      <h2 className="text-xl font-bold">Gruppe beitreten</h2>
      {props.phase === 'error' && props.errorMessage !== null && (
        <p className="font-semibold text-danger" role="alert">{props.errorMessage}</p>
      )}
      {props.kind === 'person' && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Dein Name</span>
          <input
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
          />
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Gerätename</span>
        <input
          className="field"
          value={deviceName}
          onChange={(event) => setDeviceName(event.target.value)}
          placeholder="z. B. Smartphone"
        />
      </label>
      <button
        type="button"
        className="btn btn-primary"
        disabled={submitting}
        onClick={() => props.onSubmit({ name, deviceName })}
      >
        {submitting ? 'Sende …' : 'Beitritt anfragen'}
      </button>
    </section>
  )
}
