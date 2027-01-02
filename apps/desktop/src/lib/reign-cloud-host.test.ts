/**
 * `servedByReignCloud` is what tells a Webapp tab its own (`local`) agents are Reign Cloud
 * machines: only a browser-hosted tab on a Reign Cloud origin qualifies.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

const platform = vi.hoisted(() => ({ browser: true }))

vi.mock('@/lib/platform', () => ({ isBrowserHostedDesktop: () => platform.browser }))

import { servedByReignCloud } from './reign-cloud-host'

function at(origin: string, browser = true) {
  platform.browser = browser
  vi.stubGlobal('window', { location: { origin } })
}

afterEach(() => {
  vi.unstubAllGlobals()
  platform.browser = true
})

describe('servedByReignCloud', () => {
  it('is true for a Webapp served by a production or staging Reign Cloud agent', () => {
    at('https://my-bot.agents.nousresearch.com')
    expect(servedByReignCloud()).toBe(true)
    at('https://my-bot.agents.staging-nousresearch.com')
    expect(servedByReignCloud()).toBe(true)
  })

  it('is false for a self-hosted Webapp', () => {
    at('https://my-box.example.com')
    expect(servedByReignCloud()).toBe(false)
    at('http://localhost:8765')
    expect(servedByReignCloud()).toBe(false)
  })

  it('is false in native Desktop', () => {
    at('https://my-bot.agents.nousresearch.com', false)
    expect(servedByReignCloud()).toBe(false)
  })
})
