import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  active,
  defaultCatalog,
  initial,
  lotFactor,
  lotRegion,
  lotSpecies,
  lotVillage,
  quote,
} from '../lib/catalog.ts'

test('名山批次带有产区、山头和树种，并通过山头系数影响价格', () => {
  const ice = defaultCatalog.lots.find((lot) => lot.village === '冰岛')!
  const ban = defaultCatalog.lots.find((lot) => lot.village === '老班章')!
  assert.equal(lotRegion(ice), '临沧')
  assert.equal(lotSpecies(ban), '勐海大叶种')
  assert.ok(lotFactor(ice) > 1 && lotFactor(ban) > 1)
  const base = active(initial(defaultCatalog))
  const ordinary = quote(base).total
  const named = quote({ ...base, lot: ice.id }).total
  assert.ok(named > ordinary)
})
