<template>
  <div>
    <header data-admin-page-header class="mb-6 border-b border-gray-200 pb-6 dark:border-gray-800">
      <h1 class="font-serif text-3xl font-200 text-gray-900 dark:text-gray-100">{{ t('title') }}</h1>
      <p class="mt-2 max-w-3xl text-sm text-gray-500 dark:text-gray-400">{{ t('intro') }}</p>
    </header>

    <p v-if="error" role="alert" class="mb-4 text-sm text-red-700 dark:text-red-300">{{ error }}</p>
    <p v-if="loading" class="py-8 text-sm text-gray-500">{{ t('loading') }}</p>
      <p v-else-if="!proposals.length" class="py-12 text-center font-serif text-xl text-gray-500">{{ t('empty') }}</p>

    <ol v-else class="divide-y divide-gray-200 dark:divide-gray-800">
      <li v-for="proposal in proposals" :key="proposal.id" class="py-6">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="font-serif text-xl text-gray-900 dark:text-gray-100">{{ proposal.preview.name }}</h2>
          <span class="font-mono text-xs text-gray-500">#{{ proposal.id }} · {{ proposal.preview.language }}</span>
        </div>
        <blockquote class="my-3 whitespace-pre-wrap border-l-2 border-gray-300 pl-4 text-base leading-7 text-gray-800 dark:border-gray-600 dark:text-gray-200">{{ proposal.preview.name }}</blockquote>
        <p class="text-xs text-gray-500">{{ t('submitted') }} {{ formatDate(proposal.createdAt) }} · {{ t('version') }} {{ proposal.version }}</p>

        <details class="mt-4">
          <summary class="min-h-11 cursor-pointer py-3 text-sm font-medium text-gray-700 underline decoration-gray-300 underline-offset-4 dark:text-gray-300">{{ t('evidence') }}</summary>
          <div class="space-y-3 pb-3 text-sm">
            <p><strong>{{ t('context') }}:</strong> {{ contextForReview(proposal) || t('none') }}</p>
            <ul class="list-disc space-y-2 pl-5">
              <li v-for="(source, index) in sourcesFor(proposal)" :key="index" class="break-words">
                <strong>{{ source.label || source.source_url || t('unnamed_source') }}</strong>
                <span> · {{ t(`role_${proposal.preview.sourceLocators[index]?.role || 'witness'}`) }}</span>
                <span> · {{ source.source_medium || source.source_type }}</span>
                <span v-if="source.locator_type && source.locator_value"> · {{ t('locator') }}: {{ source.locator_type }} {{ source.locator_value }}</span>
                <span v-else> · {{ proposal.preview.sourceLocators[index]?.status || t('unknown') }}</span>
                <span v-if="source.verification_status"> · {{ t(`verification_${source.verification_status}`) }}</span>
                <span v-if="source.translator_name"> · {{ t('translator') }}: {{ source.translator_name }}</span>
                <a v-if="source.source_url" :href="source.source_url" target="_blank" rel="noopener noreferrer" class="ml-1 underline">{{ t('open_source') }}</a>
                <span v-if="proposal.preview.sourceLocators[index]?.reason"> — {{ proposal.preview.sourceLocators[index].reason }}</span>
              </li>
            </ul>
            <p><strong>{{ t('attributions') }}:</strong> {{ attributionSummary(proposal) || t('none') }}</p>
            <p class="break-all font-mono text-xs text-gray-500">{{ t('fingerprint') }}: {{ proposal.fingerprint }}</p>
          </div>
        </details>

        <p v-if="!proposal.isLatest" class="mt-4 text-sm text-gray-500">{{ t('superseded') }}</p>
        <div v-else-if="!proposal.appliedAt && !hasFinalDecision(proposal)" class="mt-5 border-t border-gray-100 pt-4 dark:border-gray-800">
          <fieldset class="grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            <legend class="mb-2 text-sm font-medium text-gray-800 dark:text-gray-200">{{ t('checklist') }}</legend>
            <label v-for="check in checks" :key="check.key" class="flex min-h-11 items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input :checked="reviewChecks[proposal.id]?.[check.key] ?? false" type="checkbox" class="h-4 w-4 rounded border-gray-400 accent-gray-900 dark:accent-gray-100" @change="setCheck(proposal.id, check.key, $event)" />
              {{ t(check.label) }}
            </label>
          </fieldset>
          <div class="mt-4 flex flex-wrap items-center gap-3">
            <button :disabled="busyId === proposal.id || !readyToApprove(proposal.id)" class="min-h-11 rounded-md bg-gray-950 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-gray-100 dark:text-gray-950" @click="decide(proposal, 'approved')">{{ t('approve') }}</button>
            <button :disabled="busyId === proposal.id" class="min-h-11 rounded-md border border-gray-300 px-4 text-sm text-gray-700 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300" @click="decide(proposal, 'rejected')">{{ t('reject') }}</button>
            <span class="text-xs text-gray-500">{{ t('decision_separation') }}</span>
          </div>
        </div>
        <div v-if="proposal.appliedAt && proposal.appliedQuoteStatus === 'pending'" class="mt-5 border-t border-gray-100 pt-4 dark:border-gray-800">
          <p class="mb-3 text-sm text-gray-700 dark:text-gray-300">{{ t('final_review_intro') }}</p>
          <fieldset class="grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            <legend class="mb-2 text-sm font-medium text-gray-800 dark:text-gray-200">{{ t('checklist') }}</legend>
            <label v-for="check in checks" :key="check.key" class="flex min-h-11 items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input :checked="reviewChecks[proposal.id]?.[check.key] ?? false" type="checkbox" class="h-4 w-4 rounded border-gray-400 accent-gray-900 dark:accent-gray-100" @change="setCheck(proposal.id, check.key, $event)" />
              {{ t(check.label) }}
            </label>
          </fieldset>
          <div class="mt-4 flex flex-wrap items-center gap-3">
            <button :disabled="busyId === proposal.id || !readyToApprove(proposal.id)" class="min-h-11 rounded-md bg-gray-950 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-gray-100 dark:text-gray-950" @click="publish(proposal)">{{ t('publish') }}</button>
            <span class="text-xs text-gray-500">{{ t('final_separation') }}</span>
          </div>
        </div>
        <p v-else-if="proposal.appliedAt && proposal.appliedQuoteStatus === 'approved'" class="mt-4 text-sm text-gray-600 dark:text-gray-400">{{ t('published') }}</p>
        <div v-else-if="hasFinalDecision(proposal)" class="mt-4 flex flex-wrap items-center gap-3 text-sm text-gray-600 dark:text-gray-400">
          <p>{{ decisionLabel(proposal) }}</p>
          <button v-if="hasActiveApproval(proposal)" :disabled="busyId === proposal.id" class="min-h-11 rounded-md border border-gray-300 px-4 text-sm text-gray-700 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300" @click="decide(proposal, 'rejected')">{{ t('revoke_approval') }}</button>
        </div>
      </li>
    </ol>
    <div v-if="nextBeforeId" class="border-t border-gray-200 py-5 text-center dark:border-gray-800">
      <button :disabled="loadingMore" class="min-h-11 rounded-md border border-gray-300 px-5 text-sm text-gray-800 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200" @click="loadMore">{{ loadingMore ? t('loading') : t('load_more') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { getQuoteProposalReviewPreview } from '~/utils/quote-proposal-review'

definePageMeta({ layout: 'admin', middleware: 'admin' })
const { $t: t } = useI18n()
const { showErrorToast } = useErrorToast()
useHead({ title: t('meta_title') as string })

const proposals = ref<any[]>([])
const loading = ref(true)
const loadingMore = ref(false)
const error = ref('')
const busyId = ref<number | null>(null)
const nextBeforeId = ref<number | null>(null)
const reviewChecks = reactive<Record<number, Record<string, boolean>>>({})
const checks = [
  { key: 'witness', label: 'check_witness' },
  { key: 'text', label: 'check_text' },
  { key: 'context', label: 'check_context' },
  { key: 'attribution', label: 'check_attribution' },
  { key: 'translation', label: 'check_translation' },
]

function latestDecision(proposal: any) { return proposal.decisions?.at(-1) }
function hasActiveApproval(proposal: any) {
  const decision = latestDecision(proposal)
  return decision?.decision === 'approved' && decision.expiresAt && new Date(decision.expiresAt).getTime() > Date.now()
}
function hasFinalDecision(proposal: any) { return latestDecision(proposal)?.decision === 'rejected' || hasActiveApproval(proposal) }
function readyToApprove(id: number) { return checks.every(check => reviewChecks[id]?.[check.key]) }
function setCheck(id: number, key: string, event: Event) {
  reviewChecks[id] ??= Object.fromEntries(checks.map(check => [check.key, false]))
  reviewChecks[id][key] = (event.target as HTMLInputElement).checked
}
function decisionLabel(proposal: any) { return latestDecision(proposal)?.decision === 'rejected' ? `${t('rejected')}: ${latestDecision(proposal).reason || ''}` : t('approved_waiting') }
function formatDate(value: string | number) {
  const timestamp = typeof value === 'number' ? value : Number.isNaN(Number(value)) ? value : Number(value)
  return new Date(typeof timestamp === 'number' && timestamp < 1e12 ? timestamp * 1000 : timestamp).toLocaleString()
}
function attributionSummary(proposal: any) {
  const entries = proposal.appliedAt ? proposal.currentAttributions : proposal.attributions
  return (entries ?? []).map((item: any) => [item.authorName ?? item.author_name, item.referenceName ?? item.reference_name].filter(Boolean).join(' · ') || `#${item.authorId ?? item.author_id ?? item.referenceId ?? item.reference_id}`).join(', ')
}
function contextForReview(proposal: any) { return proposal.appliedAt ? proposal.currentContext : proposal.preview.context }
function sourcesFor(proposal: any) {
  if (!proposal.appliedAt) return proposal.preview.sources
  return (proposal.currentSources ?? []).map((source: any) => ({
    source_url: source.sourceUrl,
    source_type: source.sourceType,
    source_medium: source.sourceMedium,
    label: source.label,
    locator_type: source.locatorType,
    locator_value: source.locatorValue,
    translator_name: source.translatorName,
    verification_status: source.verificationStatus,
  }))
}

async function load(append = false) {
  if (append) loadingMore.value = true
  else loading.value = true
  error.value = ''
  try {
    const response: any = await $fetch('/api/admin/quote-proposals', { query: append && nextBeforeId.value ? { before_id: nextBeforeId.value } : undefined })
    const page = (response.data ?? []).map((proposal: any) => ({
      ...proposal,
      preview: getQuoteProposalReviewPreview(proposal),
    }))
    proposals.value = append ? [...proposals.value, ...page] : page
    nextBeforeId.value = response.next_before_id ?? null
    for (const proposal of page) reviewChecks[proposal.id] ??= Object.fromEntries(checks.map(check => [check.key, false]))
  } catch (cause) {
    error.value = String((cause as any)?.data?.message || t('load_error'))
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

async function loadMore() { await load(true) }

async function decide(proposal: any, decision: 'approved' | 'rejected') {
  const reason = decision === 'rejected' ? window.prompt(String(t('reject_reason'))) : null
  if (decision === 'rejected' && !reason?.trim()) return
  busyId.value = proposal.id
  try {
    await $fetch(`/api/admin/quote-proposals/${proposal.id}/decision`, {
      method: 'POST',
      body: { decision, reason, review_checks: decision === 'approved' ? reviewChecks[proposal.id] : undefined },
    })
    await load()
  } catch (cause) {
    showErrorToast(cause, String(t('decision_error')))
  } finally { busyId.value = null }
}

async function publish(proposal: any) {
  busyId.value = proposal.id
  try {
    await $fetch(`/api/admin/quotes/${proposal.appliedQuoteId}/moderate`, {
      method: 'POST',
      body: { action: 'approve', review_checks: reviewChecks[proposal.id] },
    })
    await load()
  } catch (cause) {
    showErrorToast(cause, String(t('decision_error')))
  } finally { busyId.value = null }
}

onMounted(load)
</script>
