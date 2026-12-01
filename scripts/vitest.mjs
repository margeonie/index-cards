// Startet Vitest mit großgeschriebenem Laufwerksbuchstaben.
// Hintergrund: VS Code öffnet Terminals unter Windows oft als „c:\…“. Vitest lädt sich dann
// doppelt (c:/… und C:/…) und bricht mit „Vitest failed to find the current suite“ ab.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase());
const bin = join(cwd, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(result.status ?? 1);
