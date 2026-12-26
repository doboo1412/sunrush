import { chromium } from 'playwright'

// All checks use separate, temporary profiles and the same rendering backend.
export async function launchBrowser() {
  const args = ['--enable-gpu']
  if (process.platform === 'darwin') args.push('--use-angle=metal')
  const options = { headless:true, args }
  try {
    return { browser:await chromium.launch({ ...options, channel:'chrome' }), name:'Google Chrome' }
  } catch (chromeError) {
    try {
      return { browser:await chromium.launch(options), name:'Playwright Chromium' }
    } catch (chromiumError) {
      throw new Error('Chrome and Playwright Chromium are both unavailable.\n' +
        chromeError.message + '\n' + chromiumError.message)
    }
  }
}
