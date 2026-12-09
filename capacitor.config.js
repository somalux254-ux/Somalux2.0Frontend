const config = {
  appId: 'com.somalux.app',
  appName: 'Somalux',
  webDir: 'build',
  bundledWebRuntime: false,
  ...(process.env.CAPACITOR_LIVE_RELOAD === 'true'
    ? {
        server: {
          url: process.env.CAPACITOR_LIVE_RELOAD_URL,
          cleartext: true,
        },
      }
    : {}),
        CapacitorUpdater: {
          autoUpdate: false,
          appReadyTimeout: 20000,
          autoDeleteFailed: true,
          autoDeletePrevious: true,
          resetWhenUpdate: true,
          statsUrl: '',
          httpsOnly: true,
        },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
    },
  },
};

module.exports = config;
