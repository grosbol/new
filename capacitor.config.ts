import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.noegleskab',
  appName: 'Nøgleskab',
  webDir: 'dist',
  // Capacitor logger ellers plugin-kald, og de kan indeholde adgangskoder
  loggingBehavior: 'none',
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { webContentsDebuggingEnabled: false },
}

export default config
