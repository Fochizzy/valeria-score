import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { KNOWN_CARD_NAMES } from '../_shared/tableau/catalog.ts'
import { readPhoto } from '../_shared/tableau/read-photo.ts'
import {
  errorResponse,
  MAX_BODY_BYTES,
  readConfig,
  ReadError,
  readTableau,
} from './read-tableau-service.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

/** Stops reading at the limit, whatever Content-Length says. */
async function readLimitedJson(req: Request): Promise<unknown> {
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES ? Infinity : 0
  if (size === 0 && req.body) {
    for await (const chunk of req.body) {
      size += chunk.byteLength
      if (size > MAX_BODY_BYTES) break
      chunks.push(chunk)
    }
  }
  if (size > MAX_BODY_BYTES) throw new ReadError('photo_too_large', 'The photos are too large.')
  try {
    return await new Response(new Blob(chunks)).json()
  } catch {
    throw new ReadError('bad_request', 'The request is not valid JSON.')
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (req.method !== 'POST') throw new ReadError('bad_request', 'Use POST.')
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) throw new ReadError('not_signed_in', 'Sign in or join a table first.')

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const config = readConfig((name) => Deno.env.get(name))
    const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })
    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    const result = await readTableau(() => readLimitedJson(req), {
      config,
      getUserId: async () => {
        const { data, error } = await userClient.auth.getUser()
        return error ? null : data.user?.id ?? null
      },
      canAccessSession: async (sessionId) => {
        const { data, error } = await userClient.rpc('can_access_game_session', {
          p_session_id: sessionId,
        })
        if (error) throw new Error('can_access_game_session failed')
        return data === true
      },
      claim: async ({ userId, sessionId, photos }) => {
        const { data, error } = await admin.rpc('claim_tableau_scan', {
          p_user_id: userId,
          p_session_id: sessionId,
          p_photos: photos,
          p_user_limit: config.limits.user,
          p_session_limit: config.limits.session,
          p_app_limit: config.limits.app,
        })
        if (error) {
          console.error(JSON.stringify({ event: 'claim_tableau_scan_failed', code: error.code }))
          // The function is deployed before the migration is applied. Refuse
          // then, rather than read photos without a limit.
          if (['PGRST202', '42883', '42P01'].includes(error.code)) return null
          throw new Error('claim_tableau_scan failed')
        }
        return {
          allowed: data?.allowed === true,
          reason: data?.reason ?? null,
          retryAfterSeconds: data?.retry_after_seconds ?? null,
        }
      },
      readPhoto: (photo, signal) => {
        const anthropic = new Anthropic({ apiKey: config.apiKey, maxRetries: 1 })
        return readPhoto(photo, config.reader, KNOWN_CARD_NAMES, async (request) => {
          const response = await anthropic.beta.messages.create(request, {
            signal,
            timeout: config.timeoutMs,
          })
          const { usage } = response
          console.log(
            JSON.stringify({
              event: 'read_tableau_usage',
              model: response.model,
              stop: response.stop_reason,
              input: usage.input_tokens,
              cacheRead: usage.cache_read_input_tokens,
              cacheWrite: usage.cache_creation_input_tokens,
              output: usage.output_tokens,
            })
          )
          return response
        })
      },
      log: (entry) => console.log(JSON.stringify(entry)),
    })

    return jsonResponse(result, 200)
  } catch (error) {
    if (!(error instanceof ReadError)) {
      const name = error instanceof Error ? `${error.name}: ${error.message}` : 'unknown'
      console.error(JSON.stringify({ event: 'read_tableau_error', name }))
    }
    const { status, body } = errorResponse(error)
    return jsonResponse(body, status)
  }
})
