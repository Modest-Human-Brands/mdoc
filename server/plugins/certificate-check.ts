import { definePlugin } from 'nitro'
import { useRuntimeConfig } from 'nitro/runtime-config'
import { useStorage } from 'nitro/storage'
import { P12Signer } from '@signpdf/signer-p12'

/**
 * Server-side signing needs `static/certificate.p12` and its passphrase. Both are kept out of git and the image, so a
 * new deployment can easily lack them, and the first sign-off would be the place to find out. Warn at startup instead.
 * This only warns: documents can still be created and signed with a USB token without it.
 */
export default definePlugin(async () => {
  const tag = '[Certificate]'
  try {
    const buffer = await useStorage('fs').getItemRaw<Buffer>('certificate.p12')
    if (!buffer) {
      console.warn(`${tag} static/certificate.p12 was not found, so server-side signing will fail. Mount a folder that holds it at /app/static.`)
      return
    }

    const passphrase = useRuntimeConfig().private.certificateSecret as string
    if (!passphrase) {
      console.warn(`${tag} NITRO_MDOC_PRIVATE_CERTIFICATE_SECRET is not set, so server-side signing will fail.`)
      return
    }

    try {
      new P12Signer(buffer, { passphrase })
      console.info(`${tag} Server signing certificate loaded.`)
    } catch {
      console.warn(`${tag} certificate.p12 could not be opened. The passphrase in NITRO_MDOC_PRIVATE_CERTIFICATE_SECRET is probably wrong, or the file is not a valid .p12.`)
    }
  } catch (error) {
    console.warn(`${tag} Could not check the server signing certificate.`, error)
  }
})
