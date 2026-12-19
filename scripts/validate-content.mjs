// 全ステップの JSON をスキーマと内容の決まりで検証する（npm run validate / build の前に実行）
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import Ajv from 'ajv';
import { contentProblems } from './content-rules.mjs';

const schema = JSON.parse(readFileSync('schema/step.schema.json', 'utf8'));
const catalog = JSON.parse(readFileSync('content/weeks.json', 'utf8'));
const validate = new Ajv({ allErrors: true, allowUnionTypes: true }).compile(schema);
const dir = 'content/steps';
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
const steps = files.map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));

const problems = [];
steps.forEach((s, i) => {
  if (!validate(s)) problems.push(`${files[i]}: ${validate.errors.map((e) => `${e.instancePath} ${e.message}`).join('; ')}`);
});
problems.push(...contentProblems(steps, catalog));

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`ステップ ${steps.length} 件を検証しました。問題はありません。`);
