export function getQuoteProposalReviewPreview(proposal: { payload?: Record<string, any> }) {
  const payload = proposal.payload ?? {}
  return {
    name: payload.name ?? '',
    language: payload.language ?? '',
    context: payload.context ?? null,
    sources: payload.sources ?? [],
    sourceLocators: payload.source_locators ?? [],
    attributions: payload.attributions ?? [],
  }
}
