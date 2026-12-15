<template>
  <div class="space-y-7">
    <header class="flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 pb-6 dark:border-gray-800">
      <div class="max-w-3xl">
        <h1 class="font-serif text-3xl font-400 tracking-[-0.02em] text-gray-950 dark:text-gray-50 md:text-4xl">{{ $t('title') }}</h1>
        <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-400">{{ $t('subtitle') }}</p>
      </div>
      <NButton btn="outline-gray" class="min-h-10 px-4" leading="i-ph-arrows-clockwise" :disabled="loading" @click="refresh">
        {{ $t('refresh') }}
      </NButton>
    </header>

    <nav class="flex gap-6 border-b border-gray-200 dark:border-gray-800" :aria-label="$t('title') as string" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.value"
        type="button"
        role="tab"
        :id="`${tab.value}-tab`"
        :aria-controls="`${tab.value}-panel`"
        :aria-selected="activeTab === tab.value"
        :class="[
          'relative -mb-px flex min-h-12 items-center gap-2 border-b-2 px-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500 motion-reduce:transition-none',
          activeTab === tab.value ? 'border-gray-950 font-600 text-gray-950 dark:border-gray-100 dark:text-gray-50' : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100',
        ]"
        @click="activeTab = tab.value"
      >
        {{ $t(tab.label) }}
        <span v-if="tab.value === 'proposals' && pendingCount" class="rounded-full bg-gray-200 px-2 py-0.5 text-xs tabular-nums text-gray-700 dark:bg-gray-800 dark:text-gray-200">{{ pendingCount }}</span>
      </button>
    </nav>

    <p v-if="error" role="alert" class="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
      {{ error }}
    </p>

    <section v-if="activeTab === 'proposals'" id="proposals-panel" role="tabpanel" aria-labelledby="proposals-tab" class="grid gap-8 xl:grid-cols-[minmax(17rem,0.82fr)_minmax(0,1.65fr)]">
      <aside aria-labelledby="proposal-queue-title">
        <div class="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="proposal-queue-title" class="font-serif text-xl text-gray-950 dark:text-gray-50">{{ $t('queue_title') }}</h2>
          <span class="text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ proposals.length }} {{ $t('records') }}</span>
        </div>
        <div class="mb-3 flex gap-2" role="group" :aria-label="$t('proposal_filter_label') as string">
          <NButton btn="outline-gray" class="min-h-9 px-3 text-xs" :aria-pressed="proposalStatus === 'active'" :disabled="loading" @click="setProposalStatus('active')">{{ $t('active_proposals') }}</NButton>
          <NButton btn="outline-gray" class="min-h-9 px-3 text-xs" :aria-pressed="proposalStatus === 'all'" :disabled="loading" @click="setProposalStatus('all')">{{ $t('all_proposals') }}</NButton>
        </div>
        <div v-if="loading && proposals.length === 0" class="divide-y divide-gray-200 border-y border-gray-200 dark:divide-gray-800 dark:border-gray-800" aria-live="polite">
          <div v-for="index in 4" :key="index" class="animate-pulse space-y-2 py-4">
            <div class="h-3 w-2/3 rounded bg-gray-200 dark:bg-gray-800" />
            <div class="h-3 w-1/3 rounded bg-gray-100 dark:bg-gray-900" />
          </div>
        </div>
        <div v-else-if="proposals.length" class="divide-y divide-gray-200 border-y border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          <button
            v-for="proposal in proposals"
            :key="proposal.id"
            type="button"
            :aria-current="selectedId === proposal.id ? 'true' : undefined"
            :class="[
              'block w-full px-3 py-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gray-500 motion-reduce:transition-none',
              selectedId === proposal.id ? 'bg-gray-100 dark:bg-white/[0.06]' : 'hover:bg-gray-50 dark:hover:bg-white/[0.03]',
            ]"
            @click="selectedId = proposal.id"
          >
            <span class="flex items-center justify-between gap-3">
              <span class="truncate font-sans text-sm font-600 text-gray-900 dark:text-gray-100">{{ proposal.content.name }}</span>
              <span :class="statusClass(proposal.status)" class="shrink-0 rounded px-2 py-1 text-[11px] font-600">{{ $t(`status_${proposal.status}`) }}</span>
            </span>
            <span class="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500 dark:text-gray-400">
              <span>{{ $t(`operation_${proposal.operation}`) }}</span>
              <span aria-hidden="true">·</span>
              <span class="truncate">{{ proposal.slug }}</span>
            </span>
            <span class="mt-2 block text-[11px] tabular-nums text-gray-400 dark:text-gray-500">{{ formatDate(proposal.created_at) }}</span>
          </button>
        </div>
        <div v-else class="border-y border-gray-200 py-10 text-center dark:border-gray-800">
          <p class="font-serif text-xl text-gray-800 dark:text-gray-200">{{ $t('empty_queue_title') }}</p>
          <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">{{ $t('empty_queue_body') }}</p>
        </div>
        <div v-if="proposalHasMore" class="pt-3 text-center">
          <NButton btn="outline-gray" class="min-h-10 px-4" :disabled="proposalLoadingMore" @click="loadMoreProposals">{{ $t('load_more') }}</NButton>
        </div>
      </aside>

      <main v-if="selectedProposal" class="min-w-0 space-y-6" aria-labelledby="proposal-detail-title">
        <div class="flex flex-wrap items-start justify-between gap-4 border-b border-gray-200 pb-4 dark:border-gray-800">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span :class="statusClass(selectedProposal.status)" class="rounded px-2 py-1 text-[11px] font-600">{{ $t(`status_${selectedProposal.status}`) }}</span>
              <span class="text-xs text-gray-500 dark:text-gray-400">{{ $t(`operation_${selectedProposal.operation}`) }} · #{{ selectedProposal.id }}</span>
            </div>
            <h2 id="proposal-detail-title" class="mt-3 break-words font-serif text-2xl text-gray-950 dark:text-gray-50 sm:text-3xl">{{ selectedProposal.content.name }}</h2>
            <p class="mt-1 break-all font-mono text-xs text-gray-500 dark:text-gray-400">{{ selectedProposal.slug }}</p>
          </div>
          <div class="shrink-0 text-right text-xs leading-5 text-gray-500 dark:text-gray-400">
            <p>{{ $t('submitted') }}<br><time :datetime="dateTime(selectedProposal.created_at)">{{ formatDate(selectedProposal.created_at) }}</time></p>
            <p class="mt-2">{{ $t('expires') }}<br><time :datetime="dateTime(selectedProposal.expires_at)">{{ formatDate(selectedProposal.expires_at) }}</time></p>
            <p v-if="selectedProposal.approved_by" class="mt-2">{{ $t('approved_by') }} #{{ selectedProposal.approved_by }}</p>
          </div>
        </div>

        <div v-if="selectedProposal.review_warning" role="note" class="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-100">
          <span class="font-600">{{ $t('public_impact') }}</span> {{ $t('published_impact_desc') }}
        </div>

        <section class="space-y-2" aria-labelledby="digest-title">
          <h3 id="digest-title" class="text-xs font-600 uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">{{ $t('review_digest') }}</h3>
          <code class="block break-all rounded-md bg-gray-100 px-3 py-2 font-mono text-xs leading-5 text-gray-800 dark:bg-gray-900 dark:text-gray-200">{{ selectedProposal.digest }}</code>
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ $t('digest_help') }}</p>
        </section>

        <section class="space-y-3" aria-labelledby="changes-title">
          <h3 id="changes-title" class="font-serif text-xl text-gray-950 dark:text-gray-50">{{ $t('changes_title') }}</h3>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="min-w-0 border-y border-gray-200 py-3 dark:border-gray-800">
              <p class="mb-2 text-xs font-600 uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ $t('before') }}</p>
              <p class="break-words text-sm text-gray-700 dark:text-gray-300">{{ selectedProposal.diff.theme.before?.name || '—' }}</p>
              <p class="mt-1 break-words text-xs leading-5 text-gray-500 dark:text-gray-400">{{ selectedProposal.diff.theme.before?.description || '—' }}</p>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ selectedProposal.diff.theme.before?.language || '—' }}</p>
            </div>
            <div class="min-w-0 border-y border-gray-200 py-3 dark:border-gray-800">
              <p class="mb-2 text-xs font-600 uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ $t('after') }}</p>
              <p class="break-words text-sm font-600 text-gray-900 dark:text-gray-100">{{ selectedProposal.diff.theme.after.name }}</p>
              <p class="mt-1 break-words text-xs leading-5 text-gray-600 dark:text-gray-400">{{ selectedProposal.diff.theme.after.description || '—' }}</p>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ selectedProposal.diff.theme.after.language || '—' }}</p>
            </div>
          </div>

          <div class="grid gap-6 pt-2 lg:grid-cols-2">
            <div>
              <h4 class="mb-2 text-sm font-600 text-gray-900 dark:text-gray-100">{{ $t('translations') }}</h4>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <p class="mb-1 text-[11px] font-600 uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ $t('before') }}</p>
                  <p v-if="!selectedProposal.diff.translations.before.length" class="text-sm text-gray-500 dark:text-gray-400">{{ $t('none') }}</p>
                  <ul v-else class="divide-y divide-gray-200 dark:divide-gray-800">
                    <li v-for="translation in selectedProposal.diff.translations.before" :key="translation.language" class="py-2 first:pt-1">
                      <p class="text-sm text-gray-700 dark:text-gray-300">{{ translation.language }} · {{ translation.name }}</p>
                      <p class="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">{{ translation.description || '—' }}</p>
                      <dl v-if="translation.home_copy && Object.keys(translation.home_copy).length" class="mt-2 grid gap-x-2 gap-y-1">
                        <template v-for="(value, key) in translation.home_copy" :key="key"><dt class="text-[10px] text-gray-500">{{ key }}</dt><dd class="break-words text-xs text-gray-700 dark:text-gray-300">{{ value }}</dd></template>
                      </dl>
                    </li>
                  </ul>
                </div>
                <div>
                  <p class="mb-1 text-[11px] font-600 uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ $t('after') }}</p>
                  <p v-if="!selectedProposal.diff.translations.after.length" class="text-sm text-gray-500 dark:text-gray-400">{{ $t('none') }}</p>
                  <ul v-else class="divide-y divide-gray-200 dark:divide-gray-800">
                    <li v-for="translation in selectedProposal.diff.translations.after" :key="translation.language" class="py-2 first:pt-1">
                      <p class="text-sm font-600 text-gray-800 dark:text-gray-200">{{ translation.language }} · {{ translation.name }}</p>
                      <p class="mt-1 text-xs leading-5 text-gray-600 dark:text-gray-400">{{ translation.description || '—' }}</p>
                      <dl v-if="translation.home_copy && Object.keys(translation.home_copy).length" class="mt-2 grid gap-x-2 gap-y-1">
                        <template v-for="(value, key) in translation.home_copy" :key="key"><dt class="text-[10px] text-gray-500">{{ key }}</dt><dd class="break-words text-xs text-gray-800 dark:text-gray-200">{{ value }}</dd></template>
                      </dl>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
            <div>
              <h4 class="mb-2 text-sm font-600 text-gray-900 dark:text-gray-100">{{ $t('filters') }}</h4>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <p class="mb-1 text-[11px] font-600 uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ $t('before') }}</p>
                  <p v-if="!selectedProposal.diff.filters.before.length" class="text-sm text-gray-500 dark:text-gray-400">{{ $t('none') }}</p>
                  <ul v-else class="divide-y divide-gray-200 dark:divide-gray-800">
                    <li v-for="filter in selectedProposal.diff.filters.before" :key="`${filter.type}:${filter.value}`" class="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1">
                      <span class="break-all text-sm text-gray-700 dark:text-gray-300">{{ filter.value }}</span><span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">{{ filter.type }} · {{ filter.match_mode }}</span>
                    </li>
                  </ul>
                </div>
                <div>
                  <p class="mb-1 text-[11px] font-600 uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ $t('after') }}</p>
                  <p v-if="!selectedProposal.diff.filters.after.length" class="text-sm text-gray-500 dark:text-gray-400">{{ $t('none') }}</p>
                  <ul v-else class="divide-y divide-gray-200 dark:divide-gray-800">
                    <li v-for="filter in selectedProposal.diff.filters.after" :key="`${filter.type}:${filter.value}`" class="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1">
                      <span class="break-all text-sm text-gray-800 dark:text-gray-200">{{ filter.value }}</span><span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">{{ filter.type }} · {{ filter.match_mode }}</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="space-y-2" aria-labelledby="rationale-title">
          <h3 id="rationale-title" class="font-serif text-xl text-gray-950 dark:text-gray-50">{{ $t('rationale') }}</h3>
          <p class="max-w-3xl whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-300">{{ selectedProposal.rationale }}</p>
        </section>

        <section class="grid gap-6 border-t border-gray-200 pt-5 dark:border-gray-800 sm:grid-cols-2">
          <div>
            <h3 class="mb-2 text-sm font-600 text-gray-900 dark:text-gray-100">{{ $t('references') }}</h3>
            <ul class="space-y-3">
              <li v-for="(reference, index) in selectedProposal.references" :key="`${reference.url}:${index}`" class="text-sm">
                <a :href="reference.url" target="_blank" rel="noopener noreferrer" class="break-words font-600 text-gray-900 underline decoration-gray-300 underline-offset-4 hover:decoration-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500 dark:text-gray-100 dark:decoration-gray-700 dark:hover:decoration-gray-300">{{ reference.title }}</a>
                <p class="mt-1 break-words text-xs leading-5 text-gray-500 dark:text-gray-400">{{ reference.locator }}</p>
              </li>
            </ul>
          </div>
          <div>
            <h3 class="mb-2 text-sm font-600 text-gray-900 dark:text-gray-100">{{ $t('evidence') }}</h3>
            <ul class="space-y-3">
              <li v-for="(item, index) in selectedProposal.evidence" :key="`${item.url}:${index}`" class="text-sm">
                <p class="font-600 text-gray-800 dark:text-gray-200">{{ item.claim }}</p>
                <blockquote class="mt-1 border-s border-gray-300 ps-3 text-xs leading-5 text-gray-600 dark:border-gray-700 dark:text-gray-400">{{ item.excerpt }}</blockquote>
                <a :href="item.url" target="_blank" rel="noopener noreferrer" class="mt-1 inline-block break-all text-xs text-gray-600 underline underline-offset-4 hover:text-gray-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500 dark:text-gray-400 dark:hover:text-gray-100">{{ item.url }} · {{ item.locator }}</a>
              </li>
            </ul>
          </div>
        </section>

        <section v-if="canDecide" class="space-y-4 border-t border-gray-200 pt-5 dark:border-gray-800" aria-labelledby="decision-title">
          <div>
            <h3 id="decision-title" class="font-serif text-xl text-gray-950 dark:text-gray-50">{{ $t('decision_title') }}</h3>
            <p class="mt-1 text-sm leading-5 text-gray-600 dark:text-gray-400">{{ $t(selectedProposal.status === 'approved' ? 'revoke_help' : 'decision_help') }}</p>
          </div>
          <label class="block text-xs text-gray-600 dark:text-gray-400">
            {{ $t('reason_label') }}
            <textarea v-model="decisionReason" rows="3" maxlength="1000" class="mt-1 block w-full resize-y rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500 dark:border-gray-700 dark:text-gray-100" :placeholder="$t('reason_placeholder') as string" />
          </label>
          <p v-if="selectedProposal.status === 'pending'" class="text-xs text-gray-500 dark:text-gray-400">{{ $t('reject_reason') }}</p>
          <div class="flex flex-wrap gap-2">
            <NButton v-if="selectedProposal.status === 'pending'" btn="solid-black" class="min-h-10 px-4" leading="i-ph-check" :disabled="submitting" @click="submitDecision('approved')">{{ $t('approve') }}</NButton>
            <NButton v-if="selectedProposal.status === 'pending'" btn="outline-gray" class="min-h-10 px-4" leading="i-ph-x" :disabled="submitting || !decisionReason.trim()" @click="submitDecision('rejected')">{{ $t('reject') }}</NButton>
            <NButton v-if="selectedProposal.status === 'approved'" btn="outline-gray" class="min-h-10 px-4" leading="i-ph-prohibit" :disabled="submitting || !decisionReason.trim()" @click="submitDecision('revoked')">{{ $t('revoke') }}</NButton>
          </div>
        </section>
      </main>

      <div v-else-if="loading" class="animate-pulse space-y-4 py-4" aria-live="polite">
        <div class="h-8 w-2/3 rounded bg-gray-200 dark:bg-gray-800" />
        <div class="h-28 rounded bg-gray-100 dark:bg-gray-900" />
      </div>
      <div v-else class="flex min-h-64 flex-col items-center justify-center border-y border-gray-200 px-6 text-center dark:border-gray-800">
        <NIcon name="i-ph-file-magnifying-glass" class="h-8 w-8 text-gray-400 dark:text-gray-600" aria-hidden="true" />
        <p class="mt-3 font-serif text-xl text-gray-800 dark:text-gray-200">{{ $t('select_title') }}</p>
        <p class="mt-1 max-w-md text-sm leading-6 text-gray-500 dark:text-gray-400">{{ $t('select_body') }}</p>
      </div>
    </section>

    <section v-else id="audit-panel" role="tabpanel" aria-labelledby="audit-tab" class="space-y-4">
      <div class="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 class="font-serif text-xl text-gray-950 dark:text-gray-50">{{ $t('audit_title') }}</h2>
          <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ $t('audit_subtitle') }}</p>
        </div>
        <span class="text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ auditEvents.length }} {{ $t('records') }}</span>
      </div>
      <div v-if="auditLoading && auditEvents.length === 0" class="py-12 text-center text-sm text-gray-500 dark:text-gray-400" aria-live="polite">{{ $t('loading') }}</div>
      <div v-else-if="auditEvents.length" class="divide-y divide-gray-200 border-y border-gray-200 dark:divide-gray-800 dark:border-gray-800" :aria-busy="auditLoading">
        <article v-for="item in auditEvents" :key="item.id" class="grid gap-x-5 gap-y-2 py-4 sm:grid-cols-[minmax(8rem,auto)_minmax(0,1fr)]">
          <time class="text-xs tabular-nums text-gray-500 dark:text-gray-400" :datetime="dateTime(item.occurred_at)">{{ formatDate(item.occurred_at) }}</time>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span class="text-sm font-600 text-gray-900 dark:text-gray-100">{{ item.action }}</span>
              <span class="text-xs text-gray-500 dark:text-gray-400">{{ item.outcome }}</span>
              <button v-if="item.proposal_id" type="button" class="text-xs text-gray-600 underline underline-offset-4 hover:text-gray-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500 dark:text-gray-400 dark:hover:text-gray-100" @click="openProposal(item.proposal_id)">#{{ item.proposal_id }}</button>
              <span v-else class="text-xs text-gray-500 dark:text-gray-400">{{ $t('no_proposal') }}</span>
            </div>
            <p v-if="item.actor_user_id || item.api_key_id" class="mt-1 text-xs text-gray-500 dark:text-gray-400">
              <span v-if="item.actor_user_id">{{ $t('actor') }} #{{ item.actor_user_id }}</span>
              <span v-if="item.actor_user_id && item.api_key_id"> · </span>
              <span v-if="item.api_key_id">{{ $t('api_key') }} #{{ item.api_key_id }}</span>
            </p>
            <p v-if="item.reason" class="mt-1 break-words text-xs leading-5 text-gray-600 dark:text-gray-400">{{ item.reason }}</p>
            <p v-if="item.digest" class="mt-1 break-all font-mono text-[11px] text-gray-400 dark:text-gray-500">{{ item.digest }}</p>
            <p v-if="item.request_id || item.application_id" class="mt-1 break-all font-mono text-[11px] text-gray-400 dark:text-gray-500">
              <span v-if="item.request_id">{{ $t('request_id') }}: {{ item.request_id }}</span>
              <span v-if="item.request_id && item.application_id"> · </span>
              <span v-if="item.application_id">{{ $t('application_id') }}: {{ item.application_id }}</span>
            </p>
          </div>
        </article>
      </div>
      <div v-else class="border-y border-gray-200 py-12 text-center text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">{{ $t('empty_audit') }}</div>
      <div v-if="auditHasMore" class="flex justify-center pt-2">
        <NButton btn="outline-gray" class="min-h-10 px-4" :disabled="auditLoading" @click="loadMoreAudit">{{ $t('load_more') }}</NButton>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { $fetch } from 'ofetch'

