import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG, resolveConfig } from '../src/config.js'

test('缺少 config 时返回全部默认值', () => {
  assert.deepEqual(resolveConfig(undefined), { ...DEFAULT_CONFIG })
  assert.deepEqual(resolveConfig(null), { ...DEFAULT_CONFIG })
  assert.deepEqual(resolveConfig({}), { ...DEFAULT_CONFIG })
})

test('默认值符合文档', () => {
  assert.equal(DEFAULT_CONFIG.injectMainMemory, true)
  assert.equal(DEFAULT_CONFIG.injectMaxBytes, 32768)
  assert.equal(DEFAULT_CONFIG.maxFileBytes, 262144)
  assert.equal(DEFAULT_CONFIG.maxFiles, 200)
  assert.equal(DEFAULT_CONFIG.registerTools, true)
})

test('接受合法覆盖', () => {
  const config = resolveConfig({
    injectMainMemory: false,
    injectMaxBytes: 0,
    maxFileBytes: 4096,
    maxFiles: 5,
    registerTools: false,
  })
  assert.equal(config.injectMainMemory, false)
  assert.equal(config.injectMaxBytes, 0)
  assert.equal(config.maxFileBytes, 4096)
  assert.equal(config.maxFiles, 5)
  assert.equal(config.registerTools, false)
})

test('拒绝未知字段', () => {
  assert.throws(() => resolveConfig({ nope: 1 }), /未知的 config 字段 nope/)
})

test('拒绝非对象 config', () => {
  assert.throws(() => resolveConfig([]), /config 必须是对象/)
  assert.throws(() => resolveConfig('x'), /config 必须是对象/)
})

test('拒绝非布尔开关', () => {
  assert.throws(() => resolveConfig({ injectMainMemory: 'yes' }), /injectMainMemory 必须是布尔值/)
  assert.throws(() => resolveConfig({ registerTools: 1 }), /registerTools 必须是布尔值/)
})

test('拒绝越界或非整数数字', () => {
  assert.throws(() => resolveConfig({ injectMaxBytes: -1 }), /injectMaxBytes 必须是/)
  assert.throws(() => resolveConfig({ injectMaxBytes: 1.5 }), /injectMaxBytes 必须是/)
  assert.throws(() => resolveConfig({ maxFileBytes: 10 }), /maxFileBytes 必须是/)
  assert.throws(() => resolveConfig({ maxFiles: 0 }), /maxFiles 必须是/)
  assert.throws(() => resolveConfig({ maxFiles: '10' }), /maxFiles 必须是/)
})
