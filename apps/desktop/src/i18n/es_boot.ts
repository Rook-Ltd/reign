import type { TranslationOverrides } from './define-locale'

// The boot screen's copy (including the update-hold screen), composed by es.ts.
export const esBoot = {
  boot: {
    ready: 'Reign Desktop está listo',
    loadingDesktopHeadline: 'Cargando la app de escritorio…',
    loadingSubtitle: 'Se abrirá aquí en cuanto tu agente esté listo. Esto puede tardar un momento.',
    desktopBootFailedWithMessage: message => `Falló el arranque del escritorio: ${message}`,
    steps: {
      connectingGateway: 'Conectando el gateway de escritorio en vivo',
      loadingSettings: 'Cargando la configuración de Reign',
      loadingSessions: 'Cargando sesiones recientes',
      retryingRemoteBackend: 'Reconectando al backend remoto de Reign…',
      startingDesktopConnection: 'Iniciando la conexión de escritorio',
      startingReignDesktop: 'Iniciando Reign Desktop…'
    },
    // Los textos de arranque de la Webapp: una pestaña del navegador no nombra la app de escritorio (lib/boot-copy).
    webapp: {
      ready: 'Reign está listo',
      loadingHeadline: 'Cargando la app web…',
      steps: {
        startingConnection: 'Iniciando la conexión',
        startingReign: 'Iniciando Reign…'
      }
    },
    errors: {
      backgroundExited:
        'El servicio que ejecuta tus chats se cerró de forma inesperada. Reinícialo para continuar; tus chats y ajustes están a salvo.',
      backgroundExitedDuringStartup: 'Reign se detuvo justo después de iniciarse.',
      backendStopped: 'Reign dejó de funcionar en segundo plano',
      restartReign: 'Reiniciar Reign',
      openLogs: 'Abrir registros',
      desktopBootFailed: 'Reign no pudo iniciarse',
      gatewayConnectionLost: 'Reign perdió la conexión',
      gatewayConnectionLostDetail:
        'Seguimos intentando reconectar. Puedes seguir leyendo y escribiendo borradores. Si continúa, reconecta ahora o revisa los ajustes de conexión.',
      reconnectNow: 'Reconectar ahora',
      connectionSettings: 'Configuración de conexión',
      machineUpdating: machine => `Reign en ${machine} se está actualizando`,
      machineUpdatingDetail: 'Sus chats volverán a abrirse cuando termine la actualización. Reign se reconecta solo.',
      gatewayStopped: machine => (machine ? `Reign está detenido en ${machine}` : 'Reign está detenido en ese equipo'),
      gatewayStoppedDetail: 'Alguien lo detuvo allí, así que no vuelve a iniciarse solo. Inícialo cuando necesites sus chats.',
      startStoppedGateway: 'Iniciar Reign',
      gatewaySignInRequired: 'Tu Reign remoto cerró tu sesión',
      gatewaySignInRequiredDetail: 'Vuelve a iniciar sesión para reconectar. Tus chats y ajustes están a salvo.',
      signInAgain: 'Volver a iniciar sesión',
      machineSignedOut: machine => `Sesión cerrada en ${machine}`,
      ipcBridgeUnavailable: 'Reign Desktop no pudo comunicarse con su propia capa en segundo plano. Reinicia la app.'
    },
    causes: {
      exitedEarly: 'El servicio en segundo plano de Reign se detuvo justo después de iniciarse.',
      timedOut: 'El servicio en segundo plano de Reign no respondió a tiempo.',
      permission: 'Reign no pudo escribir en su carpeta de datos (problema de permisos).',
      diskFull: 'El disco está lleno, así que Reign no pudo iniciarse.',
      portInUse: 'Otro programa está usando el puerto de red que necesita Reign.',
      installMissing: 'Falta parte de la instalación de Reign. Elige Reparar instalación para restaurarla.',
      savedState: 'Esta versión de Reign no puede leer parte de tu trabajo guardado, así que no se inició.'
    },
    failure: {
      title: 'Reign no pudo iniciarse',
      description:
        'El servicio en segundo plano de Reign no arrancó. Prueba uno de los pasos de recuperación de abajo. Nada de esto elimina tus chats ni tus ajustes.',
      details: 'Detalles',
      remoteTitle: 'Se requiere iniciar sesión en el gateway remoto',
      remoteDescription:
        'Tu sesión del gateway remoto caducó. Inicia sesión de nuevo para reconectar. Esto no elimina tus chats ni tu configuración.',
      retry: 'Reintentar',
      repairInstall: 'Reparar instalación',
      useLocalGateway: 'Usar gateway local',
      gatewaySettings: 'Configuración del gateway',
      back: 'Atrás',
      openLogs: 'Abrir registros',
      repairHint: 'La reparación vuelve a ejecutar el instalador y puede tardar unos minutos en una máquina nueva.',
      savedStateGuide: 'Abrir la guía de recuperación',
      savedStateHint:
        'Si hace poco pasaste a una versión anterior de Reign, vuelve a instalar la más reciente. Si no, sigue la guía para restaurar tus chats de antes de la actualización.',
      remoteSignInHint: signInLabel =>
        `Cierra la sesión guardada del navegador remoto y abre ${signInLabel}. Usa el gateway local para cambiar al backend incluido.`,
      signOutAndSignIn: 'Cerrar sesión e iniciar sesión',
      remoteFailureHint: 'Revisa la URL e inicia sesión en Configuración del gateway, o cambia al gateway local.',
      cloudDownTitle: 'El agente de Nous Cloud no está disponible',
      cloudDownDescription:
        'El agente en la nube administrado por Nous al que se conecta este gateway devuelve un error de servidor. No se puede reiniciar desde aquí: revisa su estado, cambia al gateway local o pide ayuda.',
      cloudDownHint:
        'Los botones de abajo abren el Nous Portal (estado y controles de la instancia) y nuestro Discord para obtener ayuda.',
      cloudDownCheckPortal: 'Ver el estado en el Portal',
      cloudDownDiscord: 'Pedir ayuda en Discord',
      hideRecentLogs: 'Ocultar registros recientes',
      showRecentLogs: 'Mostrar registros recientes',
      signedInTitle: 'Sesión iniciada',
      signedInMessage: 'Reconectando con el gateway remoto…',
      signInIncompleteTitle: 'Inicio de sesión incompleto',
      signInIncompleteMessage: 'La ventana de inicio de sesión se cerró antes de que terminara la autenticación.',
      browserSignInIncompleteMessage: 'El inicio de sesión no se completó en el navegador.',
      signInFailed: 'No se pudo iniciar sesión',
      signInToRemoteGateway: 'Iniciar sesión en el gateway remoto',
      signInWithProvider: provider => `Iniciar sesión con ${provider}`,
      identityProvider: 'tu proveedor de identidad'
    },
    updateHold: {
      title: 'Una actualización anterior todavía retiene Reign',
      titleUnverified: 'Reign no puede confirmar que la última actualización terminó',
      description:
        'Reign espera antes de iniciar para no cargar archivos que una actualización quizá todavía esté cambiando. Se inicia solo en cuanto termine la retención.',
      heldByProcess: pid =>
        `La actualización (proceso ${pid}) terminó, pero un proceso que inició todavía retiene la instalación de Reign.`,
      heldUnknown: 'Una actualización terminó, pero un proceso que inició todavía retiene la instalación de Reign.',
      unverified:
        'El asistente de actualización no pudo comprobar quién tiene la instalación de Reign. Reign sigue comprobando.',
      since: time => `Esperando desde ${time}`,
      lastChecked: time => `Última comprobación ${time}`,
      recoveryHint:
        'Esto suele resolverse en unos minutos. Si no: cierra Reign, termina los procesos git o reign que queden (o reinicia el equipo) y vuelve a abrir Reign.',
      checkAgain: 'Comprobar de nuevo',
      quit: 'Salir de Reign',
      openLogs: 'Abrir registros',
      startAnyway: 'Iniciar de todos modos…',
      confirmTitle: '¿Iniciar Reign mientras la actualización todavía lo retiene?',
      confirmBody:
        'El proceso de actualización restante quizá siga cambiando archivos de Reign. Iniciar ahora puede cargar una instalación a medio actualizar, que puede no funcionar hasta que vuelvas a ejecutar la actualización. Reign registra esta decisión y deja el marcador de actualización en su lugar.',
      confirmKeepWaiting: 'Seguir esperando',
      confirmStart: 'Iniciar de todos modos',
      startAnywayRefused:
        'Lo que retiene la instalación cambió antes de que Reign pudiera iniciar. Revísalo e inténtalo de nuevo.'
    }
  }
} satisfies Pick<TranslationOverrides, 'boot'>
