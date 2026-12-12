/**
 * Assert-based self-check for Freemium + Add-on Quota & In-Bio Grace Period logic.
 * Run: npx ts-node src/scripts/test_quota_logic.ts
 */
import assert from 'assert'
import {
  ADDON_CATALOG,
  QUOTA_DEFAULTS,
  QuotaExceededError,
  computeInBioStatus,
  estimateRowBytes,
  formatBytes
} from '../services/quota.service'

// 1. Verify Freemium base quotas & add-on catalog pricing
assert.strictEqual(QUOTA_DEFAULTS.BASE_MEMBER_LIMIT, 30)
assert.strictEqual(QUOTA_DEFAULTS.BASE_STORAGE_BYTES, 50 * 1024 * 1024)
assert.strictEqual(QUOTA_DEFAULTS.BASE_FAM_LINK_LIMIT, 3)
assert.strictEqual(QUOTA_DEFAULTS.FREE_OWNED_WORKSPACE_LIMIT, 2)

assert.strictEqual(ADDON_CATALOG.extra_member.unitPrice, 20000)
assert.strictEqual(ADDON_CATALOG.extra_member.memberSlotIncrement, 10)
assert.strictEqual(ADDON_CATALOG.extra_member.cycle, 'lifetime')

assert.strictEqual(ADDON_CATALOG.extra_storage.unitPrice, 20000)
assert.strictEqual(ADDON_CATALOG.extra_storage.storageBytesIncrement, 250 * 1024 * 1024)
assert.strictEqual(ADDON_CATALOG.extra_storage.cycle, 'lifetime')

assert.strictEqual(ADDON_CATALOG.extra_fam_link.unitPrice, 20000)
assert.strictEqual(ADDON_CATALOG.extra_fam_link.famLinkSlotIncrement, 3)
assert.strictEqual(ADDON_CATALOG.extra_fam_link.cycle, 'lifetime')

assert.strictEqual(ADDON_CATALOG.in_bio_monthly.unitPrice, 10000)
assert.strictEqual(ADDON_CATALOG.in_bio_monthly.durationDays, 30)
assert.strictEqual(ADDON_CATALOG.in_bio_monthly.graceDays, 7)
assert.strictEqual(ADDON_CATALOG.in_bio_monthly.cycle, 'monthly')

// 2. Verify In-Bio status state machine (inactive -> active -> grace_period -> expired & unlimited)
const now = Date.now()
const DAY = 24 * 60 * 60 * 1000

const inactive = computeInBioStatus(null, null, false)
assert.strictEqual(inactive.status, 'inactive')
assert.strictEqual(inactive.isPublicAccessible, false)
assert.strictEqual(inactive.canEdit, false)

const active = computeInBioStatus(new Date(now + 10 * DAY), new Date(now + 17 * DAY), false)
assert.strictEqual(active.status, 'active')
assert.strictEqual(active.isPublicAccessible, true)
assert.strictEqual(active.canEdit, true)
assert.ok(active.daysLeft >= 9 && active.daysLeft <= 11)

const grace = computeInBioStatus(new Date(now - 2 * DAY), new Date(now + 5 * DAY), false)
assert.strictEqual(grace.status, 'grace_period')
assert.strictEqual(grace.isPublicAccessible, true)
assert.strictEqual(grace.canEdit, true)
assert.ok(grace.graceDaysLeft >= 4 && grace.graceDaysLeft <= 6)

const expired = computeInBioStatus(new Date(now - 10 * DAY), new Date(now - 3 * DAY), false)
assert.strictEqual(expired.status, 'expired')
assert.strictEqual(expired.isPublicAccessible, false)
assert.strictEqual(expired.canEdit, false)

const unlimited = computeInBioStatus(null, null, true)
assert.strictEqual(unlimited.status, 'active')
assert.strictEqual(unlimited.isPublicAccessible, true)

// 3. Verify QuotaExceededError payload & storage byte helpers
const err = new QuotaExceededError({
  message: 'Limit reached',
  quotaType: 'member',
  currentUsage: 30,
  limit: 30,
  recommendedAddon: 'extra_member'
})
assert.deepStrictEqual(err.toResponse(), {
  error: 'Limit reached',
  code: 'QUOTA_EXCEEDED',
  quotaType: 'member',
  currentUsage: 30,
  limit: 30,
  recommendedAddon: 'extra_member'
})

assert.ok(estimateRowBytes({ amount: 50000, category: 'Kas' }) > QUOTA_DEFAULTS.ROW_OVERHEAD_BYTES)
assert.strictEqual(formatBytes(2 * 1024 * 1024 * 1024), '2.00 GB')

// 4. Verify Kas QRIS fee, KitaPay payout channels & WIB operating hours
import {
  KITAPAY_WITHDRAW_CHANNELS,
  KITAPAY_WITHDRAW_RULES,
  calculateKitapayQrisFee,
  getKitapayOperatingStatus,
  getLiveSettlementCutoff
} from '../controllers/kas-digital.controller'

assert.strictEqual(calculateKitapayQrisFee(50000), 1500)
assert.strictEqual(calculateKitapayQrisFee(100000), 1500)
assert.strictEqual(calculateKitapayQrisFee(200000), Math.ceil(200000 / 0.985) - 200000)
assert.strictEqual(KITAPAY_WITHDRAW_RULES.minAmount, 10000)
assert.strictEqual(KITAPAY_WITHDRAW_RULES.fee, 0)
assert.deepStrictEqual(
  KITAPAY_WITHDRAW_CHANNELS.map((c) => c.code),
  ['JAGO', 'SEABANK', 'DANA', 'GOPAY']
)

// Friday 14:00 WIB (07:00 UTC) -> open; Saturday 14:00 WIB -> closed; Friday 21:00 WIB (14:00 UTC) -> closed
assert.strictEqual(getKitapayOperatingStatus(new Date('2026-12-11T07:00:00Z')).isOpen, true)
assert.strictEqual(getKitapayOperatingStatus(new Date('2026-12-12T07:00:00Z')).isOpen, false)
assert.strictEqual(getKitapayOperatingStatus(new Date('2026-12-11T14:00:00Z')).isOpen, false)
assert.ok(getLiveSettlementCutoff(new Date('2026-12-11T06:00:00Z')) instanceof Date)

console.log('✅ All Freemium + Add-on + Kas QRIS & KitaPay Withdrawal self-checks passed!')

