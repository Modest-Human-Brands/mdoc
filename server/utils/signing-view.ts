import { HTTPError } from 'nitro/h3'

import type { NotionDocument, NotionProject, NotionUser } from '~/server/types'
import notion from '~/server/utils/notion'
import notionTextStringify from '~/server/utils/notion-text-stringify'
import { readQueue, type SignerDetails } from '~/server/utils/routing-queue'
import { readSessionToken, signerOfToken } from '~/server/utils/session-token'
import { templateRegistry } from '~/server/utils/template-registry'

import '~/templates/document'

const forbidden = (message: string) => {
  const error = new HTTPError({ statusCode: 403, statusMessage: message })
  error.stack = undefined
  return error
}

/**
 * Who is behind a magic-link token: the signer's token proves they were invited, and the document's routing queue
 * says where they stand. Everything a signer is shown or sent goes through here, never through the sender's API key.
 */
export async function readInvitedSigner(id: string, sessionToken: string, jwtSecret: string | undefined) {
  const token = readSessionToken(sessionToken, id, jwtSecret)

  const document = (await notion.pages.retrieve({ page_id: id })) as unknown as NotionDocument
  const signers = readQueue(document)
  if (signers.length === 0) {
    const error = new HTTPError({ statusCode: 500, statusMessage: 'Document envelope is corrupted or missing routing data.' })
    error.stack = undefined
    throw error
  }

  const signer = signerOfToken(token, signers)
  if (!signer) throw forbidden('Signer not found in the routing queue.')

  return { document, signers, signer, expiresAt: new Date(token.exp * 1000).toISOString() }
}

const nameOf = async (pageId: string | undefined) => {
  if (!pageId) return null
  try {
    const page = (await notion.pages.retrieve({ page_id: pageId })) as unknown as NotionProject | NotionUser
    return notionTextStringify(page.properties.Name.title) || null
  } catch (error) {
    console.error(`Could not read the name of page ${pageId}`, error)
    return null
  }
}

/**
 * What the signer's page needs, and nothing else: no form data, no contact details, no sender email and no
 * storage links. The other signers appear because the document is shared with them.
 */
export async function signingView(document: NotionDocument, signers: SignerDetails[], signer: SignerDetails) {
  const { properties } = document
  const templateId = properties['Template ID']?.select?.name ?? null
  const template = templateId ? templateRegistry[templateId] : undefined

  const [project, sender] = await Promise.all([nameOf(properties.Project?.relation?.[0]?.id), nameOf(properties.User?.relation?.[0]?.id)])

  return {
    id: document.id,
    templateId,
    name: notionTextStringify(properties.Name.title),
    mimeType: properties['Mime Type']?.select?.name ?? 'application/pdf',
    sizeBytes: properties.SizeBytes?.number ?? null,
    status: properties.Status?.status?.name,
    routingType: properties['Routing Type']?.select?.name ?? null,
    routingQueue: signers.map(({ order, name, email, role, status, signedAt }) => ({ order, name, email, role, status, ...(signedAt && { signedAt }) })),
    project: project ? { name: project } : null,
    user: sender ? { name: sender } : null,
    createdAt: document.created_time,
    updatedAt: document.last_edited_time,
    template: template
      ? {
          label: template.label,
          description: template.description,
          // Only this signer's own fields.
          signerFields: template.signerFields.filter((field) => Number(field.signerOrder) === Number(signer.order)),
        }
      : null,
  }
}
