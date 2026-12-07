import { createHmac, timingSafeEqual } from 'node:crypto'
import { HTTPError } from 'nitro/h3'
import jwt, { type JwtPayload } from 'jsonwebtoken'

import normalizeId from '~/server/utils/notion-normalize-id'
import { sameEmail, type SignerDetails } from '~/server/utils/routing-queue'

export const DEFAULT_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60
export const MAX_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60

/** Who a signer link was issued to and when it stops working. Exactly one of `order` and `signerEmail` is set. */
export interface SessionToken {
  documentId: string
  /** Seconds since the epoch. */
  exp: number
  /** Compact tokens name the signer by their place in the queue. */
  order?: number
  /** Links issued before compact tokens existed name the signer by email. */
  signerEmail?: string
}

const fail = (statusCode: number, statusMessage: string) => {
  const error = new HTTPError({ statusCode, statusMessage })
  error.stack = undefined
  return error
}

export function requireJwtSecret(secret: string | undefined): string {
  if (!secret) throw fail(500, 'JWT secret is not configured.')
  return secret
}

/** Signer links always expire: 7 days by default, never later than 30 days from now. */
export function tokenLifetimeSeconds(expiresAt?: string | null): number {
  if (!expiresAt) return DEFAULT_TOKEN_TTL_SECONDS
  const seconds = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
  if (seconds <= 0) throw fail(400, 'Expiration date must be in the future.')
  if (seconds > MAX_TOKEN_TTL_SECONDS) throw fail(400, 'Expiration date cannot be more than 30 days away.')
  return seconds
}

/**
 * The compact token is 22 bytes, 30 characters of base64url: `version | expiry (uint32) | signer order | MAC`.
 * The MAC covers the document, the signer's order and the expiry, so none of them can be changed, and a token for one
 * document or signer is useless for another. It carries no email address: the signer is found in the document's queue.
 */
const COMPACT_VERSION = 1
const MAC_BYTES = 16
const COMPACT_BYTES = 6 + MAC_BYTES
const COMPACT_TOKEN = /^[\w-]{30}$/

const documentKey = (documentId: string) => normalizeId(documentId).toLowerCase()

function compactMac(secret: string, documentId: string, order: number, exp: number) {
  // A key of its own, so the secret that signs other things never signs a link directly.
  const key = createHmac('sha256', secret).update('mdoc:signer-link:v1').digest()
  return createHmac('sha256', key)
    .update(`${documentKey(documentId)}:${order}:${exp}`)
    .digest()
    .subarray(0, MAC_BYTES)
}

export function issueSessionToken(payload: { documentId: string; order: number }, secret: string | undefined, expiresInSeconds: number): string {
  const key = requireJwtSecret(secret)
  if (!Number.isInteger(payload.order) || payload.order < 0 || payload.order > 255) throw fail(400, 'Signer order is out of range.')

  const exp = Math.floor(Date.now() / 1000) + Math.floor(expiresInSeconds)
  const body = Buffer.alloc(6)
  body[0] = COMPACT_VERSION
  body.writeUInt32BE(exp, 1)
  body[5] = payload.order
  return Buffer.concat([body, compactMac(key, payload.documentId, payload.order, exp)]).toString('base64url')
}

function readCompactToken(token: string, documentId: string, secret: string): SessionToken {
  const bytes = Buffer.from(token, 'base64url')
  if (bytes.length !== COMPACT_BYTES || bytes[0] !== COMPACT_VERSION) throw fail(401, 'Session expired or invalid.')

  const exp = bytes.readUInt32BE(1)
  const order = bytes[5]!
  const expected = compactMac(secret, documentId, order, exp)
  if (!timingSafeEqual(bytes.subarray(6), expected)) throw fail(401, 'Session expired or invalid.')
  if (exp <= Math.floor(Date.now() / 1000)) throw fail(401, 'Session expired or invalid.')
  return { documentId, exp, order }
}

/** Links sent before compact tokens existed are JWTs. They keep working until they expire (at most 30 days). */
function readLegacyToken(token: string, documentId: string, secret: string): SessionToken {
  let payload: JwtPayload & { documentId?: string; signerEmail?: string }
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as typeof payload
  } catch {
    throw fail(401, 'Session expired or invalid.')
  }
  if (!payload.documentId || documentKey(payload.documentId) !== documentKey(documentId)) throw fail(403, 'Token id does not match this document id.')
  if (!payload.exp || !payload.signerEmail) throw fail(401, 'Session expired or invalid.')
  return { documentId: payload.documentId, exp: payload.exp, signerEmail: payload.signerEmail }
}

/** Verifies a signer's magic-link token and that it was issued for this document. Needs no lookup. */
export function readSessionToken(token: string, documentId: string, secret: string | undefined): SessionToken {
  const key = requireJwtSecret(secret)
  if (COMPACT_TOKEN.test(token)) return readCompactToken(token, documentId, key)
  if (token.includes('.')) return readLegacyToken(token, documentId, key)
  throw fail(401, 'Session expired or invalid.')
}

/** The signer a verified token was issued to, once the document's queue is known. */
export function signerOfToken(token: SessionToken, signers: SignerDetails[]): SignerDetails | undefined {
  return token.order === undefined ? signers.find((signer) => sameEmail(signer.email, token.signerEmail)) : signers.find((signer) => signer.order === token.order)
}
