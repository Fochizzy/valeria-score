import { ScrollViewStyleReset } from 'expo-router/html'
import { type PropsWithChildren } from 'react'

// iPhone Safari zooms the whole page into any text field whose font is under
// 16px, and many of the app's inputs are 14-15px. Adding maximum-scale=1 on
// iOS stops that jump; iOS still lets people pinch-zoom (it ignores the cap
// for gestures). Android browsers would honor the cap and lose pinch-zoom,
// so it is added on iOS only, before first paint.
const IOS_INPUT_ZOOM_GUARD = `
(function () {
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIOS) return;
  var viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) viewport.setAttribute('content', viewport.getAttribute('content') + ', maximum-scale=1');
})();
`

/**
 * Custom HTML shell for the web build (used at static render time only).
 * Paints the document dark before the JS bundle loads, adds share/SEO meta,
 * makes the site installable on an iPhone home screen (full screen, with the
 * notch and home bar handled by the app's safe-area insets), and restores a
 * visible keyboard-focus ring that react-native-web hides.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* viewport-fit=cover lets the page draw under the notch and home
            bar; SafeAreaView in app/_layout.tsx pads content back inside. */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <script dangerouslySetInnerHTML={{ __html: IOS_INPUT_ZOOM_GUARD }} />

        <title>Valeria Score</title>
        <meta
          name="description"
          content="A fan-made score keeper for Valeria: Card Kingdoms. Live table sessions, duke picks, solo mode, and stats for every game night."
        />
        <meta name="theme-color" content="#0A0F1E" />
        <meta name="color-scheme" content="dark" />
        {/* Scores and join codes are numbers: stop iOS turning them into
            phone-number links. */}
        <meta name="format-detection" content="telephone=no" />

        {/* Add to Home Screen: opens full screen like an app. */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Valeria Score" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />

        <meta property="og:type" content="website" />
        <meta property="og:title" content="Valeria Score" />
        <meta
          property="og:description"
          content="Track every final score for Valeria: Card Kingdoms — live table sessions, duke stats, and solo mode."
        />
        <meta property="og:image" content="/og-image.jpg" />
        <meta name="twitter:card" content="summary_large_image" />

        <ScrollViewStyleReset />

        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body {
                background-color: #0A0F1E;
                /* No rubber-band bounce of the whole page on iPhone; the
                   app's own scroll views still scroll. */
                overscroll-behavior: none;
                -webkit-text-size-adjust: 100%;
              }
              * {
                -webkit-tap-highlight-color: transparent;
              }
              /* react-native-web suppresses outlines; restore them for
                 keyboard users without affecting mouse clicks. */
              *:focus-visible {
                outline: 2px solid #8E72FF;
                outline-offset: 2px;
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
