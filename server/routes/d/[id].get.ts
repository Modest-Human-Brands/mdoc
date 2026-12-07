/**
 * The short form of `/api/document/:id/view`, which is what new QR codes and share links use: the same public,
 * read-only handler, but a shorter address. The long address keeps working for every document made before.
 */
export { default } from '../../api/document/[id]/view.get'
