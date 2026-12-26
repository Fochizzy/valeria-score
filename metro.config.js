const path = require('path')
// Sentry's wrapper around Expo's default Metro config. It injects debug IDs
// into bundles so stack traces symbolicate once sourcemaps are uploaded.
// With no Sentry DSN configured this behaves like the stock Expo config.
const { getSentryExpoConfig } = require('@sentry/react-native/metro')

const config = getSentryExpoConfig(__dirname)

// EXPO_PUBLIC_CARD_ART=off builds the app without any of the publisher's art.
// Every image under assets/ resolves to its original stand-in at the same path
// under assets/artfree/, so the publisher's files never enter the bundle and no
// screen needs to know. An image with no stand-in stops the build.
if (process.env.EXPO_PUBLIC_CARD_ART === 'off') {
  const { artFreeAssetPath } = require('./scripts/store/art-free-path')
  const assetsDir = path.join(__dirname, 'assets')
  const resolveRequest = config.resolver.resolveRequest

  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const resolution = (resolveRequest ?? context.resolveRequest)(context, moduleName, platform)

    if (resolution.type !== 'assetFiles') return resolution

    return {
      ...resolution,
      filePaths: resolution.filePaths.map((filePath) => artFreeAssetPath(assetsDir, filePath)),
    }
  }
}

module.exports = config
