import { buildDeleteAccountJsonResponse } from './delete-account-http.ts'

type DeleteAccountEnvSource = {
  get: (name: string) => string | undefined
}

type DeleteAccountClientFactory = (
  url: string,
  key: string,
  options?: {
    global?: {
      headers?: Record<string, string>
    }
  }
) => {
  auth: {
    getUser: () => Promise<{
      data: {
        user: {
          id: string
        } | null
      }
      error: unknown | null
    }>
  }
}

export type DeleteAccountEnv = {
  supabaseUrl: string
  supabaseAnonKey: string
  supabaseServiceRoleKey: string
}

export type DeleteAccountAuthorization =
  | {
      kind: 'error'
      response: Response
    }
  | {
      kind: 'authorized'
      userId: string
    }

export function readDeleteAccountEnv(env: DeleteAccountEnvSource): DeleteAccountEnv {
  return {
    supabaseUrl: env.get('SUPABASE_URL')!,
    supabaseAnonKey: env.get('SUPABASE_ANON_KEY')!,
    supabaseServiceRoleKey: env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  }
}

export async function authorizeDeleteAccountRequest(
  req: Request,
  deps: {
    supabaseUrl: string
    supabaseAnonKey: string
    createClient: DeleteAccountClientFactory
  }
): Promise<DeleteAccountAuthorization> {
  const authHeader = req.headers.get('Authorization')

  if (!authHeader) {
    return {
      kind: 'error',
      response: buildDeleteAccountJsonResponse({ error: 'Missing Authorization header' }, 401),
    }
  }

  const userClient = deps.createClient(deps.supabaseUrl, deps.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: authHeader,
      },
    },
  })

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser()

  if (userError || !user) {
    return {
      kind: 'error',
      response: buildDeleteAccountJsonResponse({ error: 'Unauthorized' }, 401),
    }
  }

  return {
    kind: 'authorized',
    userId: user.id,
  }
}
