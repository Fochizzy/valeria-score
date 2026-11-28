export const deleteAccountCorsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export function buildDeleteAccountOptionsResponse() {
  return new Response('ok', {
    headers: deleteAccountCorsHeaders,
  })
}

export function buildDeleteAccountJsonResponse(payload: unknown, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...deleteAccountCorsHeaders,
      'Content-Type': 'application/json',
    },
  })
}

export function getDeleteAccountErrorMessage(err: unknown) {
  return err instanceof Error ? err.message : 'Unknown server error'
}
