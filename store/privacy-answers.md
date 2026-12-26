# Privacy answers for both stores

Taken from the code on December 26, 2026. Change them if the app starts to collect something new.

The app has no ads, no analytics or ad SDK, and no tracking. Crash reports exist only if you set
`EXPO_PUBLIC_SENTRY_DSN` for the store build. The answers below assume you do; if not, leave out
crash data in both forms.

## Apple: App Privacy

Do you collect data? **Yes.** Is any of it used for tracking? **No**, for every type.

| Data type | Purpose | Linked to the user |
|---|---|---|
| Name | App functionality | Yes |
| Email address | App functionality | Yes |
| User ID | App functionality | Yes |
| Device ID (notification token) | App functionality | Yes |
| Gameplay content (scores, dukes, results) | App functionality | Yes |
| Photos or videos (card photos) | App functionality | No |
| Crash data | App functionality | Yes |

These match `privacyManifests` in `app.json`. Card photos count as collected because Anthropic may keep
them for up to 30 days, although we do not store them.

Not collected: location, contacts, health, payment, browsing or search history, messages, audio, advertising data.

## Google: Data safety

- Does the app collect or share required user data types? **Yes, collects.**
- Is all data encrypted in transit? **Yes.**
- Can users create an account? **Yes, with username and password** (email is the username).
- Account deletion address: `https://{{WEB_DOMAIN}}/support.html#delete-account`
- Can users ask for some data to be deleted without deleting the account? **Yes**, same address.

| Data type | Collected | Shared | Required or optional | Purpose |
|---|---|---|---|---|
| Name | Yes | No | Required | App functionality, account management |
| Email address | Yes | No | Optional: joining a table needs no account | App functionality, account management |
| User IDs | Yes | No | Required | App functionality, account management |
| Photos | Yes | No | Optional | App functionality |
| Other user-generated content (scores, results, guest names) | Yes | No | Required | App functionality |
| Crash logs | Yes | No | Required | App functionality |
| Device or other IDs (notification token) | Yes | No | Optional | App functionality |

None of it is processed only in memory. "Shared" is No because Supabase, Anthropic, Expo, and Sentry process
data for you as service providers, which Google does not count as sharing. Names and scores that other players
see are part of what the user asks the app to do.

## Permissions

| Permission | Why |
|---|---|
| Camera | To photograph cards for scoring. Asked for only when the user taps the photo button |
| Photos | The user picks card photos with the system picker. Android needs no media permission for this |
| Notifications | To say that a game has finished. Optional |

Google's photo and video permission form should not appear: `READ_MEDIA_IMAGES` and its relatives are blocked in `app.json`.
If it does appear, an old build is still active on some track; replace it.
