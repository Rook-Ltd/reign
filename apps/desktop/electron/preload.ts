import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'

import { unwrapCloudSignInIpc } from '../../shared/src/cloud-signin-ipc'

import type { AppQuestionEvent } from './app-question'
import type { DesktopDefaultProfileChange, DesktopProfileRoute } from './desktop-profile'
import type { LaunchFacts, RemoteLaunchTarget } from './feature-flags'
import type { GatewayServiceBridge, GatewayServiceStatus } from './gateway-service-types'
import type { HudModifierApi, HudModifierStatus } from './hud-modifier-types'
import type { PageKeyEvent } from './preview-guest-keys'
import type { PreviewLeaveEvent } from './preview-guest-leave-question'
import type { PreviewPermissionEvent } from './preview-guest-permissions'
import type { PreviewSignInEvent } from './preview-guest-sign-in'
import type { PageIconEvent } from './preview-page-icon'
import type { UserDeviceBridge } from './user-device/bridge-types'
import { customWindowControlsEnabled } from './window-controls'

// Which translucency the OS can back. Asked synchronously because the renderer
// needs it before its first paint, and answered by main because deciding it
// needs `os.release()` — a sandboxed preload may only require electron, events,
// timers and url, so importing node:os here throws before contextBridge runs
// and takes the ENTIRE bridge down with it (window.reignDesktop undefined =>
// "Desktop IPC bridge is unavailable"). No reply means no glass, which degrades
// to an ordinary opaque window rather than a page thinned over nothing.
const translucencySupport = ipcRenderer.sendSync('reign:translucency:support')
const hudWindowing = ipcRenderer.sendSync('reign:hud:windowing')
const hudNativeDrag = hudWindowing?.nativeDrag === true

const REMOTE_KINDS = new Set<RemoteLaunchTarget['remoteKind']>(['cloud', 'ssh', 'url'])
const REMOTE_AUTH_MODES = new Set<RemoteLaunchTarget['authMode']>(['oauth', 'ssh', 'token'])
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0

function sanitizeRemoteLaunch(value: unknown): null | RemoteLaunchTarget {
  if (!value || typeof value !== 'object') { return null }
  const r = value as Record<string, unknown>
  if (
    typeof r.baseUrl !== 'string' ||
    !nonEmpty(r.profile) ||
    !nonEmpty(r.identityFingerprint) ||
    (r.connectionId !== null && typeof r.connectionId !== 'string') ||
    !REMOTE_KINDS.has(r.remoteKind as RemoteLaunchTarget['remoteKind']) ||
    !REMOTE_AUTH_MODES.has(r.authMode as RemoteLaunchTarget['authMode'])
  ) { return null }
  return {
    authMode: r.authMode as RemoteLaunchTarget['authMode'],
    baseUrl: r.baseUrl,
    connectionId: r.connectionId as null | string,
    identityFingerprint: r.identityFingerprint,
    ...(r.isCloud === true ? { isCloud: true } : {}),
    profile: r.profile,
    ...(nonEmpty(r.remoteHost) ? { remoteHost: r.remoteHost } : {}),
    ...(nonEmpty(r.remoteProfile) ? { remoteProfile: r.remoteProfile } : {}),
    remoteKind: r.remoteKind as RemoteLaunchTarget['remoteKind'],
    ...(typeof r.sshPort === 'number' && Number.isInteger(r.sshPort) && r.sshPort > 0 ? { sshPort: r.sshPort } : {})
  }
}

const launchFlags: Partial<LaunchFacts> | undefined = ipcRenderer.sendSync('reign:feature-flags')

// Local, sanitized skin payload for the first renderer theme paint. This does
// not wait on `gateway.ready`, so an unreachable remote primary cannot force
// the built-in palette over the skin configured on this machine.
const localSkin = ipcRenderer.sendSync('reign:skin:local')

// This machine's UI preferences store (#145213), read before the first paint so
// a preference set in another window or in this machine's Webapp paints at once.
const uiPreferencesSnapshot = ipcRenderer.sendSync('reign:ui-preferences:snapshot')

// Remember notifications even while the renderer is still booting with an old descriptor.
const endedLogins = new Set<string>()
const logoutListeners = new Set<(id: string) => void>()
ipcRenderer.on('reign:remote-logout', (_event, id) => {
  endedLogins.add(id)
  logoutListeners.forEach(listener => listener(id))
})

// Main replays the cached quick-entry state on `did-finish-load`, which lands
// before the quick renderer registers `quickEntry.onState` — so that one
// delivery used to be dropped and a freshly opened window sat on "Not
// connected" until the next chat change. Buffer the latest payload from
// preload start and replay it to late subscribers. `hasQuickEntryState` is a
// separate flag because a null payload is still a state (HADESK-1348).
let quickEntryState: unknown
let hasQuickEntryState = false
const quickEntryStateListeners = new Set<(payload: unknown) => void>()
ipcRenderer.on('reign:quick-entry:state', (_event, payload) => {
  quickEntryState = payload
  hasQuickEntryState = true

  // Snapshot + membership check: a listener that subscribes during delivery
  // already got the replay and must not be called twice, and one that
  // unsubscribes mid-fan-out must not hear this update.
  for (const listener of [...quickEntryStateListeners]) {
    if (quickEntryStateListeners.has(listener)) {
      listener(payload)
    }
  }
})

