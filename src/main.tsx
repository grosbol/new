import '@fontsource-variable/instrument-sans/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { fillRequest } from './core/autofill'
import { clearExports } from './core/files'
import { installArgon2 } from './core/kdf'
import { isNative } from './core/store'
import { t } from './i18n'
import { App } from './ui/App'
import { toast } from './ui/common'

installArgon2()

if (isNative) {
  // Skjuler indholdet i app-skifteren. På Android blokeres skærmbilleder også.
  void import('@capacitor/privacy-screen').then(({ PrivacyScreen }) => PrivacyScreen.enable())
  void clearExports()
} else {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      onNeedRefresh: () => toast(t('updateReady'), { action: { label: t('reload'), run: () => void update(true) }, sticky: true }),
    })
  })
}

void fillRequest().then((request) => createRoot(document.getElementById('root')!).render(<App request={request} />))
