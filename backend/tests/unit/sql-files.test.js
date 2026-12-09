// Checks on the text of the SQL files (no database needed): a file that may run again must not
// undo what a later file changed.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const readSql = (name) => fs.readFileSync(new URL(`../../../database/${name}`, import.meta.url), 'utf8');

describe('SQL files that are safe to run more than once', () => {
  it('11 does not bring back the old penalty rules of 15', () => {
    const extras = readSql('11_extra_features.sql');
    const penalties = readSql('15_band_rates_and_penalties.sql');
    for (const name of ['apply_late_fees', 'check_overdue_bills']) {
      const definition = new RegExp(`CREATE OR REPLACE FUNCTION ${name}\\b`);
      assert.doesNotMatch(extras, definition);
      assert.match(penalties, definition);
    }
  });

  it('15 changes the price of old bills only on its first run', () => {
    const penalties = readSql('15_band_rates_and_penalties.sql');
    assert.doesNotMatch(penalties, /^SELECT reprice_unsent_bills\(\)/m);
    const firstRun = penalties.match(/IF \(SELECT notices_since[^;]*IS NULL THEN([\s\S]*?)END IF;/);
    assert.ok(firstRun, 'the first-install block');
    assert.match(firstRun[1], /PERFORM reprice_unsent_bills\(\);/);
  });
});
