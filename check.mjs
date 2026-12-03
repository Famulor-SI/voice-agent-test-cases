import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
const valid = (value) => value && typeof value === 'object' && !Array.isArray(value);
const match = (event, pattern) => {
  if (!valid(pattern) || !Object.keys(pattern).length) throw new Error('Empty or invalid matcher');
  return Object.entries(pattern).every(([key, value]) => Object.hasOwn(event, key) && event[key] === value);
};

function byId(items, name) {
  if (!Array.isArray(items) || items.length === 0) throw new Error(name + ' must be a non-empty array');
  const result = new Map();
  for (const item of items) {
    if (!valid(item) || typeof item.id !== 'string' || !item.id || result.has(item.id)) {
      throw new Error('Missing or duplicate ID in ' + name);
    }
    result.set(item.id, item);
  }
  return result;
}

try {
  const cases = byId(load(new URL('./cases.json', import.meta.url)), 'cases');
  const traces = byId(load(process.argv[2] ? resolve(process.argv[2]) : new URL('./traces/pass.json', import.meta.url)), 'traces');
  const extras = [...traces.keys()].filter((id) => !cases.has(id));
  if (extras.length) throw new Error('Unexpected trace IDs: ' + extras.join(', '));
  let passed = 0;
  for (const [id, testcase] of cases) {
    const events = traces.get(id)?.events;
    if (!Array.isArray(events) || !events.every(valid)) throw new Error('Missing or invalid event list for ' + id);
    if (!Array.isArray(testcase.rules) || testcase.rules.length === 0) throw new Error('Missing rules for ' + id);
    const failures = [];
    for (const [i, rule] of testcase.rules.entries()) {
      if (rule.op === 'count') {
        if (!Number.isInteger(rule.equals) || rule.equals < 0) throw new Error('Invalid count for ' + id);
        const actual = events.filter((event) => match(event, rule.where)).length;
        if (actual !== rule.equals) failures.push('rule ' + (i + 1) + ': expected ' + rule.equals + ', observed ' + actual);
      } else if (rule.op === 'before') {
        const first = events.findIndex((event) => match(event, rule.first));
        const then = events.findIndex((event) => match(event, rule.then));
        if (first < 0 || then < 0 || then <= first) failures.push('rule ' + (i + 1) + ': required first occurrences absent or out of order');
      } else {
        throw new Error('Unknown rule for ' + id + ': ' + rule.op);
      }
    }
    if (!failures.length) passed += 1;
    console.log((failures.length ? 'FAIL' : 'PASS') + ' ' + id);
    for (const failure of failures) console.log('  ' + failure);
  }
  console.log(passed + '/' + cases.size + ' cases passed');
  if (passed !== cases.size) process.exitCode = 1;
} catch (error) {
  console.error('Invalid input: ' + error.message);
  process.exitCode = 2;
}
