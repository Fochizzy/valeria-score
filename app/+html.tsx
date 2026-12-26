import { ScrollViewStyleReset } from 'expo-router/html'
import { type PropsWithChildren } from 'react'

// The join page has to answer a tap before the app's scripts have loaded, and
// React replaces the static page while it starts, which would drop a tap or a
// half-typed name. So on /join/<code> this script puts a copy of the static
// form on top (#join-shell) and handles it until app/join/[code].tsx takes
// over and removes it. A phone that already has a session sees "Joining the
// table" in place of the form.
const joinPageScript = `
(function () {
  var match = /^\\/join\\/([A-Za-z0-9]{6})\\/?$/.exec(location.pathname);
  var root = document.getElementById('root');
  if (!match || !root) return;

  var page = document.documentElement;
  var shell = root.cloneNode(true);
  var form = shell.querySelector('#join-form');
  if (!form) return;

  try {
    for (var i = 0; i < localStorage.length; i++) {
      if (/^sb-.+-auth-token$/.test(localStorage.key(i))) page.classList.add('join-returning');
    }
  } catch (error) {}

  // A guest's own link: the guest has a name already, so nothing to fill in.
  if (/[?&]guest=/.test(location.search)) page.classList.add('join-returning');

  shell.id = 'join-shell';
  form.querySelector('#join-header [dir=auto]:last-of-type').textContent = 'Table ' + match[1].toUpperCase();
  // One form on the page at a time. React draws its own later.
  root.inert = true;
  root.querySelector('#join-form input').remove();
  document.body.appendChild(shell);

  var input = shell.querySelector('input');
  var bridge = (window.__joinPage = {
    pending: null,
    onAction: null,
    name: function () { return input.value; },
    showForm: function () {
      page.classList.remove('join-returning');
      // Let the backdrop behind the copy show through.
      for (var el = form.parentElement; el; el = el === shell ? null : el.parentElement) {
        el.style.backgroundColor = 'transparent';
      }
    },
    remove: function () {
      shell.remove();
      root.inert = false;
      page.classList.remove('join-returning');
      window.__joinPage = null;
    }
  });

  function act(action) {
    if (bridge.onAction) return bridge.onAction(action);
    bridge.pending = action;
    page.classList.add('join-returning');
  }
  shell.querySelector('#join-submit').addEventListener('click', function () { act('join'); });
  shell.querySelector('#join-login').addEventListener('click', function () { act('login'); });
  shell.querySelector('#join-app').addEventListener('click', function () {
    location.href = 'valeriascore://join/' + match[1].toUpperCase();
  });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.isComposing) act('join');
  });
})();
`

/**
 * Custom HTML shell for the web build (used at static render time only).
 * Paints the document dark before the JS bundle loads, adds share/SEO meta
 * (the title comes from components/PageTitle.web.tsx),
 * and restores a visible keyboard-focus ring that react-native-web hides.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />

        <meta
          name="description"
          content="A fan-made score keeper for Valeria: Card Kingdoms. Live table sessions, duke picks, solo mode, and stats for every game night."
        />
        <meta name="theme-color" content="#0A0F1E" />
        <meta name="color-scheme" content="dark" />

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
              }
              /* react-native-web suppresses outlines; restore them for
                 keyboard users without affecting mouse clicks. */
              *:focus-visible {
                outline: 2px solid #8E72FF;
                outline-offset: 2px;
              }
              #join-shell { position: fixed; inset: 0; z-index: 10; display: flex; }
              #root[inert] #join-form, #root[inert] #join-wait { visibility: hidden; }
              .join-returning #join-form { display: none; }
              html:not(.join-returning) #join-wait { display: none; }
            `,
          }}
        />
      </head>
      <body>
        {children}
        <script dangerouslySetInnerHTML={{ __html: joinPageScript }} />
      </body>
    </html>
  )
}
