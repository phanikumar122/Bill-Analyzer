export interface Env {
  API_ORIGIN?: string
  MAX_UPLOAD_MB?: string
}

interface PagesFunctionContext<E> {
  request: Request
  env: E
}

const DEFAULT_MAX_UPLOAD_MB = 10
const MAX_ALLOWED_UPLOAD_MB = 25
const BODY_OVERHEAD_BYTES = 512 * 1024

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304])

const REQUEST_HEADER_ALLOWLIST = [
  'accept',
  'accept-language',
  'authorization',
  'content-type',
  'cookie',
]

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({error: message}), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
    },
  })
}

function parseApiOrigin(raw: string | undefined): URL | null {
  const value = (raw || '').trim()
  if (!value) return null
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1')
  if (parsed.protocol !== 'https:' && !isLocalHttp) return null
  return parsed
}

function maxRequestBytes(raw: string | undefined): number {
  const parsed = Number.parseInt(raw || '', 10)
  const mb = Number.isFinite(parsed)
    ? Math.min(MAX_ALLOWED_UPLOAD_MB, Math.max(1, parsed))
    : DEFAULT_MAX_UPLOAD_MB
  return BODY_OVERHEAD_BYTES + mb * 1024 * 1024
}

function getSetCookies(headers: Headers): string[] {
  const withHelper = headers as Headers & {getSetCookie?: () => string[]}
  if (typeof withHelper.getSetCookie === 'function') {
    return withHelper.getSetCookie()
  }
  const single = headers.get('set-cookie')
  return single ? [single] : []
}

function hasUnsafeCrossOrigin(request: Request, requestUrl: URL): boolean {
  const origin = request.headers.get('origin')
  if (origin !== null) {
    if (origin !== requestUrl.origin) return true
  }
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite === 'cross-site') return true
  return false
}

export async function onRequest(context: PagesFunctionContext<Env>): Promise<Response> {
  const {request, env} = context
  const method = request.method.toUpperCase()
  const requestUrl = new URL(request.url)

  if (requestUrl.pathname !== '/api' && !requestUrl.pathname.startsWith('/api/')) {
    return jsonError('Not found.', 404)
  }

  if (method === 'OPTIONS') {
    return new Response(null, {status: 204, headers: SECURITY_HEADERS})
  }

  if (UNSAFE_METHODS.has(method) && hasUnsafeCrossOrigin(request, requestUrl)) {
    return jsonError('Cross-origin request denied.', 403)
  }

  const apiOrigin = parseApiOrigin(env.API_ORIGIN)
  if (!apiOrigin) {
    return jsonError('API proxy is not configured.', 502)
  }

  const basePath = apiOrigin.pathname.replace(/\/$/, '')
  const upstreamUrl = new URL(apiOrigin.origin)
  upstreamUrl.pathname = `${basePath}${requestUrl.pathname}`
  upstreamUrl.search = requestUrl.search
  if (upstreamUrl.origin !== apiOrigin.origin) {
    return jsonError('Invalid request path.', 400)
  }

  const forwardHeaders = new Headers()
  for (const name of REQUEST_HEADER_ALLOWLIST) {
    const value = request.headers.get(name)
    if (value !== null) forwardHeaders.set(name, value)
  }
  forwardHeaders.set('x-forwarded-host', requestUrl.host)
  forwardHeaders.set('x-forwarded-proto', requestUrl.protocol.replace(':', ''))

  let body: ArrayBuffer | undefined
  if (method !== 'GET' && method !== 'HEAD') {
    const limit = maxRequestBytes(env.MAX_UPLOAD_MB)
    const declaredLength = request.headers.get('content-length')
    if (declaredLength !== null) {
      const parsedLength = Number.parseInt(declaredLength, 10)
      if (!Number.isFinite(parsedLength) || parsedLength < 0) {
        return jsonError('Invalid Content-Length header.', 400)
      }
      if (parsedLength > limit) {
        return jsonError('Request is too large.', 413)
      }
    }
    body = await request.arrayBuffer()
    if (body.byteLength > limit) {
      return jsonError('Request is too large.', 413)
    }
    // Python's BaseHTTPRequestHandler reads Content-Length directly and skips chunked bodies.
    forwardHeaders.set('content-length', String(body.byteLength))
  }

  let upstream: Response
  try {
    upstream = await fetch(upstreamUrl.toString(), {
      method,
      headers: forwardHeaders,
      body,
      redirect: 'manual',
    })
  } catch {
    return jsonError('Unable to reach the backend API.', 502)
  }

  const responseHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(key.toLowerCase())) {
      responseHeaders.append(key, value)
    }
  })
  for (const cookie of getSetCookies(upstream.headers)) {
    responseHeaders.append('Set-Cookie', cookie)
  }
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!responseHeaders.has(key)) responseHeaders.set(key, value)
  }

  return new Response(
    method === 'HEAD' || NULL_BODY_STATUSES.has(upstream.status) ? null : upstream.body,
    {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    },
  )
}
