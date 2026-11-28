// eslint-disable-next-line import/no-unresolved
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createDeleteAccountDeps } from './delete-account-deps.ts'
import {
  buildDeleteAccountJsonResponse,
  buildDeleteAccountOptionsResponse,
  getDeleteAccountErrorMessage,
} from './delete-account-http.ts'
import {
  authorizeDeleteAccountRequest,
  readDeleteAccountEnv,
} from './delete-account-request.ts'
import { deleteAccountAndData } from './delete-account-service.ts'

// @ts-expect-error Deno is available in the Supabase Edge Runtime, not the Expo app typecheck.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return buildDeleteAccountOptionsResponse()
  }

  try {
    const {
      supabaseUrl,
      supabaseAnonKey,
      supabaseServiceRoleKey,
    } = readDeleteAccountEnv(Deno.env)
    const authResult = await authorizeDeleteAccountRequest(req, {
      supabaseUrl,
      supabaseAnonKey,
      createClient,
    })

    if (authResult.kind === 'error') {
      return authResult.response
    }

    const admin = createClient(supabaseUrl, supabaseServiceRoleKey)

    await deleteAccountAndData(authResult.userId, createDeleteAccountDeps(admin))

    return buildDeleteAccountJsonResponse({ success: true }, 200)
  } catch (err: unknown) {
    return buildDeleteAccountJsonResponse(
      { error: getDeleteAccountErrorMessage(err) },
      500
    )
  }
})
