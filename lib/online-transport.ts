import type { Transport } from './online-results'

// Metro selects the .native.ts implementation on phones. Web and static
// exports have no network adapter and never import native networking code.
export const onlineTransport: Transport | undefined = undefined
