import { defineEventHandler, getRouterParam, HTTPError, readBody } from 'nitro/h3'
import { useRuntimeConfig } from 'nitro/runtime-config'
import { z } from 'zod'

import { documentFiles, readLatestDocument } from '~/server/utils/document-file'
import { toRouteError } from '~/server/utils/route-error'
import { readInvitedSigner } from '~/server/utils/signing-view'

const bodySchema = z.object({ sessionToken: z.string().min(1, 'Session token is required') })

/**
 * Public: the PDF a signer is asked to sign, or, after they have signed, their copy of it. The magic-link token is the
 * credential, sent in the body so that it never lands in a URL or a log. It is the newest copy of the document, so a
 * later signer sees every earlier signature, and it is never cached.
 */
export default defineEventHandler(async (event) => {
  try {
    const id = getRouterParam(event, 'id')
    if (!id) throw new HTTPError({ statusCode: 400, statusMessage: 'Document ID is required' })

    const { sessionToken } = bodySchema.parse(await readBody(event))
    const { document } = await readInvitedSigner(id, sessionToken, useRuntimeConfig().private.jwtSecret as string)

    const files = await documentFiles(document)
    const pdf = await readLatestDocument(files)
    if (!pdf) throw new HTTPError({ statusCode: 404, statusMessage: 'The document file is missing from storage.' })

    event.res.headers.set('Content-Type', document.properties['Mime Type'].select.name)
    event.res.headers.set('Content-Disposition', `inline; filename="${files.displayName(files.target)}"`)
    event.res.headers.set('Cache-Control', 'no-store')
    event.res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    return pdf
  } catch (error: unknown) {
    toRouteError(error, 'document/[id]/session/content POST')
  }
})
