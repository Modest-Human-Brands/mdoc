import { HTTPError, type H3Event } from 'nitro/h3'

import normalizeId from '~/server/utils/notion-normalize-id'
import type { Auth as AuthContext } from '~/server/utils/auth'

/** Who the request acts for, set by server/middleware/auth.ts. */
export type { Auth as AuthContext } from '~/server/utils/auth'

interface AccessibleDocument {
  properties?: { User?: { relation?: { id: string }[] }; Organization?: { relation?: { id: string }[] } }
}

const deny = (field: string) => {
  const error = new HTTPError({
    statusCode: 403,
    statusMessage: 'Forbidden',
    data: { errors: [{ field, message: 'This document does not belong to the caller.', code: 'forbidden' }] },
  })
  error.stack = undefined
  return error
}

const same = (a: string, b: string) => normalizeId(a).toLowerCase() === normalizeId(b).toLowerCase()

export function canAccessDocument(event: H3Event, document: AccessibleDocument) {
  try {
    assertDocumentAccess(event, document)
    return true
  } catch {
    return false
  }
}

/**
 * Throws 403 unless the document belongs to the caller: its User is the User page of the member in `x-user-id`
 * and its Organization, when set, is the organization in `x-org-id`.
 */
export function assertDocumentAccess(event: H3Event, document: AccessibleDocument) {
  const auth = event.context.auth as AuthContext | undefined
  if (!auth) throw new HTTPError({ statusCode: 401, statusMessage: 'Unauthorized' })

  const owner = document.properties?.User?.relation?.[0]?.id
  if (!owner || !auth.userPageId || !same(owner, auth.userPageId)) throw deny('x-user-id')

  const organization = document.properties?.Organization?.relation?.[0]?.id
  if (organization && !same(organization, auth.orgId)) throw deny('x-org-id')
}
