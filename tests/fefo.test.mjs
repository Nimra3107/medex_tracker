// The POS total must match what the database will charge
import assert from 'node:assert/strict'
import { fefo, priceInPaisa } from '../lib/fefo.ts'
const b = (id, quantity, sale_price, expiry_date) => ({ id, quantity, sale_price, expiry_date, created_at: '2026-01-01' })
const list = fefo([b('late', 50, 10, '2028-01-01'), b('soon', 4, 8, '2027-02-01'), b('old', 9, 1, '2026-01-01'), b('empty', 0, 1, '2027-01-01')], '2026-12-23')
assert.deepEqual(list.map(x => x.id), ['soon', 'late'])
assert.equal(priceInPaisa(list, 6), 5200)
assert.equal(priceInPaisa(list, 55), null)
assert.equal(priceInPaisa([b('x', 3, 0.1, '2027-01-01')], 3), 30)
console.log('ok - POS price matches FEFO')
