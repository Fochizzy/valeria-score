// app.json stays the base config. This file only adds what depends on the
// environment.
//
//   EXPO_PUBLIC_WEB_ORIGIN  address of the hosted web app. The installed app
//                           then opens its https join links (docs/web-hosting.md).
//   EXPO_WEB_OUTPUT=server  build the web app for EAS Hosting, which needs this
//                           output to serve /join/<any code>.
//   EXPO_PUBLIC_CARD_ART=off  the build without the publisher's art (see
//                           metro.config.js). Metro swaps the bundled images;
//                           this file swaps the app's name, icons, and splash.
//   EXPO_PUBLIC_PHOTO_SCORING=on  show photo scoring (lib/features.ts). Without
//                           it, the Android build does not ask for the camera.

const ART_FREE_NAME = 'Duke Scoring'
const ART_FREE_ICON = './assets/artfree/icon.png'

function withoutArt(config) {
  const rename = (value) =>
    typeof value === 'string' ? value.replaceAll('Valeria Score', ART_FREE_NAME) : value

  return {
    ...config,
    name: ART_FREE_NAME,
    icon: ART_FREE_ICON,
    splash: { ...config.splash, image: ART_FREE_ICON },
    // Permission prompts name the app, so they follow the new name.
    plugins: config.plugins.map((plugin) =>
      Array.isArray(plugin)
        ? [
            plugin[0],
            Object.fromEntries(
              Object.entries(plugin[1] ?? {}).map(([key, value]) => [key, rename(value)])
            ),
          ]
        : plugin
    ),
    ios: { ...config.ios, icon: ART_FREE_ICON },
    android: {
      ...config.android,
      icon: ART_FREE_ICON,
      adaptiveIcon: { ...config.android.adaptiveIcon, foregroundImage: ART_FREE_ICON },
    },
    web: { ...config.web, favicon: ART_FREE_ICON },
  }
}

function getWebHost(rawOrigin) {
  const value = String(rawOrigin ?? '').trim()
  if (!value) return ''

  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`)
    // Phones only verify https links on the default port.
    return url.protocol === 'https:' && !url.port ? url.hostname : ''
  } catch {
    return ''
  }
}

module.exports = ({ config }) => {
  const host = getWebHost(process.env.EXPO_PUBLIC_WEB_ORIGIN)

  if (host) {
    config.ios = {
      ...config.ios,
      associatedDomains: [...(config.ios?.associatedDomains ?? []), `applinks:${host}`],
    }
    config.android = {
      ...config.android,
      intentFilters: [
        ...(config.android?.intentFilters ?? []),
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host, pathPrefix: '/join/' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    }
  }

  if (process.env.EXPO_PUBLIC_PHOTO_SCORING !== 'on') {
    config.android = {
      ...config.android,
      blockedPermissions: [
        ...(config.android?.blockedPermissions ?? []),
        'android.permission.CAMERA',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
      ],
    }
  }

  if (process.env.EXPO_WEB_OUTPUT === 'server') {
    config.web = { ...config.web, output: 'server' }
  }

  return process.env.EXPO_PUBLIC_CARD_ART === 'off' ? withoutArt(config) : config
}
