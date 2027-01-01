// Prices typed per tablet / strip / box are converted to a price per tablet
import assert from 'node:assert/strict'
import { pricePerTablet, unitSize } from '../lib/units.ts'

assert.equal(unitSize('tablet', 10, 10), 1)
assert.equal(unitSize('strip', 10, 10), 10)
assert.equal(unitSize('box', 10, 10), 100)
assert.equal(pricePerTablet(5, 'tablet', 10, 10), 5)
assert.equal(pricePerTablet(50, 'strip', 10, 10), 5)
assert.equal(pricePerTablet(500, 'box', 10, 10), 5)
assert.equal(pricePerTablet(12, 'box', 0, 0), 12)           // missing sizes behave as 1
assert.ok(Math.abs(pricePerTablet(250, 'strip', 14, 3) * 14 - 250) < 1e-9)
console.log('ok - price units (6 checks)')
