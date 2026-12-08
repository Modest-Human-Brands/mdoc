import { defineEventHandler, HTTPError, readBody } from 'nitro/h3'
import { useRuntimeConfig } from 'nitro/runtime-config'
import { z, ZodError } from 'zod'

import normalizeId from '~/server/utils/notion-normalize-id'
import type { AuthContext } from '~/server/utils/document-access'
import { applyTermSelection, orgOf } from '~/server/utils/terms-store'
import notion from '~/server/utils/notion'
import { templateRegistry } from '~/server/utils/template-registry'
import generatePdfThumbnail from '~/server/utils/generate-pdf-thumbnail'
import { loadOrganization } from '~/server/utils/organization-notion'
import { NOTION_ID, toRelationFieldError } from '~/server/utils/notion-errors'
import { mergeTemplateVariables, renderTemplatePdf } from '~/server/utils/render-template'
import { documentViewUrl } from '~/server/utils/document-link'
import type { NotionDB } from '~/server/types'

import '~/templates/document'
import { writeDocument } from '~/server/utils/documents'
import { toJsonBlocks } from '~/server/utils/document-data'
import { storageBaseOf } from '~/server/utils/document-file'
import { withUniqueName } from '~/server/utils/document-names'

const sameId = (a: string, b: string) => normalizeId(a).toLowerCase() === normalizeId(b).toLowerCase()

const notionId = z.string().regex(NOTION_ID, 'must be a Notion page ID')

const createDocSchema = z
  .object({
    name: z.string().trim().min(1, 'name is required').max(200),
    template: z.string().min(1).optional(),
    templateId: z.string().min(1).optional(),
    contactId: notionId,
    /** Optional: when sent, it must be the caller (their member page ID or the User page it links to). */
    userId: notionId.optional(),
    organizationId: z.string().optional(),
    projectId: notionId.optional(),
    data: z.record(z.string(), z.any()).default({}),
    variables: z.record(z.string(), z.any()).optional(),
  })
  .refine((body) => body.template || body.templateId, { message: 'template identifier is required', path: ['template'] })

export default defineEventHandler(async (event) => {
  try {
    const body = createDocSchema.parse(await readBody(event))
    const { name: fileName, contactId, projectId } = body
    const caller = event.context.auth as AuthContext
    if (body.userId && !sameId(body.userId, caller.memberId ?? '') && !(caller.userPageId && sameId(body.userId, caller.userPageId))) {
      throw new HTTPError({ statusCode: 403, statusMessage: 'Forbidden', data: { errors: [{ field: 'userId', message: 'userId must be the member in the x-user-id header.', code: 'forbidden' }] } })
    }
    // The document's User relation points at the User page the member links to.
    const userId = caller.userPageId
    if (!userId) {
      throw new HTTPError({
        statusCode: 403,
        statusMessage: 'Forbidden',
        data: { errors: [{ field: 'x-user-id', message: 'This organization member is not linked to a User in Notion.', code: 'no_linked_user' }] },
      })
    }
    const templateId = (body.template || body.templateId)!
    const rawData = { ...body.data, ...body.variables }

    const templateDef = templateRegistry[templateId]
    if (!templateDef) {
      throw new HTTPError({ statusCode: 400, statusMessage: `Template target identifier "${templateId}" is unrecognized.` })
    }

    const auth = event.context.auth as AuthContext
    // The Notion record is authoritative: an `organization` object sent by the caller never reaches a stored document.
    const { pageId: organizationRelationId, organization } = await loadOrganization(auth.orgId, auth.memberId ?? '')
    const requested = body.organizationId?.trim()
    if (requested && requested !== organization.id && requested !== auth.orgId && !sameId(requested, organizationRelationId)) {
      throw new HTTPError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        data: { errors: [{ field: 'organizationId', message: 'organizationId must match the x-org-id header.', code: 'organization_mismatch' }] },
      })
    }

    const selection = await applyTermSelection(orgOf(event), templateDef, rawData)
    const enrichedData = { ...mergeTemplateVariables(templateDef, { ...selection, organization }), organization }

    const validation = templateDef.schema.safeParse(enrichedData)
    if (!validation.success) throw validation.error

    const config = useRuntimeConfig()
    const notionDbId = config.private.notionDbId ? (JSON.parse(config.private.notionDbId) as NotionDB) : ({ document: 'mock-doc-db' } as NotionDB)

    // The name is checked and taken in one step, so two requests cannot both create it.
    const record = await withUniqueName(fileName, () =>
      notion.pages
        .create({
          parent: { data_source_id: notionDbId.document },
          properties: {
            Name: { title: [{ text: { content: fileName } }] },
            'Template ID': { select: { name: templateId } },
            'Mime Type': { select: { name: 'application/pdf' } },
            SizeBytes: { number: 0 },
            Status: { status: { name: 'Draft' } },
            Contact: { relation: [{ id: contactId }] },
            User: { relation: [{ id: userId }] },
            Organization: { relation: [{ id: organizationRelationId }] },
            ...(projectId && { Project: { relation: [{ id: projectId }] } }),
          },
          children: toJsonBlocks(enrichedData),
        })
        .catch((error: unknown) => {
          throw toRelationFieldError(error, { contactId, userId, organizationId: organizationRelationId, projectId })
        })
    )

    // The record is created first because the document's own link (the default QR destination) is built from its id.
    const shareUrl = documentViewUrl(record.id, event.url.origin)
    try {
      const pdf = await renderTemplatePdf(templateDef, enrichedData, { documentUrl: shareUrl })
      const storageBase = storageBaseOf(record.id)
      // The thumbnail goes first: the PDF's presence is what marks the document as stored under its ID.
      await writeDocument(`${storageBase}.png`, await generatePdfThumbnail(pdf))
      await writeDocument(`${storageBase}.pdf`, pdf)
      await notion.pages.update({ page_id: record.id, properties: { SizeBytes: { number: pdf.byteLength } } })

      return { id: record.id, templateId, name: fileName, sizeBytes: pdf.byteLength, shareUrl }
    } catch (error: unknown) {
      await notion.pages.update({ page_id: record.id, archived: true } as Parameters<typeof notion.pages.update>[0]).catch(() => undefined)
      throw error
    }
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      const validationError = new HTTPError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        data: { errors: error.issues.map(({ path, message, code }) => ({ field: path.join('.'), message, code })) },
      })
      validationError.stack = undefined
      throw validationError
    }
    if (error instanceof Error && 'statusCode' in error) {
      error.stack = undefined
      throw error
    }

    console.error('document/template/index.post', error)
    const serverError = new HTTPError({ statusCode: 500, statusMessage: 'Internal Server Error' })
    serverError.stack = undefined
    throw serverError
  }
})