contextBridge.exposeInMainWorld('reignDesktop', {
  onRemoteLogout: callback => {
    endedLogins.forEach(id => callback(id))
    logoutListeners.add(callback)

    return () => logoutListeners.delete(callback)
  },
  glassSupported: translucencySupport?.glass === true,
  translucencySupported: translucencySupport?.translucency === true,
  // Launch-flag fact: the app was started with --local, so the renderer may
  // show the local-models surfaces. Static for the window's lifetime.
  localModelsEnabled: launchFlags?.localModels === true,
  remoteOnlyBackend: launchFlags?.remoteOnlyBackend === true,
  // Dev-only launch fact: an unpackaged app started with --fresh-install, so
  // onboarding treats this launch as a fresh install. Always false when packaged.
  assumeFreshInstall: launchFlags?.assumeFreshInstall === true,
  // This app launch's id: the same in every window until the app quits.
  launchId: typeof launchFlags?.launchId === 'string' ? launchFlags.launchId : undefined,
  // The profile this machine serves the window's first connection as, before that connection exists.
  localProfile: typeof launchFlags?.localProfile === 'string' ? launchFlags.localProfile : null,
  remoteLaunch: sanitizeRemoteLaunch(launchFlags?.remoteLaunch),
  localSkin: localSkin && typeof localSkin === 'object' ? localSkin : null,
  uiPreferences: {
    snapshot: uiPreferencesSnapshot && typeof uiPreferencesSnapshot === 'object' ? uiPreferencesSnapshot : null,
    read: () => ipcRenderer.invoke('reign:ui-preferences:read'),
    write: payload => ipcRenderer.invoke('reign:ui-preferences:write', payload),
    onChanged: callback => {
      const listener = (_event, snapshot) => callback(snapshot)
      ipcRenderer.on('reign:ui-preferences:changed', listener)

      return () => ipcRenderer.removeListener('reign:ui-preferences:changed', listener)
    }
  },
  getConnection: (profile, opts) => ipcRenderer.invoke('reign:connection', profile, opts).then(unwrapCloudSignInIpc),
  // Loopback origin that hosts YouTube's player for the file:// renderer.
  getEmbedHostOrigin: () => ipcRenderer.invoke('reign:embed-host:origin'),
  // Registry-scoped backend resolution: { connectionId, profile } → descriptor.
  getConnectionFor: payload => ipcRenderer.invoke('reign:connection:for', payload).then(unwrapCloudSignInIpc),
  getProfileRoutes: (profiles, connectionId) =>
    ipcRenderer.invoke('reign:plugin-profile-routes', profiles, connectionId),
  relayOwnerId: () => ipcRenderer.invoke('reign:relay-owner-id'),
  startSshGateway: (connectionId: string) => ipcRenderer.invoke('reign:ssh-gateway:start', connectionId),
  revalidateConnection: (opts?: { connectionId?: null | string; force?: boolean; primary?: boolean }) =>
    ipcRenderer.invoke('reign:connection:revalidate', opts),
  getGatewayWsUrl: (profile, options) =>
    ipcRenderer
      .invoke('reign:gateway:ws-url', profile, options?.wake ? { wake: true } : undefined)
      .then(unwrapCloudSignInIpc),
  // Registry-scoped fresh WS URL: { connectionId, profile } → result shape of
  // getGatewayWsUrl, minted against that connection's backend.
  getGatewayWsUrlFor: payload => ipcRenderer.invoke('reign:gateway:ws-url-for', payload).then(unwrapCloudSignInIpc),
  // { connectionId, profile, pluginId, path } → one-use local plugin socket URL, null, or { refused: 'permission' }.
  getPluginWsUrl: payload => ipcRenderer.invoke('reign:plugin:ws-url', payload),
  // Union agent roster across every registered connection.
  getAgentRoster: () => ipcRenderer.invoke('reign:agents:roster'),
  // Main → renderer: a source the last enumeration deferred can now be enumerated (a cold-start
  // Reign Cloud listing resolved and named the machine awake), so a mounted roster re-pulls now
  // instead of waiting for a window focus. Carries no payload: nothing in the registry changed.
  onAgentRosterChanged: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:agents:roster-changed', listener)

    return () => ipcRenderer.removeListener('reign:agents:roster-changed', listener)
  },
  openSessionWindow: (sessionId, opts) => ipcRenderer.invoke('reign:window:openSession', sessionId, opts),
  openSessionInTerminal: (sessionId, opts) => ipcRenderer.invoke('reign:window:openInTerminal', sessionId, opts),
  openWindow: (options?: DesktopProfileRoute) => ipcRenderer.invoke('reign:window:openInstance', options),
  openBrowserWindow: tabId => ipcRenderer.invoke('reign:window:openBrowser', tabId),
  windowRelay: {
    send: payload => ipcRenderer.send('reign:window:relay', payload),
    onMessage: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:window:relay', listener)

      return () => ipcRenderer.removeListener('reign:window:relay', listener)
    }
  },
  onBrowserPopoutClosed: callback => {
    const listener = (_event, tabId) => callback(tabId)
    ipcRenderer.on('reign:browser-popout:closed', listener)

    return () => ipcRenderer.removeListener('reign:browser-popout:closed', listener)
  },
  claimAmbientCue: key => ipcRenderer.invoke('reign:ambient:claim', key),
  windowControls: {
    custom: customWindowControlsEnabled(),
    minimize: () => ipcRenderer.send('reign:window-control', 'minimize'),
    toggleMaximize: () => ipcRenderer.send('reign:window-control', 'toggle-maximize'),
    close: () => ipcRenderer.send('reign:window-control', 'close')
  },
  wakeIndicator: {
    getState: () => ipcRenderer.invoke('reign:wake-indicator:get'),
    setState: state => ipcRenderer.send('reign:wake-indicator:set', state),
    onState: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('reign:wake-indicator:state', listener)

      return () => ipcRenderer.removeListener('reign:wake-indicator:state', listener)
    }
  },
  chatOnboarding: {
    size: mode => ipcRenderer.send('reign:window:size', mode)
  },
  petOverlay: {
    // Main renderer → main process: window lifecycle + drag. `request` is
    // `{ bounds, screen }`; resolves with the screen bounds it actually used.
    open: request => ipcRenderer.invoke('reign:pet-overlay:open', request),
    close: () => ipcRenderer.invoke('reign:pet-overlay:close'),
    setBounds: bounds => ipcRenderer.send('reign:pet-overlay:set-bounds', bounds),
    setIgnoreMouse: ignore => ipcRenderer.send('reign:pet-overlay:ignore-mouse', ignore),
    // Flip the overlay focusable (and focus it) while the composer needs keys.
    setFocusable: focusable => ipcRenderer.send('reign:pet-overlay:set-focusable', focusable),
    // Main renderer → overlay (forwarded by main): push the latest pet state.
    pushState: payload => ipcRenderer.send('reign:pet-overlay:state', payload),
    // Overlay → main renderer (forwarded by main): pop back in / composer submit.
    control: payload => ipcRenderer.send('reign:pet-overlay:control', payload),
    // Overlay subscribes to state pushes.
    onState: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:pet-overlay:state', listener)

      return () => ipcRenderer.removeListener('reign:pet-overlay:state', listener)
    },
    // Main renderer subscribes to overlay control messages.
    onControl: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:pet-overlay:control', listener)

      return () => ipcRenderer.removeListener('reign:pet-overlay:control', listener)
    }
  },
  // HUD mode: the chrome-free floating chat. A full app renderer (own gateway)
  // sized as a floating bar, so it mounts the real composer. Main owns the
  // window; `onChanged` keeps every window's toggle truthful.
  hud: {
    nativeDrag: hudNativeDrag,
    windowing: {
      clientPlacement: hudWindowing?.clientPlacement !== false,
      controlDrag: hudWindowing?.controlDrag === true,
      nativeDrag: hudNativeDrag,
      solid: hudWindowing?.solid === true,
      workspaceTransfer: hudWindowing?.workspaceTransfer === true
    },
    open: request => ipcRenderer.invoke('reign:hud:open', request),
    close: () => ipcRenderer.invoke('reign:hud:close'),
    setIgnoreMouse: ignore => ipcRenderer.send('reign:hud:ignore-mouse', ignore),
    beginMove: () => ipcRenderer.send('reign:hud:begin-move'),
    endMove: () => ipcRenderer.send('reign:hud:end-move'),
    moveBy: delta => ipcRenderer.send('reign:hud:move-by', delta),
    setWorkspaceTransfer: transferring => ipcRenderer.send('reign:hud:workspace-transfer', transferring),
    setBounds: bounds => ipcRenderer.send('reign:hud:set-bounds', bounds),
    resetLayout: () => ipcRenderer.invoke('reign:hud:reset-layout'),
    // Whether the band covers the window below the bar. Main pairs it with the
    // user's translucency setting to decide the native frost (macOS vibrancy /
    // Windows 11 DWM backdrop) — see hudFrostFor.
    setFrost: showing => ipcRenderer.invoke('reign:hud:frost', showing),
    // The HUD tells main which session it is on; main hands that back to the
    // app window when the HUD closes, so the app can re-home onto it.
    setSession: sessionId => ipcRenderer.send('reign:hud:session', sessionId),
    onGoto: callback => {
      const listener = (_event, sessionId) => callback(sessionId)
      ipcRenderer.on('reign:hud:goto', listener)

      return () => ipcRenderer.removeListener('reign:hud:goto', listener)
    },
    onChanged: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('reign:hud:changed', listener)

      return () => ipcRenderer.removeListener('reign:hud:changed', listener)
    },
    // Linux only, and silent elsewhere: where the cursor is, in page
    // coordinates, or null when it has left the window. Stands in for the
    // mousemove that `setIgnoreMouseEvents(true, { forward: true })` delivers on
    // macOS and Windows but not here.
    onCursor: callback => {
      const listener = (_event, point) => callback(point)
      ipcRenderer.on('reign:hud:cursor', listener)

      return () => ipcRenderer.removeListener('reign:hud:cursor', listener)
    },
    // Main's game-overlay watch: whether a fullscreen app (a game) is under
    // the HUD, so the renderer can step back to the low-opacity overlay
    // treatment while one owns the screen.
    onGameOverlay: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('reign:hud:game-overlay', listener)

      return () => ipcRenderer.removeListener('reign:hud:game-overlay', listener)
    }
  },
  hudModifier: {
    getSettings: () => ipcRenderer.invoke('reign:hud-modifier:settings:get'),
    setEnabled: enabled => ipcRenderer.invoke('reign:hud-modifier:settings:set', enabled),
    openPermissionSettings: () => ipcRenderer.invoke('reign:hud-modifier:permission'),
    onStatus: callback => {
      const listener = (_event: Electron.IpcRendererEvent, status: HudModifierStatus) => callback(status)
      ipcRenderer.on('reign:hud-modifier:status', listener)

      return () => ipcRenderer.removeListener('reign:hud-modifier:status', listener)
    }
  } satisfies HudModifierApi,
  // macOS native screenshot gesture; captures require a main-issued request.
  screenshot:
    process.platform === 'darwin'
      ? {
          getSettings: () => ipcRenderer.invoke('reign:screenshot:settings:get'),
          setEnabled: enabled => ipcRenderer.invoke('reign:screenshot:settings:set', enabled),
          openPermissionSettings: kind => ipcRenderer.invoke('reign:screenshot:permission', kind),
          capture: requestId => ipcRenderer.invoke('reign:screenshot:capture', requestId),
          onStatus: callback => {
            const listener = (_event, status) => callback(status)
            ipcRenderer.on('reign:screenshot:status', listener)

            return () => ipcRenderer.removeListener('reign:screenshot:status', listener)
          },
          onRequest: callback => {
            const channel = 'reign:screenshot:request'
            const listener = (_event, requestId) => callback(requestId)

            if (ipcRenderer.listenerCount(channel) === 0) {
              ipcRenderer.send('reign:screenshot:subscribe', true)
            }

            ipcRenderer.on(channel, listener)

            return () => {
              ipcRenderer.removeListener(channel, listener)

              if (ipcRenderer.listenerCount(channel) === 0) {
                ipcRenderer.send('reign:screenshot:subscribe', false)
              }
            }
          }
        }
      : undefined,
  // Quick Entry: the global-hotkey mini composer window. Main owns the OS
  // shortcut + the persisted preference; the quick window only captures text
  // and hands it back, and the primary renderer submits it through the normal
  // prompt path.
  quickEntry: {
    getSettings: () => ipcRenderer.invoke('reign:quick-entry:settings:get'),
    setSettings: patch => ipcRenderer.invoke('reign:quick-entry:settings:set', patch),
    // Invoke returns the delivery result so the draft is not lost (#85590).
    submit: payload => ipcRenderer.invoke('reign:quick-entry:submit', payload),
    // Main cannot invoke the primary renderer, so it receives this ack (#85590).
    ackSubmit: (correlationId, result) => ipcRenderer.send('reign:quick-entry:ack', { correlationId, result }),
    dismiss: () => ipcRenderer.send('reign:quick-entry:dismiss'),
    // Quick window only: other apps' windows by name, capture of the one picked,
    // and dropping a captured image the user removed before sending.
    listWindows: () => ipcRenderer.invoke('reign:quick-entry:windows'),
    captureWindow: choiceId => ipcRenderer.invoke('reign:quick-entry:capture-window', choiceId),
    releaseWindow: attachmentId => ipcRenderer.invoke('reign:quick-entry:release-window', attachmentId),
    // Primary renderer → main → quick window: gateway connection state + the
    // recent-session options the target picker offers. Main caches the latest
    // payload so a freshly spawned quick window starts from truth.
    pushState: payload => ipcRenderer.send('reign:quick-entry:state', payload),
    // Quick window subscribes to those pushes. A push that already arrived
    // (main's did-finish-load replay) is delivered synchronously here.
    onState: callback => {
      quickEntryStateListeners.add(callback)

      if (hasQuickEntryState) {
        callback(quickEntryState)
      }

      return () => quickEntryStateListeners.delete(callback)
    },
    // Main → primary renderer: a submit captured by the quick window.
    onSubmit: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:quick-entry:submit', listener)

      return () => ipcRenderer.removeListener('reign:quick-entry:submit', listener)
    },
    // Main → quick window: you were just summoned (reset draft + refocus).
    onShown: callback => {
      const listener = () => callback()
      ipcRenderer.on('reign:quick-entry:shown', listener)

      return () => ipcRenderer.removeListener('reign:quick-entry:shown', listener)
    },
    // Main → quick window: the outcome of a submit whose relay already timed
    // out. Delivery is now KNOWN — reconcile the unknown state instead of
    // leaving the user to resend a prompt that may already be delivered.
    onLateResult: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:quick-entry:late-result', listener)

      return () => ipcRenderer.removeListener('reign:quick-entry:late-result', listener)
    }
  },
  getBootProgress: () => ipcRenderer.invoke('reign:boot-progress:get'),
  getConnectionConfig: profile => ipcRenderer.invoke('reign:connection-config:get', profile),
  transferSource: profile => ipcRenderer.invoke('reign:transfer-source', profile),
  saveConnectionConfig: payload => ipcRenderer.invoke('reign:connection-config:save', payload),
  applyConnectionConfig: payload => ipcRenderer.invoke('reign:connection-config:apply', payload),
  testConnectionConfig: payload => ipcRenderer.invoke('reign:connection-config:test', payload),
  // Plugin SDK host.setProfileBackend / clearProfileBackend: main confirms
  // natively before a plugin's backend serves, or stops serving, a profile.
  setProfileBackend: payload => ipcRenderer.invoke('reign:profile-backend:set', payload),
  confirmSetProfileBackend: payload => ipcRenderer.invoke('reign:profile-backend:confirm-set', payload),
  clearProfileBackend: payload => ipcRenderer.invoke('reign:profile-backend:clear', payload),
  confirmClearProfileBackend: payload => ipcRenderer.invoke('reign:profile-backend:confirm-clear', payload),
  // Opt-in OS-keychain encryption for stored gateway secrets (default off —
  // see secret-storage-policy.ts). get never touches the OS keychain.
  getSecretStorageEncryption: () => ipcRenderer.invoke('reign:secret-storage:get'),
  setSecretStorageEncryption: (on: boolean) => ipcRenderer.invoke('reign:secret-storage:set', on),
  // v2 multi-connection registry: named agent sources (local / remote / cloud / ssh).
  connections: {
    list: () => ipcRenderer.invoke('reign:connections:list'),
    updateBlockers: () => ipcRenderer.invoke('reign:connections:update-blockers'),
    save: payload => ipcRenderer.invoke('reign:connections:save', payload),
    remove: id => ipcRenderer.invoke('reign:connections:remove', id),
    setPrimary: id => ipcRenderer.invoke('reign:connections:set-primary', id),
    setLaunchMode: mode => ipcRenderer.invoke('reign:connections:set-launch-mode', mode),
    setLastUsed: id => ipcRenderer.invoke('reign:connections:set-last-used', id),
    test: id => ipcRenderer.invoke('reign:connections:test', id),
    updateManaged: id => ipcRenderer.invoke('reign:connections:update-managed', id),
    // Fan out `reign update` to every eligible registered connection.
    // Optional excludeIds skips rows the caller updates through another path.
    updateAll: options => ipcRenderer.invoke('reign:connections:update-all', options),
    // Registry lifecycle push (main → renderer): a connection was removed or
    // materially edited, so secondaries scoped to it must be disposed (and,
    // for edits, re-dialed at the new target).
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:connections:changed', listener)

      return () => ipcRenderer.removeListener('reign:connections:changed', listener)
    },
    adoptSignIn: id => ipcRenderer.invoke('reign:connections:adopt-sign-in', id)
  },
  sshConfigHosts: () => ipcRenderer.invoke('reign:ssh-config:hosts'),
  sshResolveHost: host => ipcRenderer.invoke('reign:ssh-config:resolve', host),
  probeConnectionConfig: remoteUrl => ipcRenderer.invoke('reign:connection-config:probe', remoteUrl),
  // `options` lets a registry-editor draft sign in BEFORE it is saved: the
  // main process settles the draft's connection id up front so the login
  // window writes into the per-connection cookie jar the saved entry will
  // read (not the legacy shared jar an unsaved URL would fall back to).
  oauthLoginConnectionConfig: (remoteUrl, options) =>
    ipcRenderer.invoke('reign:connection-config:oauth-login', remoteUrl, options),
  oauthLogoutConnectionConfig: remoteUrl => ipcRenderer.invoke('reign:connection-config:oauth-logout', remoteUrl),
  // Reign Cloud: one system-browser sign-in powers discovery + silent
  // per-agent sign-in (portal token exchange).
  cloud: {
    status: () => ipcRenderer.invoke('reign:cloud:status'),
    login: () => ipcRenderer.invoke('reign:cloud:login'),
    cancelLogin: () => ipcRenderer.invoke('reign:cloud:login-cancel'),
    loginUrl: () => ipcRenderer.invoke('reign:cloud:login-url'),
    logout: () => ipcRenderer.invoke('reign:cloud:logout'),
    discover: () => ipcRenderer.invoke('reign:cloud:discover'),
    agentSignIn: (dashboardUrl, agentId) => ipcRenderer.invoke('reign:cloud:agent-sign-in', dashboardUrl, agentId)
  },
  profile: {
    getDefault: () => ipcRenderer.invoke('reign:profile:default:get'),
    setDefault: (route: DesktopProfileRoute) => ipcRenderer.invoke('reign:profile:default:set', route),
    onDefaultChanged: (callback: (route: DesktopProfileRoute | null, change?: DesktopDefaultProfileChange) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        route: DesktopProfileRoute | null,
        change?: DesktopDefaultProfileChange
      ) => callback(route, change)
      ipcRenderer.on('reign:profile:default:changed', listener)

      return () => ipcRenderer.removeListener('reign:profile:default:changed', listener)
    },
    downloadArchive: (profile, options) =>
      ipcRenderer.invoke('reign:profile:downloadArchive', { ...options, profile }).then(unwrapCloudSignInIpc),
    get: () => ipcRenderer.invoke('reign:profile:get'),
    remember: name => ipcRenderer.invoke('reign:profile:remember', name),
    importConnections: (record: Record<string, string>) =>
      ipcRenderer.invoke('reign:profile:connections:import', record),
    rememberConnection: (connectionId: string, profile: string) =>
      ipcRenderer.invoke('reign:profile:connections:remember', connectionId, profile),
    set: name => ipcRenderer.invoke('reign:profile:set', name)
  },
  // Main answers with its envelope (apps/shared/src/cloud-signin-ipc.ts): the
  // remote body, a refused Cloud sign-in, or an expected 404 (which Electron
  // would otherwise log with a stack), each its own variant, never by shape.
  api: request => ipcRenderer.invoke('reign:api', request).then(unwrapCloudSignInIpc),
  notify: payload => ipcRenderer.invoke('reign:notify', payload),
  notifySeen: sessionId => ipcRenderer.invoke('reign:notify:seen', sessionId),
  notifySupported: () => ipcRenderer.invoke('reign:notify:supported'),
  doNotDisturb: process.platform === 'linux' ? () => ipcRenderer.invoke('reign:do-not-disturb') : undefined,
  claimStartupLatency: () => ipcRenderer.invoke('reign:startup-latency:claim'),
  gatewayConnected: () => ipcRenderer.send('reign:gateway:connected'),
  requestMicrophoneAccess: () => ipcRenderer.invoke('reign:requestMicrophoneAccess'),
  readWindowBelow: () => ipcRenderer.invoke('reign:window:readBelow'),
  readFileDataUrl: (filePath, mode) => ipcRenderer.invoke('reign:readFileDataUrl', filePath, mode),
  readFileDataUrlForAttach: filePath => ipcRenderer.invoke('reign:readFileDataUrlForAttach', filePath),
  uploadLocalFile: request => ipcRenderer.invoke('reign:uploadLocalFile', request).then(unwrapCloudSignInIpc),
  dataUrlReadMax: {
    get: () => ipcRenderer.invoke('reign:data-url-read-max:get'),
    set: maxMb => ipcRenderer.invoke('reign:data-url-read-max:set', maxMb)
  },
  readFileText: (filePath, options) => ipcRenderer.invoke('reign:readFileText', filePath, options),
  readPluginSource: (filePath: string) => ipcRenderer.invoke('reign:readPluginSource', filePath),
  selectPaths: options => ipcRenderer.invoke('reign:selectPaths', options),
  selectSavePath: options => ipcRenderer.invoke('reign:selectSavePath', options),
  saveTextFileAs: request => ipcRenderer.invoke('reign:saveTextFileAs', request),
  writeClipboard: text => ipcRenderer.invoke('reign:writeClipboard', text),
  readClipboard: () => ipcRenderer.invoke('reign:readClipboard'),
  saveGatewayFile: payload => ipcRenderer.invoke('reign:saveGatewayFile', payload),
  saveImageFromUrl: url => ipcRenderer.invoke('reign:saveImageFromUrl', url),
  contextMenuEdit: command => ipcRenderer.invoke('reign:context-menu:edit', command),
  contextMenuCopyImage: () => ipcRenderer.invoke('reign:context-menu:copy-image'),
  contextMenuSpellcheck: action => ipcRenderer.invoke('reign:context-menu:spellcheck', action),
  contextMenuGuestAddWord: payload => ipcRenderer.invoke('reign:context-menu:guest-add-word', payload),
  spellcheckDictionary: (op, word) => ipcRenderer.invoke('reign:spellcheck:dictionary', { op, word }),
  onContextMenuSpellcheck: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:context-menu-spellcheck', listener)

    return () => ipcRenderer.removeListener('reign:context-menu-spellcheck', listener)
  },
  saveImageBuffer: (data, ext, name) => ipcRenderer.invoke('reign:saveImageBuffer', { data, ext, name }),
  capturePreview: payload => ipcRenderer.invoke('reign:capturePreview', payload),
  savePastedText: text => ipcRenderer.invoke('reign:savePastedText', { text }),
  saveClipboardImage: () => ipcRenderer.invoke('reign:saveClipboardImage'),
  clipboardHoldsPathlessFile: () => ipcRenderer.invoke('reign:clipboardHoldsPathlessFile'),
  getPathForFile: file => {
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  },
  normalizePreviewTarget: (target, baseDir, mode) =>
    ipcRenderer.invoke('reign:normalizePreviewTarget', target, baseDir, mode),
  watchPreviewFile: url => ipcRenderer.invoke('reign:watchPreviewFile', url),
  watchDirectory: dir => ipcRenderer.invoke('reign:watchDirectory', dir),
  stopPreviewFileWatch: id => ipcRenderer.invoke('reign:stopPreviewFileWatch', id),
  setActiveWork: payload => ipcRenderer.send('reign:active-work', payload),
  onAppQuestion: callback => {
    const listener = (_event: Electron.IpcRendererEvent, question: AppQuestionEvent) => callback(question)
    ipcRenderer.on('reign:app-question', listener)

    return () => ipcRenderer.removeListener('reign:app-question', listener)
  },
  replyToAppQuestion: (id, reply) => ipcRenderer.send('reign:app-question:reply', id, reply),
  scheduleStreamWorkWake: (token, delayMs) => ipcRenderer.send('reign:stream-work-wake', { token, delayMs }),
  onStreamWorkWake: callback => {
    const listener = (_event, token) => callback(token)
    ipcRenderer.on('reign:stream-work-ready', listener)

    return () => ipcRenderer.removeListener('reign:stream-work-ready', listener)
  },
  setTitleBarTheme: payload => ipcRenderer.send('reign:titlebar-theme', payload),
  setNativeTheme: mode => ipcRenderer.send('reign:native-theme', mode),
  setTranslucency: payload => ipcRenderer.send('reign:translucency', payload),
  setKeepAwake: mode => ipcRenderer.send('reign:keep-awake', mode),
  // Once per computer, after a timed sleep interrupted a turn with keep-awake off.
  onKeepAwakeOffer: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:keep-awake-offer', listener)

    return () => ipcRenderer.removeListener('reign:keep-awake-offer', listener)
  },
  minimizeToTray: {
    get: () => ipcRenderer.invoke('reign:minimize-to-tray:get'),
    set: on => ipcRenderer.invoke('reign:minimize-to-tray:set', on),
    onChanged: callback => {
      const listener = (_event, status) => callback(status)
      ipcRenderer.on('reign:minimize-to-tray:changed', listener)

      return () => ipcRenderer.removeListener('reign:minimize-to-tray:changed', listener)
    }
  },
  gatewayService: {
    get: () => ipcRenderer.invoke('reign:gateway-service:get'),
    set: enabled => ipcRenderer.invoke('reign:gateway-service:set', enabled),
    onChanged: callback => {
      const listener = (_event: unknown, status: GatewayServiceStatus) => callback(status)
      ipcRenderer.on('reign:gateway-service:changed', listener)

      return () => ipcRenderer.removeListener('reign:gateway-service:changed', listener)
    }
  } satisfies GatewayServiceBridge,
  setDisableF12: blocked => ipcRenderer.send('reign:devtools:disable-f12', blocked),
  setF12ShortcutActive: active => ipcRenderer.send('reign:f12ShortcutActive', Boolean(active)),
  setF11ShortcutActive: active => ipcRenderer.send('reign:f11ShortcutActive', Boolean(active)),
  onF12Shortcut: (callback) => {
    const listener = (_event, input) => callback(input)
    ipcRenderer.on('reign:f12-shortcut', listener)

    return () => ipcRenderer.removeListener('reign:f12-shortcut', listener)
  },
  onF11Shortcut: callback => {
    const listener = (_event, input) => callback(input)
    ipcRenderer.on('reign:f11-shortcut', listener)

    return () => ipcRenderer.removeListener('reign:f11-shortcut', listener)
  },
  setArchiveUndoShortcutActive: active => ipcRenderer.send('reign:archiveUndoShortcutActive', Boolean(active)),
  onUndoShortcut: callback => {
    const listener = (_event: Electron.IpcRendererEvent, source?: 'menu') => callback(source)
    ipcRenderer.on('reign:undo-shortcut', listener)

    return () => ipcRenderer.removeListener('reign:undo-shortcut', listener)
  },
  setPreviewSelectAllActive: active => ipcRenderer.send('reign:previewSelectAllActive', Boolean(active)),
  onPreviewSelectAll: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:preview-select-all', listener)

    return () => ipcRenderer.removeListener('reign:preview-select-all', listener)
  },
  setPreviewShortcutActive: active => ipcRenderer.send('reign:previewShortcutActive', Boolean(active)),
  setPreviewGuestMachine: (webContentsId, machine, tabId) =>
    ipcRenderer.send('reign:preview-guest-machine', webContentsId, machine, tabId),
  setPreviewGuestHidden: (webContentsId, hidden) =>
    ipcRenderer.send('reign:preview-guest-hidden', { webContentsId, hidden: Boolean(hidden) }),
  beginPreviewGuestActivity: webContentsId => ipcRenderer.invoke('reign:preview-guest-activity:begin', webContentsId),
  endPreviewGuestActivity: token => ipcRenderer.invoke('reign:preview-guest-activity:end', token),
  executePreviewGuestScript: (token, code) => ipcRenderer.invoke('reign:preview-guest-activity:script', token, code),
  onPreviewSignIn: callback => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PreviewSignInEvent) => callback(payload)
    ipcRenderer.on('reign:preview-sign-in', listener)

    return () => ipcRenderer.removeListener('reign:preview-sign-in', listener)
  },
  answerPreviewSignIn: (webContentsId, id, reply) =>
    ipcRenderer.invoke('reign:preview-sign-in:answer', webContentsId, id, reply),
  onPreviewLeave: callback => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PreviewLeaveEvent) => callback(payload)
    ipcRenderer.on('reign:preview-leave', listener)

    return () => ipcRenderer.removeListener('reign:preview-leave', listener)
  },
  startPreviewPrint: (webContentsId, by) => ipcRenderer.invoke('reign:preview-print:start', webContentsId, by),
  notePreviewPrint: (webContentsId, notice) => ipcRenderer.send('reign:preview-print', webContentsId, notice),
  onPreviewPageKey: callback => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PageKeyEvent) => callback(payload)
    ipcRenderer.on('reign:preview-page-key', listener)

    return () => ipcRenderer.removeListener('reign:preview-page-key', listener)
  },
  onPreviewPageIcon: callback => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PageIconEvent) => callback(payload)
    ipcRenderer.on('reign:preview-page-icon', listener)

    return () => ipcRenderer.removeListener('reign:preview-page-icon', listener)
  },
  announcePreviewNavigation: (webContentsId, notice) =>
    ipcRenderer.send('reign:preview-leave:navigation', webContentsId, notice),
  repeatPreviewStep: (webContentsId, question) =>
    ipcRenderer.invoke('reign:preview-leave:step', webContentsId, question),
  previewPagesUnsaved: (webContentsIds, poppedTabIds) =>
    ipcRenderer.invoke('reign:preview-leave:unsaved', webContentsIds, poppedTabIds),
  onPreviewPermission: callback => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PreviewPermissionEvent) => callback(payload)
    ipcRenderer.on('reign:preview-permission', listener)

    return () => ipcRenderer.removeListener('reign:preview-permission', listener)
  },
  answerPreviewPermission: (webContentsId, id, allow) =>
    ipcRenderer.invoke('reign:preview-permission:answer', webContentsId, id, allow),
  stopPreviewCapture: webContentsId => ipcRenderer.invoke('reign:preview-permission:stop', webContentsId),
  acceptPreviewCertificate: webContentsId => ipcRenderer.invoke('reign:preview-certificate:accept', webContentsId),
  readPreviewGuestFrame: (webContentsId, steps, code) =>
    ipcRenderer.invoke('reign:preview-guest-frame:read', webContentsId, steps, code),
  syncPreviewSignins: request => ipcRenderer.invoke('reign:preview-signins:sync', request),
  migratePreviewSigninsForProfile: (request: { oldProfile: string; newProfile: string }) =>
    ipcRenderer.invoke('reign:preview-signins:profile-renamed', request),
  dropPreviewSigninsForProfile: (request: { profile: string }) =>
    ipcRenderer.invoke('reign:preview-signins:profile-deleted', request),
  openExternal: url => ipcRenderer.invoke('reign:openExternal', url),
  freeTierChallenge: {
    // Load the account service's challenge page in a hidden window (revealed
    // only if the page asks for the human). Resolves with how it ended.
    run: request => ipcRenderer.invoke('reign:freeTierChallenge:run', request)
  },
  mcpOauth: {
    // One-shot loopback listener for MCP OAuth against remote backends: bind
    // on this machine, hand redirectUri to mcp.servers.oauth.start, then wait
    // for the provider redirect and relay code/state via oauth.callback.
    listen: () => ipcRenderer.invoke('reign:mcp-oauth:listen'),
    wait: (id, timeoutMs) => ipcRenderer.invoke('reign:mcp-oauth:wait', id, timeoutMs),
    cancel: id => ipcRenderer.invoke('reign:mcp-oauth:cancel', id)
  },
  openPreviewInBrowser: url => ipcRenderer.invoke('reign:openPreviewInBrowser', url),
  reachPreviewUrl: (url, owner) => ipcRenderer.invoke('reign:preview:reach', url, owner),
  getConnectionTarget: profile => ipcRenderer.invoke('reign:connection:target', profile),
  setActiveConnectionRoute: route => ipcRenderer.send('reign:connection:active-route', route),
  fetchLinkTitle: url => ipcRenderer.invoke('reign:fetchLinkTitle', url),
  resolveFavicon: url => ipcRenderer.invoke('reign:resolveFavicon', url),
  sanitizeWorkspaceCwd: cwd => ipcRenderer.invoke('reign:workspace:sanitize', cwd),
  settings: {
    getDefaultProjectDir: () => ipcRenderer.invoke('reign:setting:defaultProjectDir:get'),
    setDefaultProjectDir: dir => ipcRenderer.invoke('reign:setting:defaultProjectDir:set', dir),
    pickDefaultProjectDir: () => ipcRenderer.invoke('reign:setting:defaultProjectDir:pick')
  },
  preparedSubmissions: {
    read: () => ipcRenderer.invoke('reign:prepared-submissions:read'),
    update: (key, entry) => ipcRenderer.invoke('reign:prepared-submissions:update', key, entry),
    compareAndSet: (key, expected, entry) =>
      ipcRenderer.invoke('reign:prepared-submissions:compare-and-set', key, expected, entry)
  },
  zoom: {
    // Current zoom of this window, as { level, percent }.
    get: () => ipcRenderer.invoke('reign:zoom:get'),
    // Synchronous zoom factor (1 = 100%). Coordinate math needs it in the
    // same tick as the event it converts, so no IPC round-trip here.
    factor: () => webFrame.getZoomFactor(),
    setPercent: percent => ipcRenderer.send('reign:zoom:set-percent', percent),
    // Fires on every zoom change, including the Ctrl/Cmd +/-/0 shortcuts,
    // so the settings UI can stay in sync with the keyboard.
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:zoom:changed', listener)

      return () => ipcRenderer.removeListener('reign:zoom:changed', listener)
    }
  },
  // Zoom of one Browser page, separate from the window zoom above.
  pageZoom: {
    get: webContentsId => ipcRenderer.invoke('reign:page-zoom:get', webContentsId),
    change: (webContentsId, action) => ipcRenderer.send('reign:page-zoom:change', webContentsId, action),
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:page-zoom:changed', listener)

      return () => ipcRenderer.removeListener('reign:page-zoom:changed', listener)
    }
  },
  revealLogs: () => ipcRenderer.invoke('reign:logs:reveal'),
  takeCrashRecoveryNotices: () => ipcRenderer.invoke('reign:crash-notice:take'),
  getRecentLogs: () => ipcRenderer.invoke('reign:logs:recent'),
  // Fire-and-forget: persists a renderer error-boundary catch (with component
  // stack) to desktop.log so crashes survive the window (#79428).
  reportRendererError: report => ipcRenderer.send('reign:logs:renderer-error', report),
  logLine: (line: string): void => ipcRenderer.send('reign:logs:renderer-line', line),
  readDir: dirPath => ipcRenderer.invoke('reign:fs:readDir', dirPath),
  gitRoot: startPath => ipcRenderer.invoke('reign:fs:gitRoot', startPath),
  revealPath: targetPath => ipcRenderer.invoke('reign:fs:reveal', targetPath),
  openDir: dirPath => ipcRenderer.invoke('reign:fs:openDir', dirPath),
  desktopPluginsRoot: () => ipcRenderer.invoke('reign:fs:desktopPluginsRoot'),
  reconcileDesktopPlugins: async () => (await ipcRenderer.invoke('reign:fs:reconcileDesktopPlugins')).published,
  reconcileDesktopPluginsReport: () => ipcRenderer.invoke('reign:fs:reconcileDesktopPlugins'),
  adoptDesktopHalf: payload => ipcRenderer.invoke('reign:fs:adoptDesktopHalf', payload),
  logsRoot: (profile?: string) => ipcRenderer.invoke('reign:fs:logsRoot', profile),
  renamePath: (targetPath, newName) => ipcRenderer.invoke('reign:fs:rename', targetPath, newName),
  writeTextFile: (filePath, content) => ipcRenderer.invoke('reign:fs:writeText', filePath, content),
  trashPath: targetPath => ipcRenderer.invoke('reign:fs:trash', targetPath),
  pluginFiles: {
    request: (pluginId, labels) => ipcRenderer.invoke('reign:pluginFiles:request', pluginId, labels),
    grants: pluginId => ipcRenderer.invoke('reign:pluginFiles:grants', pluginId),
    revoke: (pluginId, folderId) => ipcRenderer.invoke('reign:pluginFiles:revoke', pluginId, folderId),
    op: (pluginId, request) => ipcRenderer.invoke('reign:pluginFiles:op', pluginId, request),
    onChanged: callback => {
      const listener = (_event, change) => callback(change)
      ipcRenderer.on('reign:pluginFiles:changed', listener)

      return () => ipcRenderer.removeListener('reign:pluginFiles:changed', listener)
    }
  },
  git: {
    worktreeList: repoPath => ipcRenderer.invoke('reign:git:worktreeList', repoPath),
    worktreeAdd: (repoPath, options) => ipcRenderer.invoke('reign:git:worktreeAdd', repoPath, options),
    worktreeRemove: (repoPath, worktreePath, options) =>
      ipcRenderer.invoke('reign:git:worktreeRemove', repoPath, worktreePath, options),
    branchSwitch: (repoPath, branch) => ipcRenderer.invoke('reign:git:branchSwitch', repoPath, branch),
    branchList: repoPath => ipcRenderer.invoke('reign:git:branchList', repoPath),
    baseBranchList: repoPath => ipcRenderer.invoke('reign:git:baseBranchList', repoPath),
    repoStatus: repoPath => ipcRenderer.invoke('reign:git:repoStatus', repoPath),
    fileDiff: (repoPath, filePath) => ipcRenderer.invoke('reign:git:fileDiff', repoPath, filePath),
    scanRepos: (roots, options) => ipcRenderer.invoke('reign:git:scanRepos', roots, options),
    review: {
      list: (repoPath, scope, baseRef) => ipcRenderer.invoke('reign:git:review:list', repoPath, scope, baseRef),
      diff: (repoPath, filePath, scope, baseRef, staged) =>
        ipcRenderer.invoke('reign:git:review:diff', repoPath, filePath, scope, baseRef, staged),
      stage: (repoPath, filePath) => ipcRenderer.invoke('reign:git:review:stage', repoPath, filePath),
      unstage: (repoPath, filePath) => ipcRenderer.invoke('reign:git:review:unstage', repoPath, filePath),
      revert: (repoPath, filePath) => ipcRenderer.invoke('reign:git:review:revert', repoPath, filePath),
      revParse: (repoPath, ref) => ipcRenderer.invoke('reign:git:review:revParse', repoPath, ref),
      commit: (repoPath, message, push) => ipcRenderer.invoke('reign:git:review:commit', repoPath, message, push),
      commitContext: repoPath => ipcRenderer.invoke('reign:git:review:commitContext', repoPath),
      push: repoPath => ipcRenderer.invoke('reign:git:review:push', repoPath),
      shipInfo: repoPath => ipcRenderer.invoke('reign:git:review:shipInfo', repoPath),
      prList: (repoPath, branches, numbers) =>
        ipcRenderer.invoke('reign:git:review:prList', repoPath, branches, numbers),
      createPr: repoPath => ipcRenderer.invoke('reign:git:review:createPr', repoPath)
    }
  },
  terminal: {
    attach: id => ipcRenderer.invoke('reign:terminal:attach', id),
    cwd: id => ipcRenderer.invoke('reign:terminal:cwd', id),
    dispose: id => ipcRenderer.invoke('reign:terminal:dispose', id),
    resize: (id, size) => ipcRenderer.invoke('reign:terminal:resize', id, size),
    start: options => ipcRenderer.invoke('reign:terminal:start', options),
    write: (id, data) => ipcRenderer.invoke('reign:terminal:write', id, data),
    onData: (id, callback) => {
      const channel = `reign:terminal:${id}:data`
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on(channel, listener)

      return () => ipcRenderer.removeListener(channel, listener)
    },
    onExit: (id, callback) => {
      const channel = `reign:terminal:${id}:exit`
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on(channel, listener)

      return () => ipcRenderer.removeListener(channel, listener)
    }
  },
  userDevice: {
    ...(launchFlags?.remoteOnlyBackend === true
      ? {
          ripgrep: (action: string) => ipcRenderer.invoke('reign:light-ripgrep', action),
          tools: (action: string) => ipcRenderer.invoke('reign:light-tools', action)
        }
      : {}),
    state: () => ipcRenderer.invoke('reign:user-device:state'),
    setMode: (...args) => ipcRenderer.invoke('reign:user-device:set-mode', ...args),
    forgetAgent: (agent, renamedTo) => ipcRenderer.invoke('reign:user-device:forget-agent', agent, renamedTo),
    authorize: (params, agent, consented) =>
      ipcRenderer.invoke('reign:user-device:authorize', params, agent, consented === true),
    exec: (params, agent) => ipcRenderer.invoke('reign:user-device:exec', params, agent),
    cancel: (params, agent) => ipcRenderer.invoke('reign:user-device:cancel', params, agent),
    release: (params, agent) => ipcRenderer.invoke('reign:user-device:release', params, agent),
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:user-device:changed', listener)

      return () => ipcRenderer.removeListener('reign:user-device:changed', listener)
    }
  } satisfies UserDeviceBridge,
  onClosePreviewRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:close-preview-requested', listener)

    return () => ipcRenderer.removeListener('reign:close-preview-requested', listener)
  },
  onPreviewGuestOpenTab: callback => {
    const listener = (_event, request) => callback(request)
    ipcRenderer.on('reign:preview-guest-open-tab', listener)

    return () => ipcRenderer.removeListener('reign:preview-guest-open-tab', listener)
  },
  // `inFront` says whether the page behind the popup is; only then may it take the focus.
  onPreviewGuestPopup: inFront => {
    const listener = (_event, guestId) => inFront(guestId) && ipcRenderer.send('reign:preview-guest-popup', guestId)
    ipcRenderer.on('reign:preview-guest-popup', listener)

    return () => ipcRenderer.removeListener('reign:preview-guest-popup', listener)
  },
  onPreviewNav: callback => {
    const listener = (_event, command, requestId?: unknown) => {
      const claimed = callback(command) === true

      if (typeof requestId === 'number') {
        ipcRenderer.send('reign:preview-nav-result', requestId, claimed)
      }
    }

    ipcRenderer.on('reign:preview-nav', listener)

    return () => ipcRenderer.removeListener('reign:preview-nav', listener)
  },
  onOpenFolderRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:open-folder-requested', listener)

    return () => ipcRenderer.removeListener('reign:open-folder-requested', listener)
  },
  onOpenUpdatesRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:open-updates', listener)

    return () => ipcRenderer.removeListener('reign:open-updates', listener)
  },
  onDeepLink: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:deep-link', listener)

    return () => ipcRenderer.removeListener('reign:deep-link', listener)
  },
  signalDeepLinkReady: () => ipcRenderer.invoke('reign:deep-link-ready'),
  // A pop-out's Sign in to Nous: the main window runs it (electron/cloud-signin-window.ts).
  requestCloudSignIn: () => ipcRenderer.send('reign:cloud-signin:request'),
  takeCloudSignInRequest: () => ipcRenderer.invoke('reign:cloud-signin:take'),
  onCloudSignInRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:cloud-signin:start', listener)

    return () => ipcRenderer.removeListener('reign:cloud-signin:start', listener)
  },
  // The main window's sign-in succeeded: every window hears it (a parked Cloud machine redials).
  cloudSignInDone: () => ipcRenderer.send('reign:cloud-signin:done'),
  onCloudSignedIn: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:cloud-signin:signed-in', listener)

    return () => ipcRenderer.removeListener('reign:cloud-signin:signed-in', listener)
  },
  probePluginRepo: payload => ipcRenderer.invoke('reign:plugin:probe', payload),
  installDesktopPlugin: payload => ipcRenderer.invoke('reign:plugin:installDesktop', payload),
  followDesktopHalf: payload => ipcRenderer.invoke('reign:plugin:followDesktopHalf', payload),
  removeDesktopPlugin: payload => ipcRenderer.invoke('reign:plugin:removeDesktop', payload),
  onWindowStateChanged: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:window-state-changed', listener)

    return () => ipcRenderer.removeListener('reign:window-state-changed', listener)
  },
  onFocusSession: callback => {
    const listener = (_event, sessionId) => callback(sessionId)
    ipcRenderer.on('reign:focus-session', listener)

    return () => ipcRenderer.removeListener('reign:focus-session', listener)
  },
  onNotificationAction: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:notification-action', listener)

    return () => ipcRenderer.removeListener('reign:notification-action', listener)
  },
  onNotificationActivate: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:notification-activate', listener)

    return () => ipcRenderer.removeListener('reign:notification-activate', listener)
  },
  onExternalOpenFailed: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:external-open-failed', listener)

    return () => ipcRenderer.removeListener('reign:external-open-failed', listener)
  },
  onPreviewFileChanged: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:preview-file-changed', listener)

    return () => ipcRenderer.removeListener('reign:preview-file-changed', listener)
  },
  onBackendExit: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:backend-exit', listener)

    return () => ipcRenderer.removeListener('reign:backend-exit', listener)
  },
  // Soft gateway-mode apply finished tearing down the primary backend. Renderer
  // should wipe session lists + re-dial without a window reload. `detail.profile`
  // names the one profile whose route moved (a plugin's setProfileBackend);
  // `detail.renamed` is an agent another window renamed.
  onConnectionApplied: callback => {
    const listener = (_event, detail) => callback(detail && typeof detail === 'object' ? detail : {})
    ipcRenderer.on('reign:connection:applied', listener)

    return () => ipcRenderer.removeListener('reign:connection:applied', listener)
  },
  onPowerResume: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:power-resume', listener)

    return () => ipcRenderer.removeListener('reign:power-resume', listener)
  },
  // AC ↔ battery transitions; renderers slow their backstop polls on battery.
  getOnBattery: () => ipcRenderer.invoke('reign:power-battery:get'),
  onBatteryChanged: callback => {
    const listener = (_event, onBattery) => callback(Boolean(onBattery))
    ipcRenderer.on('reign:power-battery', listener)

    return () => ipcRenderer.removeListener('reign:power-battery', listener)
  },
  // Whether the user is at this computer, by the OS idle clock where one is trustworthy.
  presence: {
    get: () => ipcRenderer.invoke('reign:presence:get'),
    onChange: callback => {
      const listener = (_event, snapshot) => callback(snapshot)
      ipcRenderer.on('reign:presence', listener)

      return () => ipcRenderer.removeListener('reign:presence', listener)
    }
  },
  onBootProgress: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:boot-progress', listener)

    return () => ipcRenderer.removeListener('reign:boot-progress', listener)
  },
  // First-launch bootstrap progress -- emitted by the install.ps1 stage
  // runner in main.ts (apps/desktop/electron/bootstrap-runner.ts).
  // Renderer's install overlay subscribes to live events and queries the
  // current snapshot via getBootstrapState() to recover after a devtools
  // reload mid-bootstrap.
  getBootstrapState: () => ipcRenderer.invoke('reign:bootstrap:get'),
  probeLocalBackend: () => ipcRenderer.invoke('reign:local-backend:probe'),
  continueBootstrapLocal: () => ipcRenderer.invoke('reign:bootstrap:continue-local'),
  recycleBackend: profile => ipcRenderer.invoke('reign:backend:recycle', profile),
  resetBootstrap: () => ipcRenderer.invoke('reign:bootstrap:reset'),
  updateHold: {
    recheck: () => ipcRenderer.invoke('reign:update-hold:recheck'),
    quit: () => ipcRenderer.invoke('reign:update-hold:quit'),
    startAnyway: (request: { holdId: string; confirmed: true }) =>
      ipcRenderer.invoke('reign:update-hold:start-anyway', request)
  },
  repairBootstrap: () => ipcRenderer.invoke('reign:bootstrap:repair'),
  cancelBootstrap: () => ipcRenderer.invoke('reign:bootstrap:cancel'),
  onBootstrapEvent: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reign:bootstrap:event', listener)

    return () => ipcRenderer.removeListener('reign:bootstrap:event', listener)
  },
  getVersion: (scope?: { connectionId?: string; profile?: string }) => ipcRenderer.invoke('reign:version', scope),
  relaunchApp: () => ipcRenderer.invoke('reign:app:relaunch'),
  getMachineProfile: () => ipcRenderer.invoke('reign:machine:profile'),
  getRemoteDisplayReason: () => ipcRenderer.invoke('reign:get-remote-display-reason'),
  uninstall: {
    summary: () => ipcRenderer.invoke('reign:uninstall:summary'),
    run: mode => ipcRenderer.invoke('reign:uninstall:run', { mode }),
    openAppsSettings: () => ipcRenderer.invoke('reign:uninstall:openAppsSettings')
  },
  updates: {
    check: opts => ipcRenderer.invoke('reign:updates:check', opts),
    apply: opts => ipcRenderer.invoke('reign:updates:apply', opts),
    setChannel: name => ipcRenderer.invoke('reign:updates:channel:set', name),
    getPrestage: () => ipcRenderer.invoke('reign:updates:prestage:get'),
    setPrestage: enabled => ipcRenderer.invoke('reign:updates:prestage:set', enabled),
    onStatus: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:updates:status', listener)

      return () => ipcRenderer.removeListener('reign:updates:status', listener)
    },
    onProgress: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('reign:updates:progress', listener)

      return () => ipcRenderer.removeListener('reign:updates:progress', listener)
    },
    takePendingRun: () => ipcRenderer.invoke('reign:updates:metric:take'),
    ackPendingRun: sent => ipcRenderer.invoke('reign:updates:metric:ack', sent),
    onPendingRun: callback => {
      const listener = () => callback()
      ipcRenderer.on('reign:updates:metric:pending', listener)

      return () => ipcRenderer.removeListener('reign:updates:metric:pending', listener)
    }
  },
  desktopMetrics: {
    setEnabled: (on, profile) => ipcRenderer.invoke('reign:desktop-metrics:set-enabled', on, profile),
    takeRendererCrashes: () => ipcRenderer.invoke('reign:desktop-metrics:crash:take'),
    ackRendererCrashes: sent => ipcRenderer.invoke('reign:desktop-metrics:crash:ack', sent)
  },
  themes: {
    fetchMarketplace: id => ipcRenderer.invoke('reign:vscode-theme:fetch', id),
    searchMarketplace: query => ipcRenderer.invoke('reign:vscode-theme:search', query)
  },
  // Find-in-page (Ctrl/Cmd+F): delegates to Electron's
  // webContents.findInPage on the IPC sender's window so a Cmd+F pressed
  // in a secondary session window searches THAT window, not the primary.
  // `onFoundInPage` returns the unsubscribe fn; the renderer wires it via
  // `initFindInPageListener` in store/find-in-page.ts and tears it down
  // when the FindBar unmounts.
  findInPage: (query, options) => ipcRenderer.invoke('reign:find-in-page', query, options),
  stopFindInPage: () => ipcRenderer.invoke('reign:stop-find-in-page'),
  onFoundInPage: callback => {
    const listener = (_event, result) => callback(result)
    ipcRenderer.on('reign:found-in-page', listener)

    return () => ipcRenderer.removeListener('reign:found-in-page', listener)
  },
  // Main-process `before-input-event` forwards Ctrl/Cmd+F here so renderer
  // can open the FindBar even when the GTK compositor has already grabbed
  // the chord at the windowing layer (#81727).
  onOpenFindBarRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('reign:open-find-bar', listener)

    return () => ipcRenderer.removeListener('reign:open-find-bar', listener)
  }
})