import test from 'node:test'
import assert from 'node:assert/strict'
import { HeartMetrics, STALE_MS } from '../src/heart-metrics.js'
import { parseHeartRate, connectHeartCast } from '../src/heartcast.js'

const packet = (...bytes) => new DataView(Uint8Array.from(bytes).buffer)

test('BLE flags select UINT8 or little-endian UINT16, ignoring optional fields', () => {
  assert.equal(parseHeartRate(packet(0x10, 84, 0x20, 0x03)), 84)
  assert.equal(parseHeartRate(packet(0x07, 1, 1)), 257)
  assert.equal(parseHeartRate(packet(0x01, 129, 0)), 129)
})

test('reject truncated, zero and no-contact measurements', () => {
  for (const bytes of [[], [0], [1, 80], [0, 0], [4, 88]]) {
    assert.equal(parseHeartRate(packet(...bytes)), null)
  }
})

test('require a stable period, then keep baseline until manually recalibrated', () => {
  const m = new HeartMetrics()
  m.add(90, 0)
  m.add(70, 1000)
  m.add(71, 4000)
  assert.equal(m.hrBaseline, null)
  m.add(72, 5000)
  assert.equal(m.hrBaseline, 71)
  m.add(87, 6000)
  const data = m.read(7000)
  assert.equal(data.raw, 87)
  assert.ok(data.hr > 72 && data.hr < 87)
  assert.equal(data.hrOffset, data.hr - 71)
  assert.ok(m.calibrate(7000))
  assert.equal(m.read(7000).hrOffset, 0)
})

test('use elapsed time and compute BPM dispersion, not RR variability', () => {
  const m = new HeartMetrics()
  m.add(60, 0)
  m.add(64, 1000)
  assert.equal(m.read(1000).hrDelta, 4)
  m.add(68, 4000)
  const data = m.read(4000)
  const [, b, c] = m.history
  const slope = (-5 * 60 - 2 * b.raw + 7 * c.raw) / 26
  assert.ok(Math.abs(data.hrDelta - (slope + (4 - slope) * Math.exp(-3 / 2.5))) < 0.000001)
  assert.equal(data.hrVolatility, Math.sqrt(32 / 3))
})

test('rise, fall and settle as old samples leave the windows', () => {
  const m = new HeartMetrics()
  for (let s = 0; s <= 10; s++) m.add(60 + 2 * s, s * 1000)
  assert.ok(m.hrDelta > 1.8)
  for (let s = 11; s <= 30; s++) m.add(100 - 2 * s, s * 1000)
  assert.ok(m.hrDelta < -1.6)
  for (let s = 31; s <= 65; s++) m.add(40, s * 1000)
  assert.ok(Math.abs(m.hrDelta) < 0.01)
  assert.ok(m.hrVolatility < 0.02)
  assert.equal(m.history.length, 31)
})

test('stale readings cannot calibrate or contribute to the next trend', () => {
  const m = new HeartMetrics()
  m.add(60, 0)
  m.add(61, 2000)
  m.add(62, 4000)
  const later = 4000 + STALE_MS
  assert.equal(m.read(later).hr, null)
  assert.equal(m.calibrate(later), false)
  m.add(90, later)
  assert.equal(m.read(later).hr, 90)
  assert.equal(m.hrDelta, null)
  assert.equal(m.hrBaseline, 61)
})

test('request the correct service, receive notifications and detach after a drop', async () => {
  const device = new EventTarget()
  const characteristic = new EventTarget()
  const samples = []
  let drops = 0
  characteristic.startNotifications = async () => {
    characteristic.value = packet(0, 75)
    characteristic.dispatchEvent(new Event('characteristicvaluechanged'))
  }
  device.gatt = {
    connected: true,
    connect: async () => device.gatt,
    disconnect: () => { device.gatt.connected = false },
    getPrimaryService: async id => {
      assert.equal(id, 0x180d)
      return {
        getCharacteristic: async key => {
          assert.equal(key, 0x2a37)
          return characteristic
        },
      }
    },
  }
  navigator.bluetooth = {
    requestDevice: async options => {
      assert.ok(options.filters[0].services.includes(0x180d))
      return device
    },
  }
  await connectHeartCast(bpm => samples.push(bpm), () => drops++)
  device.dispatchEvent(new Event('gattserverdisconnected'))
  characteristic.dispatchEvent(new Event('characteristicvaluechanged'))
  assert.deepEqual(samples, [75])
  assert.equal(drops, 1)
  assert.equal(device.gatt.connected, false)
})

test('two samples establish a trend, but not an automatic baseline', () => {
  const m = new HeartMetrics()
  m.add(74, 0)
  m.add(74, 5000)
  assert.equal(m.hrBaseline, null)
  assert.equal(m.hrDelta, 0)
  assert.equal(m.hrVolatility, null)
})

test('sparse notifications can age out of the 20 s and 15 s windows separately', () => {
  const m = new HeartMetrics()
  for (const time of [0, 2000, 4000, 13000]) m.add(73, time)
  assert.equal(m.hrDelta, 0)
  assert.equal(m.hrVolatility, 0)
  m.add(73, 22000)
  assert.equal(m.hrVolatility, null)
})

test('5 second packets change the target without jumping, inventing samples or delaying the trend', () => {
  const m = new HeartMetrics()
  m.add(60, 0)
  m.add(72, 5100)
  assert.equal(m.read(5100).hr, 60)
  assert.equal(m.read(5100).raw, 72)
  assert.equal(m.read(5100).hrDelta, 12 / 5.1)
  for (let t = 5200; t < 10000; t += 100) {
    assert.ok(m.read(t).hr > m.read(t - 100).hr)
  }
  assert.ok(m.read(10000).hr > 71.8)
  assert.equal(m.history.length, 2)
  const before = m.read(10400).hr
  m.add(65, 10400)
  assert.equal(m.read(10400).hr, before)
  assert.ok(m.read(11000).hr < before)
})
