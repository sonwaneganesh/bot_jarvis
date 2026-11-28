import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectWakeWord,
  extractBridgeHostLabel,
  validateBridgeUrl,
} from './wakeWord';

test('detectWakeWord matches case-insensitively with punctuation', () => {
  assert.equal(detectWakeWord('Hey Jarvis'), true);
  assert.equal(detectWakeWord('okay, HEY, JARVIS! turn on the lights'), true);
  assert.equal(detectWakeWord('hey   jarvis'), true);
  assert.equal(detectWakeWord('hello computer'), false);
  assert.equal(detectWakeWord(''), false);
});

test('validateBridgeUrl validates http, https, and relative endpoints', () => {
  assert.deepEqual(validateBridgeUrl('http://localhost:8000/api/tools/'), {
    valid: true,
    normalized: 'http://localhost:8000/api/tools',
  });
  assert.deepEqual(validateBridgeUrl('/api/demo-bridge/tools'), {
    valid: true,
    normalized: '/api/demo-bridge/tools',
  });
  assert.equal(validateBridgeUrl('').valid, false);
  assert.equal(validateBridgeUrl('ftp://localhost:8000').valid, false);
  assert.equal(validateBridgeUrl('not a url').valid, false);
});

test('extractBridgeHostLabel returns clean host or demo label', () => {
  assert.equal(
    extractBridgeHostLabel('http://localhost:8000/api/tools'),
    'localhost:8000'
  );
  assert.equal(
    extractBridgeHostLabel('http://192.168.1.50:8000/api/tools'),
    '192.168.1.50:8000'
  );
  assert.equal(
    extractBridgeHostLabel('/api/demo-bridge/tools'),
    'demo-bridge'
  );
});
