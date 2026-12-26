import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import JoinView from './JoinView'
import type { JoinViewProps } from './JoinView'

function createProps(overrides: Partial<JoinViewProps> = {}): JoinViewProps {
  return {
    payloadValid: true,
    expired: false,
    kind: 'person',
    phase: 'form',
    errorMessage: null,
    confirmationCode: null,
    groupName: null,
    onSubmit: vi.fn(),
    onFinish: vi.fn(),
    ...overrides,
  }
}

describe('JoinView', () => {
  it('shows an error for an invalid link', () => {
    render(<JoinView {...createProps({ payloadValid: false })} />)
    expect(screen.getByText('Dieser Einladungslink ist ungültig.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Weiter zur App' })).toBeDefined()
  })

  it('shows an error for an expired link', () => {
    render(<JoinView {...createProps({ expired: true })} />)
    expect(screen.getByText('Dieser Einladungslink ist abgelaufen.')).toBeDefined()
  })

  it('submits name and device name for person joins', () => {
    const onSubmit = vi.fn()
    render(<JoinView {...createProps({ onSubmit })} />)
    fireEvent.change(screen.getByLabelText('Dein Name'), { target: { value: 'Marie' } })
    fireEvent.change(screen.getByLabelText('Gerätename'), { target: { value: 'Handy' } })
    fireEvent.click(screen.getByRole('button', { name: 'Beitritt anfragen' }))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Marie', deviceName: 'Handy' })
  })

  it('hides the member name field for device joins', () => {
    render(<JoinView {...createProps({ kind: 'device' })} />)
    expect(screen.queryByLabelText('Dein Name')).toBeNull()
    expect(screen.getByLabelText('Gerätename')).toBeDefined()
  })

  it('shows the confirmation code and pending text while waiting (SPEC §7.2)', () => {
    render(<JoinView {...createProps({ phase: 'pending', confirmationCode: 'AB12' })} />)
    expect(screen.getByText('Bestätigungscode')).toBeDefined()
    expect(screen.getByText('AB12')).toBeDefined()
    expect(
      screen.getByText('Warte auf Bestätigung. Das Gerät, das dich eingeladen hat, muss die App einmal öffnen.'),
    ).toBeDefined()
  })

  it('shows success after joining', () => {
    render(<JoinView {...createProps({ phase: 'joined', groupName: 'Fachschaft' })} />)
    expect(screen.getByText('Du bist der Gruppe beigetreten.')).toBeDefined()
    expect(screen.getByText('Gruppe: Fachschaft')).toBeDefined()
  })

  it('shows an error message from the controller', () => {
    render(<JoinView {...createProps({ phase: 'error', errorMessage: 'Dieser Einladungslink ist abgelaufen.' })} />)
    expect(screen.getByText('Dieser Einladungslink ist abgelaufen.')).toBeDefined()
  })
})
