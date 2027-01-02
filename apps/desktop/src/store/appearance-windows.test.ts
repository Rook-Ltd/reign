// @vitest-environment jsdom
import type { WritableAtom } from 'nanostores'
import { describe, expect, it } from 'vitest'

import { onPersistenceEvent } from '@/lib/storage'

import { $backdrop } from './backdrop'
import { $chatTextScale } from './chat-text-scale'
import { $composerPopout, $composerPopoutGesturesEnabled } from './composer-popout'
import { $embedMode } from './embed-consent'
import { $introSplash } from './intro-splash'
import { $showModelPricing } from './model-pricing'
import { $reactionsEnabled } from './reactions-enabled'
import { $reasoningCollapsedByDefault } from './reasoning-disclosure'
import { $hideThreadTimeline } from './thread-timeline'
import { $hideCodeDiffs, $toolViewMode } from './tool-view'
import { $userBubbleTransparency } from './user-bubble-transparency'
import { $vibeHeartsEnabled } from './vibe-hearts-enabled'

// What Settings > Appearance stores, as another window would leave it: [atom, key, stored, shown].
const SETTINGS: [string, Pick<WritableAtom<unknown>, 'get'>, string, string, unknown][] = [
  ['bubble transparency', $userBubbleTransparency, 'reign.desktop.user-bubble-transparency.v1', '60', 60],
  ['chat text size', $chatTextScale, 'reign.desktop.chat-text-scale.v1', '150', 150],
  ['chat backdrop', $backdrop, 'reign.desktop.backdrop.v1', 'true', true],
  ['tool view', $toolViewMode, 'reign.desktop.toolView.technical', 'true', 'technical'],
  ['hidden diffs', $hideCodeDiffs, 'reign.desktop.toolView.hideCodeDiffs', 'true', true],
  ['collapsed reasoning', $reasoningCollapsedByDefault, 'reign.desktop.reasoning.collapsedByDefault', 'false', false],
  ['hidden timeline', $hideThreadTimeline, 'reign.desktop.hideThreadTimeline', 'true', true],
  ['intro splash', $introSplash, 'reign.desktop.intro-splash.v1', 'false', false],
  ['model prices', $showModelPricing, 'reign.desktop.model-pricing.v1', 'true', true],
  ['reactions', $reactionsEnabled, 'reign.desktop.reactions.v1', 'on', true],
  ['vibe hearts', $vibeHeartsEnabled, 'reign.desktop.vibeHearts.v1', 'off', false],
  ['embeds', $embedMode, 'reign.desktop.embed-mode', 'off', 'off'],
  ['floating composer', $composerPopoutGesturesEnabled, 'reign.desktop.composerPopout.gesturesEnabled', 'true', true]
]

function storedElsewhere(key: string, value: null | string) {
  if (value === null) {
    window.localStorage.removeItem(key)
  } else {
    window.localStorage.setItem(key, value)
  }

  window.dispatchEvent(new StorageEvent('storage', { key }))
}

describe('appearance settings changed in another window', () => {
  it.each(SETTINGS)('%s follows, goes back, and is never written back', (_name, $setting, key, stored, shown) => {
    const before = $setting.get()
    const writes: string[] = []
    const stop = onPersistenceEvent(event => event.op !== 'read' && writes.push(event.key))

    storedElsewhere(key, stored)
    expect($setting.get()).toBe(shown)
    expect(window.localStorage.getItem(key)).toBe(stored)

    storedElsewhere(key, null)
    expect($setting.get()).toBe(before)
    expect(window.localStorage.getItem(key)).toBeNull()

    stop()
    expect(writes).toEqual([])
  })

  it('docks a floating composer when another window locks it', () => {
    $composerPopoutGesturesEnabled.set(true)
    $composerPopout.set({ ...$composerPopout.get(), poppedOut: true })

    storedElsewhere('reign.desktop.composerPopout.gesturesEnabled', 'false')

    expect($composerPopout.get().poppedOut).toBe(false)
  })
})
