import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Explicitly separated from the model-downloading image/Worker E2E suite.
const tests = [
  'power-calculation', 'attribute-scoring', 'image-pipeline', 'model-cache', 'model-file-cache',
  'detection-tensor-input', 'sigil-classification', 'analysis-diagnostics',
  'structure-worker-handshake', 'ocr-line-materialization', 'ocr-worker-client',
  'ocr-resource-tracker', 'magia-circle-results', 'runtime-dependencies', 'legal-pages', 'kotodama-vectors',
  'kotodama-input-vectors', 'kotodama-data', 'kotodama-scoring', 'kotodama-lexicon', 'kotodama-app', 'ocr-vocabulary-index', 'dungeon-core', 'dungeon-alchemy', 'dungeon-alchemy-ui', 'dungeon-neutral-loadout', 'dungeon-combat-tuning', 'dungeon-xp-balance', 'dungeon-progression-simulation', 'dungeon-stone-economy', 'dungeon-defense-balance', 'dungeon-defense-power-balance', 'dungeon-debuff-power-balance', 'dungeon-deep-cleanse-simulation', 'dungeon-debuff-role-distribution', 'dungeon-boss-layer-audit', 'dungeon-default-balance', 'dungeon-element-distribution', 'dungeon-enemy-flavor', 'dungeon-normal-affinity', 'dungeon-enemy-durability', 'dungeon-level-design', 'dungeon-themed-drops', 'dungeon-consumable-design', 'dungeon-decade-bonus', 'dungeon-decade-recovery-ui', 'dungeon-ranks', 'dungeon-ranks-ui', 'dungeon-creator-congratulations', 'dungeon-special-items-ui', 'dungeon-status-ui', 'dungeon-icon-guide', 'dungeon-progress', 'dungeon-store', 'dungeon-cloud-sync', 'dungeon-permadeath', 'dungeon-permadeath-fatal-commit', 'dungeon-legacy-images', 'dungeon-relic-provenance', 'dungeon-heir-name', 'dungeon-heir-name-storage', 'dungeon-name-filter', 'dungeon-list-view', 'dungeon-effects', 'dungeon-circle-order', 'dungeon-circle-draw', 'dungeon-circle-synthesize', 'dungeon-loadout', 'dungeon-combat-fx', 'dungeon-cloud-startup', 'dungeon-hot-restore', 'dungeon-magic-knowledge', 'dungeon-circle-ritual', 'dungeon-upgrades', 'dungeon-magic-thumbnails', 'dungeon-circle-photo-controls', 'dungeon-image-urls', 'dungeon-photo-thumbnails', 'dungeon-legacy-cache', 'dungeon-battle-cards', 'dungeon-battle-toast', 'dungeon-battle-thumbnails', 'dungeon-photo-alt', 'dungeon-battle-overlap', 'dungeon-presentation', 'dungeon-tutorial', 'dungeon-magic-stone-tutorial', 'dungeon-ui-transitions', 'dungeon-ui', 'dungeon-return-fx', 'dungeon-return-showcase', 'dungeon-support', 'dungeon-share', 'dungeon-card-favorite', 'dungeon-escape', 'dungeon-ui-upgrade',
];
tests.push('dungeon-display-errata','dungeon-release-monotonic','dungeon-v313-zero-affinity-repro','dungeon-v313-expiring-dizzy-repro','dungeon-v313-before-after','dungeon-v313-zero-hit-matrix','dungeon-v313-combat-ui-runtime','dungeon-v313-postvictory-repro','dungeon-save-atomic','dungeon-magic-ink','dungeon-db-reconnect','dungeon-save-failure-ui','dungeon-muse-regressions','dungeon-muse-12-24-26','dungeon-muse-status-consistency','dungeon-muse-heal-ui','dungeon-cloud-drive-timeout','dungeon-hd2d','dungeon-story');
const root = fileURLToPath(new URL('../', import.meta.url));
for(const test of tests){
  console.log(`\nTesting ${test}`);
  const result = spawnSync(process.execPath, [`tests/test-${test}.mjs`], {cwd:root, stdio:'inherit'});
  if(result.error) throw result.error;
  if(result.status !== 0) process.exit(result.status || 1);
}
console.log(`\nPASS ${tests.length} offline test suites`);
