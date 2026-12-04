// Loaded before every test file (npm test): rango's folders (config, state, data)
// point to a throwaway folder, so no test reads, moves or writes the ones of the
// computer it runs on. The runner makes it; the test files it starts inherit it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.HM_TEST_HOME) {
  const home = mkdtempSync(join(tmpdir(), 'hm-test-home-'));
  process.env.HM_TEST_HOME = home;
  process.on('exit', () => rmSync(home, { recursive: true, force: true }));
}
const home = process.env.HM_TEST_HOME;
process.env.XDG_CONFIG_HOME = join(home, 'config');
process.env.XDG_STATE_HOME = join(home, 'state');
process.env.XDG_DATA_HOME = join(home, 'data');
