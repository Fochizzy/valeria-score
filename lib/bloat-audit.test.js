import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { collectFiles, dependencyReferences } from '../scripts/audit-bloat.mjs';

test('bloat inventory counts nested files and reports a missing folder as empty', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'valeria-bloat-test-'));
  try {
    fs.mkdirSync(path.join(directory, 'nested'));
    fs.writeFileSync(path.join(directory, 'a'), 'abc');
    fs.writeFileSync(path.join(directory, 'nested', 'b'), '12345');
    assert.deepEqual(collectFiles(directory).map(({ bytes }) => bytes).sort((a, b) => a - b), [3, 5]);
    assert.deepEqual(collectFiles(path.join(directory, 'absent')), []);
  } finally {
    fs.unlinkSync(path.join(directory, 'nested', 'b'));
    fs.unlinkSync(path.join(directory, 'a'));
    fs.rmdirSync(path.join(directory, 'nested'));
    fs.rmdirSync(directory);
  }
});

test('dependency audit counts package subpaths, not similarly named packages', () => {
  const result = dependencyReferences(['react', 'react-native', '@expo/vector-icons', 'expo'], [
    "import { View } from 'react-native';",
    "import { MaterialIcons } from '@expo/vector-icons/MaterialIcons';",
    '"expo"',
    "import 'react-native-web';",
  ]);
  assert.deepEqual(Object.fromEntries(result.map((row) => [row.Dependency, row['Direct reference files']])), {
    react: 0,
    'react-native': 1,
    '@expo/vector-icons': 1,
    expo: 1,
  });
});
