import { defineEventHandler, getRequestIP } from 'nitro/h3'
import { useRuntimeConfig } from 'nitro/runtime-config'

import { assertApiKey, authError, resolveAuth } from '~/server/utils/auth'

const PUBLIC_GET = [
  /^\/api\/health$/,
  /^\/api\/document\/[\da-f-]{32,36}\/view$/i,
  /^\/api\/document\/template\/[^/]+\/sample\/\d+\.png$/,
  /^\/api\/document\/template\/[^/]+\/sample\.pdf$/,
  /^\/api\/decor\/(builtin|upload)\/[^/]+$/,
  /^\/api\/organization\/[\da-f]{32}\/logo\/[\da-f]{40}\.png$/,
]

// The signer's browser has no API key: these routes are authenticated by the magic-link token (or the signing
// session it creates) inside the handler, and are rate limited per client address.
const SIGNER_POST = /^\/api\/document\/[^/]+\/(session\/verify|session\/content|sign\/prepare|sign\/client|sign\/server)$/
const SIGNER_LIMIT = { windowMs: 60_000, max: 30 }
const hits = new Map<string, { count: number; resetAt: number }>()

function rateLimited(key: string) {
  const now = Date.now()
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k)
  const entry = hits.get(key)
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + SIGNER_LIMIT.windowMs })
    return false
  }
  return ++entry.count > SIGNER_LIMIT.max
}

export default defineEventHandler(async (event) => {
  const { pathname } = event.url
  if (!pathname.startsWith('/api/') || event.req.method === 'OPTIONS') return
  if (event.req.method === 'GET' && PUBLIC_GET.some((pattern) => pattern.test(pathname))) return
  if (event.req.method === 'POST' && SIGNER_POST.test(pathname)) {
    if (rateLimited(`${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}:${pathname.split('/').at(-1)}`))
      throw authError(429, 'Too Many Requests', 'ip', 'Too many attempts. Wait a minute and try again.', 'rate_limited')
    return
  }

  // Every other route is scoped to an organization and one of its verified members, never to the API key alone.
  assertApiKey(event, useRuntimeConfig().private.apiKey as string | undefined)
  event.context.auth = await resolveAuth(event, 'user')
})
