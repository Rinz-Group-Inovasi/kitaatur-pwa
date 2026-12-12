/**
 * Idempotent Migration Script: Legacy Subscriptions -> Freemium + Add-on Quotas
 *
 * Usage:
 *   npx ts-node src/scripts/migrate_to_freemium_quotas.ts --dry-run
 *   npx ts-node src/scripts/migrate_to_freemium_quotas.ts
 *
 * Policy:
 * - School (`is_edu = true`) / Enterprise -> `is_unlimited_override = true`
 * - Paid / previously active `family` parent ->
 *     * Parent: >= +30 members (min 60 total, rounded up in 10s), >= +4 GB storage, >= +6 Fam Links (min 9 children, rounded up in 3s), In-Bio >= 30d
 *     * Every child branch of a Family parent: member limit ALSO upgraded (>= +30 members, min 60 total), >= +2 GB storage, In-Bio >= 30d
 * - Paid / previously active `plus` / `pro` ->
 *     * >= +20 members (min 50 total, rounded up in 10s), >= +2 GB storage, In-Bio >= 30d
 * - Unpaid / free / trial-only -> standard Freemium (30 members, 2 GB, 3 Fam Links)
 *
 * Safe to run multiple times: uses GREATEST(...) so add-on grants never double-stack.
 */
import dotenv from 'dotenv'
dotenv.config()

import { prisma } from '../config/db'
import {
  QUOTA_DEFAULTS,
  reconcileAllWorkspacesStorage
} from '../services/quota.service'

const MIB = 1024 * 1024

interface LegacySub {
  plan_type: string
  status: string | null
  amount_paid: any
  expires_at: Date
}

function isQualifyingPaidOrActiveSub(s: LegacySub): boolean {
  const plan = (s.plan_type || '').toLowerCase()
  const paid = Number(s.amount_paid || 0)
  // Exclude abandoned unpaid checkouts & zero-rupiah 7-day trials
  if (plan.includes('trial') && paid <= 0) return false
  return s.status === 'active' || paid > 0
}

function detectTier(subs: LegacySub[]): {
  tier: 'none' | 'plus' | 'family' | 'school_enterprise'
  latestExpiry: Date | null
} {
  const valid = subs.filter(isQualifyingPaidOrActiveSub)
  if (valid.length === 0) return { tier: 'none', latestExpiry: null }

  let tier: 'none' | 'plus' | 'family' | 'school_enterprise' = 'plus'
  let latestExpiry: Date | null = null

  for (const s of valid) {
    const plan = (s.plan_type || '').toLowerCase()
    if (plan.includes('enterprise') || plan.includes('school') || plan.includes('edu')) {
      tier = 'school_enterprise'
    } else if (plan.includes('family') && tier !== 'school_enterprise') {
      tier = 'family'
    }
    const exp = new Date(s.expires_at)
    if (!latestExpiry || exp > latestExpiry) {
      latestExpiry = exp
    }
  }

  return { tier, latestExpiry }
}

