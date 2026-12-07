import { defineEventHandler, getRouterParam, HTTPError, readBody } from 'nitro/h3'
import { useRuntimeConfig } from 'nitro/runtime-config'
import { z } from 'zod'

import { readInvitedSigner, signingView } from '~/server/utils/signing-view'
import { toRouteError } from '~/server/utils/route-error'

const bodySchema = z.object({ sessionToken: z.string().min(1, 'Session token is required') })

/**
 * Public: the signer's browser calls this with only the magic-link token, which is the credential. It answers with
 * everything the signing page shows, so that the page never needs the sender's API key.
 */
export default defineEventHandler(async (event) => {
  try {
    const id = getRouterParam(event, 'id')
    if (!id) throw new HTTPError({ statusCode: 400, statusMessage: 'Document ID is required' })

    const { sessionToken } = bodySchema.parse(await readBody(event))
    const { document, signers, signer, expiresAt } = await readInvitedSigner(id, sessionToken, useRuntimeConfig().private.jwtSecret as string)

    return {
      isValid: true,
      expiresAt,
      signerEmail: signer.email,
      role: signer.role,
      order: signer.order,
      status: signer.status,
      document: await signingView(document, signers, signer),
    }
  } catch (error: unknown) {
    toRouteError(error, 'document/[id]/session/verify POST')
  }
})
