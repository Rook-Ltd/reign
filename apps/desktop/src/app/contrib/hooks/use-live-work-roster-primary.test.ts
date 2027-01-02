// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { ReignConnection } from '@/global'
import type { ReignGateway, SessionInfo } from '@/reign'
import * as gateway from '@/store/gateway'
import { $liveWorkRoster } from '@/store/live-work-roster'
import { $connection, $gatewayState, $sessions } from '@/store/session'
import { $sessionDotStateById } from '@/store/session-dot-state'

import { useLiveWorkRoster } from './use-live-work-roster'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  gateway.setPrimaryGateway(null)
  gateway.$gateway.set(null)
  $gatewayState.set('closed')
  $connection.set(null)
  $sessions.set([])
  $liveWorkRoster.set({})
})

it('matches a local row to an unnamed local primary but never to an unnamed remote', async () => {
  const request = vi.fn().mockResolvedValue({ sessions: [{ session_id: 'job', background: 1 }] })
  const primary = { connectionState: 'open', request } as unknown as ReignGateway
  gateway.setPrimaryGateway(primary)
  gateway.$gateway.set(primary)
  $gatewayState.set('open')
  $connection.set({ mode: 'local' } as ReignConnection)
  $sessions.set([{ connection_id: 'local', id: 'job', profile: 'default' } as SessionInfo])
  const secondary = vi.spyOn(gateway, 'requestGatewayForAgent').mockResolvedValue({ sessions: [] })

  renderHook(() => useLiveWorkRoster())
  await act(async () => {})
  expect($sessionDotStateById.get().job).toBe('background')
  expect(secondary).not.toHaveBeenCalled()

  // The same stored id on an unregistered remote is a different conversation.
  await act(async () => gateway.setPrimaryGatewayConnectionId(null, 'remote'))
  expect(secondary).toHaveBeenCalledTimes(1)
  expect($sessionDotStateById.get().job).not.toBe('background')
})

it('matches a local row to a known local primary while another machine is in front', async () => {
  const request = vi.fn().mockResolvedValue({ sessions: [{ session_id: 'job', background: 1 }] })
  const primary = { connectionState: 'open', request } as unknown as ReignGateway
  gateway.setPrimaryGateway(primary)
  gateway.setPrimaryGatewayConnectionId(null, 'local')
  // The foreground remote owns the ambient request and the window's descriptor.
  vi.spyOn(gateway, 'isActivePrimary').mockReturnValue(false)
  const foreground = vi.fn().mockResolvedValue({ sessions: [] })
  gateway.$gateway.set({ connectionState: 'open', request: foreground } as unknown as ReignGateway)
  $connection.set({ connectionId: 'studio', mode: 'remote' } as ReignConnection)
  $gatewayState.set('open')
  $sessions.set([{ connection_id: 'local', id: 'job', profile: 'default' } as SessionInfo])
  const secondary = vi.spyOn(gateway, 'requestGatewayForAgent').mockResolvedValue({ sessions: [] })

  renderHook(() => useLiveWorkRoster())
  await act(async () => {})
  expect($sessionDotStateById.get().job).toBe('background')
  expect(secondary).not.toHaveBeenCalled()
})