interface ThemeProposal {
  id: number
  operation: 'create' | 'update'
  slug: string
  status: string
  digest: string
  created_at: string | Date
  expires_at: string | Date
  approved_by: number | null
  review_warning: string | null
  content: { name: string; description: string | null; language: string | null }
  diff: {
    theme: { before: { name: string; description: string | null; language: string | null } | null; after: { name: string; description: string | null; language: string | null } }
    translations: { before: Array<Record<string, any>>; after: Array<Record<string, any>> }
    filters: { before: Array<Record<string, any>>; after: Array<Record<string, any>> }
  }
  rationale: string
  references: Array<{ title: string; url: string; locator: string }>
  evidence: Array<{ claim: string; url: string; locator: string; excerpt: string }>
}

interface ThemeAuditEvent {
  id: number
  proposal_id: number | null
  action: string
  outcome: string
  digest: string | null
  actor_user_id: number | null
  api_key_id: number | null
  request_id: string | null
  application_id: string | null
  reason: string | null
  occurred_at: string | Date
}

definePageMeta({ layout: 'admin', middleware: 'admin' })

const { $t } = useI18n()
const { locale } = useI18nLocale()
useHead({ title: String($t('meta_title')) })

const tabs = [
  { value: 'proposals' as const, label: 'proposals_tab' },
  { value: 'audit' as const, label: 'audit_tab' },
]
const activeTab = ref<'proposals' | 'audit'>('proposals')
const proposals = ref<ThemeProposal[]>([])
const proposalStatus = ref<'active' | 'all'>('active')
const proposalCursor = ref<number | null>(null)
const proposalHasMore = ref(false)
const proposalLoadingMore = ref(false)
const selectedId = ref<number | null>(null)
const auditEvents = ref<ThemeAuditEvent[]>([])
const auditCursor = ref<number | null>(null)
const auditHasMore = ref(false)
const loading = ref(true)
const auditLoading = ref(false)
const submitting = ref(false)
const decisionReason = ref('')
const error = ref('')

