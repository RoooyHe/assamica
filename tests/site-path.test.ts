import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sitePath } from '../lib/sitePath.ts'

test('站点路径 · basePath 存在时补齐部署前缀', () => {
  const original = process.env.NEXT_PUBLIC_BASE_PATH
  process.env.NEXT_PUBLIC_BASE_PATH = '/tea'
  try {
    assert.equal(sitePath('/api/auth/request-code'), '/tea/api/auth/request-code')
    assert.equal(sitePath('/tea/api/auth/request-code'), '/tea/api/auth/request-code')
    assert.equal(sitePath('/login'), '/tea/login')
  } finally {
    if (original === undefined) delete process.env.NEXT_PUBLIC_BASE_PATH
    else process.env.NEXT_PUBLIC_BASE_PATH = original
  }
})
