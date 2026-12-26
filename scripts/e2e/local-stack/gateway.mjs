/**
 * Stands where Supabase's API gateway stands: one origin in front of auth,
 * rest and realtime. It swaps the publishable key for the anon JWT, adds
 * CORS, and answers /functions/v1/* itself, because the edge functions need
 * an API key or a push service that tests do not have.
 */
import http from 'node:http'
import net from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'

import { publishableKey, signJwt } from './stack.mjs'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  'access-control-expose-headers': '*',
}

/**
 * @param functions map of function name to
 *   `async ({ body, headers, call }) => ({ status, json, delayMs })`
 */
export async function startGateway(info, { port = 0, functions = {} } = {}) {
  const anonJwt = signJwt({ role: 'anon' })
  const requests = []
  const sockets = new Set()
  const calls = {}

  const routes = [
    { prefix: '/auth/v1', port: info.authPort, to: '' },
    { prefix: '/rest/v1', port: info.restPort, to: '' },
  ]

  const handlers = {
    'notify-game-finished': async () => ({ json: { ok: true } }),
    ...functions,
  }

  async function answerFunction(request, response, name) {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const raw = Buffer.concat(chunks)
    let body = raw
    try {
      body = JSON.parse(raw.toString('utf8'))
    } catch {
      // Not JSON: hand over the bytes.
    }
    calls[name] = (calls[name] ?? 0) + 1
    const handler = handlers[name]
    const answer = handler
      ? await handler({ body, bytes: raw.length, headers: request.headers, call: calls[name] })
      : { status: 404, json: { error: `No stub for ${name}` } }
    if (answer.delayMs) await sleep(answer.delayMs)
    response.writeHead(answer.status ?? 200, {
      ...corsHeaders,
      'content-type': 'application/json',
      ...answer.headers,
    })
    response.end(JSON.stringify(answer.json ?? {}))
  }

  const gateway = {
    url: '',
    requests,
    handlers,
    calls,
    /** Set to `(request) => boolean` to lose the answer to a request. */
    dropReply: null,
    close: () => {
      server.close()
      for (const socket of sockets) socket.destroy()
    },
  }

  const server = http.createServer((request, response) => {
    const started = Date.now()
    response.on('finish', () =>
      requests.push({
        method: request.method,
        url: request.url,
        status: response.statusCode,
        ms: Date.now() - started,
      })
    )

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        ...corsHeaders,
        'access-control-allow-headers':
          request.headers['access-control-request-headers'] ?? '*',
      })
      return response.end()
    }

    const functionName = /^\/functions\/v1\/([^/?]+)/.exec(request.url)?.[1]
    if (functionName) {
      answerFunction(request, response, functionName).catch((error) => {
        if (!response.headersSent) response.writeHead(500, corsHeaders)
        response.end(String(error))
      })
      return
    }

    const route = routes.find(({ prefix }) => request.url.startsWith(`${prefix}/`))
    if (!route) {
      response.writeHead(404, corsHeaders)
      return response.end('{"message":"no route"}')
    }
    if (request.headers.apikey !== publishableKey) {
      response.writeHead(401, { ...corsHeaders, 'content-type': 'application/json' })
      return response.end('{"message":"Invalid API key"}')
    }

    const headers = { ...request.headers, host: `127.0.0.1:${route.port}` }
    if (!headers.authorization || headers.authorization === `Bearer ${publishableKey}`) {
      headers.authorization = `Bearer ${anonJwt}`
    }
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: route.port,
        method: request.method,
        path: route.to + request.url.slice(route.prefix.length),
        headers,
      },
      (answer) => {
        if (gateway.dropReply?.(request)) {
          // The server did the work; the phone never hears about it.
          answer.resume()
          return response.destroy()
        }
        const kept = Object.fromEntries(
          Object.entries(answer.headers).filter(([key]) => !key.startsWith('access-control-'))
        )
        response.writeHead(answer.statusCode, { ...kept, ...corsHeaders })
        answer.pipe(response)
      }
    )
    upstream.on('error', (error) => {
      if (!response.headersSent) response.writeHead(502, corsHeaders)
      response.end(JSON.stringify({ message: error.message }))
    })
    request.pipe(upstream)
  })

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://gateway')
    if (
      url.pathname !== '/realtime/v1/websocket' ||
      url.searchParams.get('apikey') !== publishableKey
    ) {
      return socket.destroy()
    }
    url.searchParams.set('apikey', anonJwt)
    const upstream = net.connect(info.realtimePort, '127.0.0.1', () => {
      // Realtime picks its tenant from the first label of the host name.
      const headers = {
        ...request.headers,
        host: 'realtime-dev.localhost',
        'x-api-key': anonJwt,
      }
      upstream.write(
        `GET /socket/websocket${url.search} HTTP/1.1\r\n` +
          Object.entries(headers)
            .map(([key, value]) => `${key}: ${value}\r\n`)
            .join('') +
          '\r\n'
      )
      if (head.length) upstream.write(head)
      socket.pipe(upstream).pipe(socket)
    })
    const close = () => {
      socket.destroy()
      upstream.destroy()
    }
    for (const end of [socket, upstream]) end.on('error', close).on('close', close)
  })

  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })

  gateway.url = `http://127.0.0.1:${server.address().port}`
  return gateway
}