const selectedProposal = computed(() => proposals.value.find(item => item.id === selectedId.value) ?? null)
const pendingCount = computed(() => proposals.value.filter(item => item.status === 'pending').length)
const canDecide = computed(() => selectedProposal.value?.status === 'pending' || selectedProposal.value?.status === 'approved')

async function loadProposals(before: number | null = null, append = false) {
  const response = await $fetch<{ data: ThemeProposal[]; pagination: { has_more: boolean; next_cursor: number | null } }>('/api/admin/themes/proposals', {
    query: { limit: 50, status: proposalStatus.value, before: before ?? undefined },
  })
  proposals.value = append ? [...proposals.value, ...response.data] : response.data
  proposalCursor.value = response.pagination.next_cursor
  proposalHasMore.value = response.pagination.has_more
  if (!proposals.value.some(item => item.id === selectedId.value)) selectedId.value = proposals.value[0]?.id ?? null
}

async function setProposalStatus(status: 'active' | 'all') {
  if (proposalStatus.value === status) return
  proposalStatus.value = status
  selectedId.value = null
  loading.value = true
  error.value = ''
  try {
    await loadProposals()
  } catch {
    error.value = String($t('load_error'))
  } finally {
    loading.value = false
  }
}

async function loadMoreProposals() {
  if (proposalLoadingMore.value || proposalCursor.value == null) return
  proposalLoadingMore.value = true
  error.value = ''
  try {
    await loadProposals(proposalCursor.value, true)
  } catch {
    error.value = String($t('load_error'))
  } finally {
    proposalLoadingMore.value = false
  }
}

