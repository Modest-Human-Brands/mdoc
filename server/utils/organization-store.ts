import { BRAND_LOGO_URL } from './brand'
export interface OrganizationProfile {
  id: string
  name: string
  contactEmail: string
  legalName?: string
  entityType?: 'LLP' | 'Private Limited' | 'Proprietorship'
  tradeRelationship?: 'Primary' | 'Trading As' | 'Operating Division' | 'Wholly-Owned Subsidiary' | 'Special Purpose Vehicle'
  gstin?: string
  pan?: string
  address?: string
  foundedYear?: number
  accountDetails?: {
    accountName?: string
    accountNumber?: number | string
    bankName?: string
    ifscCode?: string
    upiId?: string
  }
  branding: {
    logo?: string
    qr?: { color?: 'brand' | 'monochrome'; eyeShape?: 'square' | 'rounded' | 'circle' | 'leaf'; eyeColor?: 'brand' | 'monochrome'; logo?: boolean; target?: 'document' | 'verify' | 'upi' }
    color: { primary: string; accent: string }
    font: string
  }
  website?: string
  phone?: string
  whatsapp?: string
  billingEmail?: string
  socials?: Record<string, any>
}

const BRAND_DEFAULTS = { color: { primary: '#111827', accent: '#5945EA' }, font: 'Exo2' }

/**
 * Placeholder values for template fields and sample renders only. They are not any organisation's real details:
 * real profiles come from Notion (`organization-notion.ts`).
 */
export const sampleOrganization: OrganizationProfile = {
  id: 'modest-human-brands',
  name: 'Modest Human Brands',
  legalName: 'Modest Human Brands LLP',
  entityType: 'LLP',
  tradeRelationship: 'Primary',
  pan: 'ABCDE0123F',
  address: '17 NO, N S Road,harinavi Beltola, South 24 Parganas, West Bengal, India',
  foundedYear: 2025,
  accountDetails: {
    accountName: 'Modest Human Brands LLP',
    accountNumber: 1_234_567_890,
    bankName: 'HDFC Bank',
    ifscCode: 'HDFC0001234',
    upiId: 'modesthumanbrands@hdfcbank',
  },
  website: 'https://modesthumanbrands.com',
  contactEmail: 'contact@modesthumanbrands.com',
  billingEmail: 'billing@modesthumanbrands.com',
  branding: { logo: BRAND_LOGO_URL, ...BRAND_DEFAULTS },
  phone: '+919999999999',
  whatsapp: '+919999999999',
  socials: {
    instagram: 'https://www.instagram.com/modesthumanbrands/',
    facebook: 'https://facebook.com/modesthumanbrands',
    linkedin: 'https://linkedin.com/company/modest-human-brands',
    youtube: 'https://www.youtube.com/@modesthumanbrands',
  },
}

export const neutralOrganization: OrganizationProfile = {
  id: 'neutral',
  name: 'Your Company',
  legalName: 'Legal name',
  entityType: 'LLP',
  tradeRelationship: 'Primary',
  pan: 'XXXXX0000X',
  address: 'Street, City, State, Country',
  accountDetails: { accountName: '—', accountNumber: '—', bankName: '—', ifscCode: '—', upiId: 'yourname@bank' },
  website: 'https://example.com',
  branding: { logo: '', color: { primary: '#1A1A1A', accent: '#9CA3AF' }, font: 'Exo2', qr: { color: 'monochrome', eyeShape: 'rounded', eyeColor: 'monochrome', logo: false } },
  phone: '+00 00000 00000',
  contactEmail: 'email@example.com',
  billingEmail: 'billing@example.com',
}

/** Completes a profile with the default colours and font. Without one, the given placeholder is used. */
export function resolveOrganization(organization?: Record<string, any>, placeholder: Record<string, any> = sampleOrganization): OrganizationProfile {
  if (!organization || typeof organization !== 'object') return placeholder as OrganizationProfile

  return {
    ...(organization as OrganizationProfile),
    branding: {
      ...organization.branding,
      color: { ...BRAND_DEFAULTS.color, ...organization.branding?.color },
      font: organization.branding?.font || BRAND_DEFAULTS.font,
    },
  }
}

export const organizationFrom = (variables: Record<string, any>, placeholder?: Record<string, any>) => resolveOrganization(variables.organization, placeholder)
