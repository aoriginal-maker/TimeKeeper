/**
 * @typedef {{phase: 'idle'} | {phase: 'fetching' | 'translating', job: Promise<import('../shared/ipc-contract.js').NewspaperSnapshot>}} Run
 * @typedef {{entries: Record<string, any>, run: Run, retryTranslationAt: number | null}} RefreshState
 */

/** @returns {RefreshState} */
function createRefreshState(entries) {
  return { entries, run: { phase: 'idle' }, retryTranslationAt: null };
}

/**
 * @param {RefreshState} state
 * @param {Run} run
 * @returns {RefreshState}
 */
function withRun(state, run) {
  return { ...state, run };
}

function canTranslate(state, started, force) {
  return force || state.retryTranslationAt === null || started >= state.retryTranslationAt;
}

module.exports = { createRefreshState, withRun, canTranslate };
