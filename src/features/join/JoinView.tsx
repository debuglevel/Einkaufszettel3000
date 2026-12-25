/**
 * Join view (SPEC §7, joiner side): rendered when the app is opened with a
 * `#/join/<base64url(payload)>` link. Purely presentational — the state machine
 * lives in `useJoin`.
 */

import { useState } from 'react'
import type { ReactElement } from 'react'
import styles from './join.module.css'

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
      <section className={styles.joinSection} aria-label="Einladung">
        <h2 className={styles.joinTitle}>Einladung</h2>
        <p className={styles.joinError} role="alert">Dieser Einladungslink ist ungültig.</p>
        <button type="button" className={styles.joinFinish} onClick={props.onFinish}>Weiter zur App</button>
      </section>
    )
  }

  if (props.expired) {
    return (
      <section className={styles.joinSection} aria-label="Einladung">
        <h2 className={styles.joinTitle}>Einladung</h2>
        <p className={styles.joinError} role="alert">Dieser Einladungslink ist abgelaufen.</p>
        <button type="button" className={styles.joinFinish} onClick={props.onFinish}>Weiter zur App</button>
      </section>
    )
  }

  if (props.phase === 'joined') {
    return (
      <section className={styles.joinSection} aria-label="Einladung">
        <div className={styles.joinSuccess}>
          <h2 className={styles.joinTitle}>Du bist der Gruppe beigetreten.</h2>
          {props.groupName !== null && <p className={styles.joinHint}>{`Gruppe: ${props.groupName}`}</p>}
        </div>
        <button type="button" className={styles.joinFinish} onClick={props.onFinish}>Weiter zur App</button>
      </section>
    )
  }

  if (props.phase === 'pending') {
    return (
      <section className={styles.joinSection} aria-label="Einladung">
        <div className={styles.joinPending}>
          <h2 className={styles.joinTitle}>Warte auf Bestätigung</h2>
          {props.confirmationCode !== null && (
            <p className={styles.joinCode}>{`Bestätigungscode: ${props.confirmationCode}`}</p>
          )}
          <p className={styles.joinHint}>
            Warte auf Bestätigung. Das Gerät, das dich eingeladen hat, muss die App einmal öffnen.
          </p>
        </div>
        <button type="button" className={styles.joinFinish} onClick={props.onFinish}>Abbrechen und zur App</button>
      </section>
    )
  }

  return (
    <section className={styles.joinSection} aria-label="Einladung">
      <h2 className={styles.joinTitle}>Gruppe beitreten</h2>
      {props.phase === 'error' && props.errorMessage !== null && (
        <p className={styles.joinError} role="alert">{props.errorMessage}</p>
      )}
      {props.kind === 'person' && (
        <label className={styles.joinField}>
          <span className={styles.joinLabel}>Dein Name</span>
          <input
            className={styles.joinInput}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
          />
        </label>
      )}
      <label className={styles.joinField}>
        <span className={styles.joinLabel}>Gerätename</span>
        <input
          className={styles.joinInput}
          value={deviceName}
          onChange={(event) => setDeviceName(event.target.value)}
          placeholder="z. B. Smartphone"
        />
      </label>
      <button
        type="button"
        className={styles.joinSubmit}
        disabled={submitting}
        onClick={() => props.onSubmit({ name, deviceName })}
      >
        {submitting ? 'Sende …' : 'Beitritt anfragen'}
      </button>
    </section>
  )
}