async function loadAudit(before: number | null = null, append = false) {
  auditLoading.value = true
  try {
    const response = await $fetch<{ data: ThemeAuditEvent[]; pagination: { has_more: boolean; next_cursor: number | null } }>('/api/admin/themes/audit', { query: { before: before ?? undefined, limit: 50 } })
    auditEvents.value = append ? [...auditEvents.value, ...response.data] : response.data
    auditCursor.value = response.pagination.next_cursor
    auditHasMore.value = response.pagination.has_more
  } finally {
    auditLoading.value = false
  }
}

async function refresh() {
  loading.value = true
  error.value = ''
  try {
    await Promise.all([loadProposals(), loadAudit()])
  } catch {
    error.value = String($t('load_error'))
  } finally {
    loading.value = false
  }
}

async function loadMoreAudit() {
  error.value = ''
  try {
    await loadAudit(auditCursor.value, true)
  } catch {
    error.value = String($t('load_error'))
  }
}

async function submitDecision(decision: 'approved' | 'rejected' | 'revoked') {
  if (!selectedProposal.value) return
  if (decision !== 'approved' && !decisionReason.value.trim()) return

  submitting.value = true
  error.value = ''
  try {
    await $fetch(`/api/admin/themes/proposals/${selectedProposal.value.id}/decision`, {
      method: 'POST',
      body: {
        decision,
        digest: selectedProposal.value.digest,
        reason: decisionReason.value.trim() || undefined,
      },
    })
    decisionReason.value = ''
    await refresh()
    activeTab.value = 'proposals'
  } catch (cause: any) {
    error.value = cause?.data?.message || String($t('decision_error'))
  } finally {
    submitting.value = false
  }
}

async function openProposal(proposalId: number) {
  error.value = ''
  try {
    if (!proposals.value.some(item => item.id === proposalId)) {
      const response = await $fetch<{ data: ThemeProposal }>(`/api/admin/themes/proposals/${proposalId}`)
      proposals.value = [response.data, ...proposals.value]
    }
    selectedId.value = proposalId
    activeTab.value = 'proposals'
  } catch {
    error.value = String($t('load_error'))
  }
}

function statusClass(status: string) {
  if (status === 'pending') return 'bg-amber-100 text-amber-900 dark:bg-amber-900/35 dark:text-amber-100'
  if (status === 'approved' || status === 'applied') return 'bg-green-100 text-green-900 dark:bg-green-900/30 dark:text-green-100'
  if (status === 'rejected' || status === 'revoked' || status === 'failed' || status === 'conflicted') return 'bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-100'
  return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
}

function dateTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

function formatDate(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat(locale.value || 'en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date)
}

onMounted(refresh)
</script>
