import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import istanbulCoverage from 'istanbul-lib-coverage';

async function readCoverage(filename) {
  const raw = await readFile(filename, 'utf8');
  return istanbulCoverage.createCoverageMap(JSON.parse(raw));
}

const unit = await readCoverage('coverage/coverage-final.json');
const selenium = await readCoverage('coverage/selenium-coverage.json');
const canonical = (file) => path.resolve(file).replaceAll('\\', '/');
const browserFiles = new Map(selenium.files().map((file) => [canonical(file), file]));
if (!browserFiles.size) throw new Error('Нет покрытия Selenium. Запустите npm run test:selenium.');

const rows = unit.files().sort().map((file) => {
  const lines = unit.fileCoverageFor(file).getLineCoverage();
  const browserFile = browserFiles.get(canonical(file));
  const browserLines = browserFile ? selenium.fileCoverageFor(browserFile).getLineCoverage() : {};
  const uncovered = Object.keys(lines).filter((line) => !lines[line] && !browserLines[line]);
  const total = Object.keys(lines).length;
  return {
    file: path.relative(process.cwd(), file).replaceAll('\\', '/'),
    total,
    covered: total - uncovered.length,
    uncovered: uncovered.map(Number),
  };
});

const total = rows.reduce((sum, row) => sum + row.total, 0);
const covered = rows.reduce((sum, row) => sum + row.covered, 0);
const percent = Number((100 * covered / total).toFixed(2));
const unitSummary = unit.getCoverageSummary().toJSON();
console.table(rows.map(({ uncovered, ...row }) => ({ ...row, uncovered: uncovered.join(', ') })));
console.log(`React · Vitest + Selenium · ${covered}/${total} строк (${percent}%)`);
await writeFile('coverage/qa-summary.json', JSON.stringify({ covered, total, percent, unit: unitSummary, files: rows }, null, 2));
if (percent < 90) process.exitCode = 1;