function roundUpStep(excess: number, step: number): number {
  if (excess <= 0) return 0
  return Math.ceil(excess / step) * step
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  console.log(`\n=== Migrasi Kuota Freemium + Add-on KitaAtur (${dryRun ? 'DRY RUN' : 'APPLY'}) ===\n`)

  const orgs = await prisma.organizations.findMany({
    include: {
      organization_members: {
        select: {
          profile_id: true,
          role: true,
          profile: {
            select: {
              subscriptions: {
                select: {
                  plan_type: true,
                  status: true,
                  amount_paid: true,
                  expires_at: true
                }
              }
            }
          }
        }
      },
      owner: {
        select: {
          subscriptions: {
            select: {
              plan_type: true,
              status: true,
              amount_paid: true,
              expires_at: true
            }
          }
        }
      },
      _count: {
        select: {
          organization_members: true,
          children: true
        }
      }
    }
  })

  // First pass: map every org's own legacy tier so branches can inherit parent Family benefits
  const orgTierMap = new Map<
    string,
    { tier: 'none' | 'plus' | 'family' | 'school_enterprise'; latestExpiry: Date | null }
  >()

  for (const org of orgs) {
    const allSubs: LegacySub[] = [
      ...(org.owner?.subscriptions || []),
      ...org.organization_members.flatMap((m) => m.profile?.subscriptions || [])
    ]
    const detected = detectTier(allSubs)
    if (org.is_edu) {
      orgTierMap.set(org.id, { tier: 'school_enterprise', latestExpiry: detected.latestExpiry })
    } else {
      orgTierMap.set(org.id, detected)
    }
  }

  const now = new Date()
  const minInBioExpiry = new Date(now.getTime() + QUOTA_DEFAULTS.IN_BIO_DURATION_DAYS * 24 * 60 * 60 * 1000)

  let countSchool = 0
  let countFamilyParent = 0
  let countFamilyBranch = 0
  let countPlus = 0
  let countFree = 0

  for (const org of orgs) {
    const own = orgTierMap.get(org.id) || { tier: 'none', latestExpiry: null }
    const parentInfo = org.parent_id ? orgTierMap.get(org.parent_id) : undefined
    const isCoveredByFamilyParent = parentInfo?.tier === 'family' || parentInfo?.tier === 'school_enterprise'

    const actualMembers = org._count.organization_members
    const actualChildren = org._count.children

    let isUnlimited = false
    let extraMembers = 0
    let extraStorageBytes = 0
    let extraFamLinks = 0
    let inBioExpiresAt: Date | null = null
    let reason = 'freemium'

    if (own.tier === 'school_enterprise') {
      isUnlimited = true
      reason = 'school_or_enterprise_unlimited'
      countSchool++
    } else if (org.parent_id && (isCoveredByFamilyParent || own.tier === 'family')) {
      // Every branch under a legacy Family parent gets upgraded member limit + In-Bio; storage is shared from parent pool
      extraMembers = Math.max(30, roundUpStep(actualMembers - QUOTA_DEFAULTS.BASE_MEMBER_LIMIT, 10))
      extraStorageBytes = 0
      const refExp = parentInfo?.latestExpiry || own.latestExpiry
      inBioExpiresAt = refExp && refExp > minInBioExpiry ? refExp : minInBioExpiry
      reason = 'legacy_family_branch_member_up'
      countFamilyBranch++
    } else if (own.tier === 'family') {
      extraMembers = Math.max(30, roundUpStep(actualMembers - QUOTA_DEFAULTS.BASE_MEMBER_LIMIT, 10))
      extraStorageBytes = 500 * MIB
      extraFamLinks = Math.max(6, roundUpStep(actualChildren - QUOTA_DEFAULTS.BASE_FAM_LINK_LIMIT, 3))
      inBioExpiresAt = own.latestExpiry && own.latestExpiry > minInBioExpiry ? own.latestExpiry : minInBioExpiry
      reason = 'legacy_family_parent'
      countFamilyParent++
    } else if (own.tier === 'plus') {
      extraMembers = Math.max(20, roundUpStep(actualMembers - QUOTA_DEFAULTS.BASE_MEMBER_LIMIT, 10))
      extraStorageBytes = 250 * MIB
      inBioExpiresAt = own.latestExpiry && own.latestExpiry > minInBioExpiry ? own.latestExpiry : minInBioExpiry
      reason = 'legacy_plus_pro'
      countPlus++
    } else {
      countFree++
    }

    const inBioGraceUntil = inBioExpiresAt
      ? new Date(inBioExpiresAt.getTime() + QUOTA_DEFAULTS.IN_BIO_GRACE_DAYS * 24 * 60 * 60 * 1000)
      : null

    console.log(
      `[${reason}] ${org.slug} | members=${actualMembers}/${30 + extraMembers} | storage=+${extraStorageBytes / MIB}MB | famLinks=${actualChildren}/${3 + extraFamLinks} | unlimited=${isUnlimited}`
    )

    if (!dryRun) {
      await prisma.$executeRawUnsafe(
        `
        INSERT INTO public.workspace_quotas (
          organization_id,
          extra_member_slots,
          extra_storage_bytes,
          extra_fam_link_slots,
          in_bio_expires_at,
          in_bio_grace_until,
          is_unlimited_override,
          updated_at
        ) VALUES ($1::uuid, $2, $3::bigint, $4, $5::timestamptz, $6::timestamptz, $7, timezone('utc'::text, now()))
        ON CONFLICT (organization_id) DO UPDATE SET
          extra_member_slots = GREATEST(public.workspace_quotas.extra_member_slots, EXCLUDED.extra_member_slots),
          extra_storage_bytes = GREATEST(public.workspace_quotas.extra_storage_bytes, EXCLUDED.extra_storage_bytes),
          extra_fam_link_slots = GREATEST(public.workspace_quotas.extra_fam_link_slots, EXCLUDED.extra_fam_link_slots),
          in_bio_expires_at = CASE
            WHEN EXCLUDED.in_bio_expires_at IS NULL THEN public.workspace_quotas.in_bio_expires_at
            WHEN public.workspace_quotas.in_bio_expires_at IS NULL THEN EXCLUDED.in_bio_expires_at
            ELSE GREATEST(public.workspace_quotas.in_bio_expires_at, EXCLUDED.in_bio_expires_at)
          END,
          in_bio_grace_until = CASE
            WHEN EXCLUDED.in_bio_grace_until IS NULL THEN public.workspace_quotas.in_bio_grace_until
            WHEN public.workspace_quotas.in_bio_grace_until IS NULL THEN EXCLUDED.in_bio_grace_until
            ELSE GREATEST(public.workspace_quotas.in_bio_grace_until, EXCLUDED.in_bio_grace_until)
          END,
          is_unlimited_override = public.workspace_quotas.is_unlimited_override OR EXCLUDED.is_unlimited_override,
          updated_at = timezone('utc'::text, now())
        `,
        org.id,
        extraMembers,
        extraStorageBytes,
        extraFamLinks,
        inBioExpiresAt,
        inBioGraceUntil,
        isUnlimited
      )
    }
  }

  if (!dryRun) {
    const reconciled = await reconcileAllWorkspacesStorage()
    console.log(`\nRekonsiliasi data_storage_bytes (pg_column_size) selesai untuk ${reconciled} workspace.`)
  }

  console.log('\n=== Ringkasan Migrasi ===')
  console.log(`Total Workspace        : ${orgs.length}`)
  console.log(`School / Enterprise    : ${countSchool}`)
  console.log(`Family Induk           : ${countFamilyParent}`)
  console.log(`Family Cabang (Up!)    : ${countFamilyBranch}`)
  console.log(`Legacy Plus / Pro      : ${countPlus}`)
  console.log(`Freemium Dasar         : ${countFree}`)
  console.log(`Mode                   : ${dryRun ? 'DRY RUN (tidak mengubah DB)' : 'APPLIED'}\n`)
}

main()
  .catch((err) => {
    console.error('Migration failed:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

