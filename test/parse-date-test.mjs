import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';

var parseDate = api.internal.parseDate;

function iso(val, fmt) {
  var d = parseDate(val, fmt);
  return d && d.toISOString().replace('T00:00:00.000Z', '');
}

describe('parse_date()', function () {
  var timezone = process.env.TZ;
  afterEach(function() {
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
  });

  it('output does not depend on the local time zone', function() {
    ['America/New_York', 'Asia/Tokyo', 'UTC'].forEach(function(tz) {
      process.env.TZ = tz;
      assert.equal(iso('2026-02-01'), '2026-02-01');
      assert.equal(iso('2026/2/1'), '2026-02-01');
      assert.equal(iso('2026-02-01 10:30'), '2026-02-01T10:30:00.000Z');
      assert.equal(iso('1/2/2026', 'DD/MM/YYYY'), '2026-02-01');
    });
  });

  it('year-first dates do not need a format', function() {
    assert.equal(iso('2026'), '2026-01-01');
    assert.equal(iso('2026-02'), '2026-02-01');
    assert.equal(iso(' 2026.02.01 '), '2026-02-01');
    assert.equal(iso('2026-02-01T10:30:15.250Z'), '2026-02-01T10:30:15.250Z');
    assert.equal(iso('2026-02-01T10:30:00+02:00'), '2026-02-01T08:30:00.000Z');
    assert.equal(iso('2026-02-01 20:30:00-05'), '2026-02-02T01:30:00.000Z');
    assert.equal(iso('0050-02-01'), '0050-02-01');
  });

  it('formats', function() {
    assert.equal(iso('1/2/2026', 'MM/DD/YYYY'), '2026-01-02');
    assert.equal(iso('01.02.2026', 'DD.MM.YYYY'), '2026-02-01');
    assert.equal(iso('1.2.2026', 'D.M.YYYY'), '2026-02-01');
    assert.equal(iso('20260201', 'YYYYMMDD'), '2026-02-01');
    assert.equal(iso(20260201, 'YYYYMMDD'), '2026-02-01');
    assert.equal(iso('1-Feb-26', 'DD-MMM-YY'), '2026-02-01');
    assert.equal(iso('February 1, 1999', 'MMMM D, YYYY'), '1999-02-01');
    assert.equal(iso('1/2/2026 9:05:30', 'DD/MM/YYYY HH:mm:ss'), '2026-02-01T09:05:30.000Z');
    assert.equal(iso('1/2/70', 'DD/MM/YY'), '1970-02-01');
  });

  it('returns null for empty, invalid and unmatched values', function() {
    ['', ' ', null, undefined, NaN, 'n/a', '2026-02-30', '2026-13-01', '2026-02-01 25:00', '20260201',
      new Date(NaN), {}, true].forEach(function(val) {
      assert.strictEqual(parseDate(val), null, String(val));
    });
    assert.strictEqual(parseDate('25/12/2026', 'MM/DD/YYYY'), null);
    assert.strictEqual(parseDate('2026-02-01', 'DD/MM/YYYY'), null);
    assert.strictEqual(parseDate('1-Foo-2026', 'DD-MMM-YYYY'), null);
    assert.strictEqual(parseDate('202621', 'YYYYMMDD'), null);
  });

  it('dates are returned unchanged', function() {
    var d = new Date();
    assert.strictEqual(parseDate(d), d);
    assert.strictEqual(parseDate(d, 'DD/MM/YYYY'), d);
  });

  it('year-last dates without a format cause an error', function() {
    assert.throws(() => parseDate('1/2/2026'), /'MM\/DD\/YYYY'\) or parse_date\(d, 'DD\/MM\/YYYY'\)/);
    assert.throws(() => parseDate('25.12.26'), /'DD\.MM\.YY'/);
    assert.throws(() => parseDate('1-2-2026 10:30'), /'DD-MM-YYYY HH:mm'/);
  });

  it('invalid formats cause an error', function() {
    ['', 'dd/mm/yyyy', 'DD/MM', 'DD/YYYY', 'YYYY-MM-DD mm', 'MM/MM/YYYY', 5, null].forEach(function(fmt) {
      assert.throws(() => parseDate('1/2/2026', fmt), /Invalid date format/, String(fmt));
    });
  });

  it('works in -each and -filter, with one warning per command', async function() {
    var csv = 'd\n1/2/2026\n25/12/2026\nn/a\n\n31/2/2026';
    var output;
    var log = await captureLogCallsAsync(async function() {
      output = await api.applyCommands(`-i a.csv -each 'd = parse_date(d, "DD/MM/YYYY")'
        -filter 'd > parse_date("2026-03-01")' -o out.json format=json`, {'a.csv': csv});
    });
    assert.deepEqual(JSON.parse(output['out.json']), [{d: '2026-12-25'}]);
    var messages = log.log.filter(str => str.includes('parse_date'));
    assert.equal(messages.length, 1);
    assert(messages[0].includes('[each] parse_date() was unable to read 2 different values, including "n/a"'), messages[0]);
  });
});
