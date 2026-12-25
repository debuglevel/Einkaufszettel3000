/**
 * Join screen: wires `useJoin` (state machine) into `JoinView`
 * (presentation). Finishing clears the `#/join/…` fragment so the app
 * switches back to the normal tabs.
 */

import { useCallback } from 'react'
import type { ReactElement } from 'react'
import JoinView from './JoinView'
import { useJoin } from './useJoin'

export default function JoinScreen({ fragment }: { fragment: string }): ReactElement {
  const controller = useJoin(fragment)
  const finish = useCallback(() => {
    window.location.hash = ''
  }, [])
  return (
    <JoinView
      payloadValid={controller.payload !== null}
      expired={controller.expired}
      kind={controller.payload?.kind ?? null}
      phase={controller.phase}
      errorMessage={controller.errorMessage}
      confirmationCode={controller.confirmationCode}
      groupName={controller.groupName}
      onSubmit={(input) => {
        void controller.submit(input)
      }}
      onFinish={finish}
    />
  )
}
