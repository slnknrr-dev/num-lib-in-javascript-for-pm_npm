//Core: the shape of the exports and the boundary conventions — booleans for the tri-state,
//arrays for digit streams, full keys on result objects, strings kept, engine errors passed through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ez, * as named from '../src/num-ez.js';
import { numim as N } from '@slnknrr/num-im';

//=== exports ===
test('default export: a frozen object holding every named export', () => {
	assert.ok(Object.isFrozen(ez));
	const names = Object.keys(named).filter((k) => k !== 'default');
	assert.equal(names.length, 123); //105 wrappers + 18 compositions
	for (const k of names) assert.equal(ez[k], named[k], `ez.${k} is the named export`);
	assert.equal(Object.keys(ez).length, names.length);
});
test('every export is a function', () => {
	for (const [k, v] of Object.entries(ez)) assert.equal(typeof v, 'function', k);
});
test('every engine method has a wrapper (nothing left behind)', () => {
	const engine = Object.getOwnPropertyNames(N).filter((k) => typeof N[k] === 'function' && !k.startsWith('_') && k !== 'prototype');
	assert.equal(engine.length, 105);
	//the wrapper map is the README's contract; a new engine method must land here or the test fails
	const covered = new Set([
		're', 'reint', 'refloat', 'eq', 'ne', 'cmp', 'ge', 'le', 'eqbw', 'nebw', 'gebw', 'lebw', 'cmpbw',
		'ladd', 'lsub', 'lmul', 'ldiv', 'add', 'sub', 'mul', 'div', 'neg', 'inc', 'dec', 'rem', 'divrem', 'mod',
		'pow', 'isqrt', 'root', 'gcd', 'lcm', 'mulmod', 'powmod', 'modinv', 'isprime', 'round', 'floor', 'ceil',
		'trunc', 'shl', 'shr', 'and', 'or', 'xor', 'not', 'bw', 'bc', 'fits', 'clz', 'clo', 'ctz', 'cto', 'popcnt',
		'rotdig', 'mirror', 'digits', 'digitat', 'setdigit', 'fmt', 'sci', 'trim', 'split', 'getnum', 'parsenum',
		'parsebig', 'stringify', 'rebase', 'isnum', 'isint', 'isfloat', 'ishex', 'isdec', 'isoct', 'isbin', 'iseven',
		'isodd', 'ispow', 'min', 'max', 'sum', 'prod', 'cumsum', 'avg', 'med', 'mode', 'range', 'variance', 'stdev',
		'quantile', 'clamp', 'abs', 'sign', 'infinity', 'step', 'diff', 'norm', 'scale', 'iota', 'fact', 'fib',
		'choose', 'random', 'digitsum', 'droot',
	]);
	for (const k of engine) assert.ok(covered.has(k), `engine method ${k} has no wrapper`);
});

//=== the tri-state eq becomes two booleans ===
test('equals: 1 (same value, same system) and -1 (same value only) are both true, 0 is false', () => {
	assert.equal(N.eq('0', '0.0'), -1); //what the engine says
	assert.equal(ez.equals('0', '0.0'), true);
	assert.equal(ez.equals('42', '42'), true);
	assert.equal(ez.equals('42', '43'), false);
	assert.equal(ez.identical('42', '42'), true);
	assert.equal(ez.identical('0', '0.0'), false); //the strict 1 only
	assert.equal(ez.equals('-5', '5'), false);
	assert.equal(ez.equals('-5', '5', { sign: false }), true); //the engine's sign policy passes through
	for (const v of [ez.notEquals('1', '2'), ez.greaterThan('1', '2'), ez.isZero('0'), ez.isPrime('7'), ez.isEven('4'), ez.isSafeInteger('1')]) {
		assert.equal(typeof v, 'boolean');
	}
});
test('compare keeps -1 / 0 / 1 — it is a comparator, and sort wants exactly that', () => {
	assert.equal(ez.compare('10', '9'), 1);
	assert.equal(ez.compare('9', '10'), -1);
	assert.equal(ez.compare('1', '1.0'), 0);
	assert.deepEqual(['10', '9', '100', '1.5'].sort(ez.comparator()), ['1.5', '9', '10', '100']);
	assert.deepEqual(['10', '9', '100'].sort(), ['10', '100', '9']); //what plain sort does to numeric strings
});

//=== digit generators become arrays ===
test('arrays, not iterators', () => {
	assert.ok(Array.isArray(ez.addDigits('99', '1')));
	assert.deepEqual(ez.addDigits('99', '1'), ['0', '0', '1']); //least-significant first, as the engine yields
	assert.deepEqual(ez.divideDigits('10', '4'), ['2', '5']); //most-significant first
	assert.ok(Array.isArray(ez.range('3')));
	assert.ok(Array.isArray(ez.cumulativeSum(['1', '2'])));
});

//=== result objects carry full keys ===
test('{ quotient, remainder } and { sign, integer, fraction }', () => {
	assert.deepEqual(ez.divideWithRemainder('17', '5'), { quotient: '3', remainder: '2' });
	assert.deepEqual(ez.parts('-12.50'), { sign: -1, integer: '12', fraction: '5' });
	assert.deepEqual(ez.parts('7'), { sign: 1, integer: '7', fraction: '' });
	assert.equal('q' in ez.divideWithRemainder('1', '2'), false);
});

//=== values stay strings ===
test('strings in, strings out — exactness is the point', () => {
	assert.equal(typeof ez.add('1', '2'), 'string');
	assert.equal(ez.add('9007199254740992', '1'), '9007199254740993'); //2^53 + 1
	assert.equal(9007199254740992 + 1, 9007199254740992); //what a Number does
	assert.equal(typeof ez.add(1, 2n), 'string'); //numbers and bigints are accepted, strings come back
	assert.equal(ez.add(1, 2n), '3');
});
test('toNumber is the one exit, and it refuses to lose digits', () => {
	assert.equal(ez.toNumber('42'), 42);
	assert.equal(ez.toNumber('-0.5'), -0.5);
	assert.equal(ez.toNumber('ff', { base: 16 }), 255);
	assert.equal(ez.toNumber('9007199254740991'), Number.MAX_SAFE_INTEGER);
	assert.throws(() => ez.toNumber('9007199254740992'), RangeError);
	assert.throws(() => ez.toNumber('-9007199254740992'), RangeError);
});

//=== undefined / null / NaN pass through; the boolean companions answer directly ===
test('empty aggregates are undefined, a missing inverse is null, a non-number has sign NaN', () => {
	assert.equal(ez.min([]), undefined);
	assert.equal(ez.mean([]), undefined);
	assert.equal(ez.modInverse('2', '4'), null);
	assert.ok(Number.isNaN(ez.sign('abc')));
	assert.equal(ez.isZero('abc'), false);
	assert.equal(ez.isPositive('abc'), false);
	assert.equal(ez.isNegative('abc'), false);
});

//=== the engine's validation reaches the caller synchronously ===
test('SyntaxError / RangeError / TypeError fly from the call, unchanged', () => {
	assert.throws(() => ez.add('abc', '1'), SyntaxError); //bad digit
	assert.throws(() => ez.divide('1', '0'), RangeError); //division by zero
	assert.throws(() => ez.integerSqrt('2.5'), RangeError); //not an integer
	assert.throws(() => ez.parse('42px'), SyntaxError); //trailing junk
	assert.throws(() => ez.add({}, '1'), TypeError); //unsupported value
	assert.throws(() => ez.numberPattern(37), RangeError); //base out of range
	assert.throws(() => ez.bitNot('5'), RangeError); //width is mandatory
	assert.throws(() => ez.isBetween('5', '10', '1'), RangeError); //min > max, checked here
});

//=== options are forwarded as-is: the engine's defaults apply ===
test('opts.base travels; a numeric argument is always decimal', () => {
	assert.equal(ez.add('ff', '1', { base: 16 }), '100');
	assert.equal(ez.add('ff', 1, { base: 16 }), '100'); //1 is the value one, not 0x1 — same thing here
	assert.equal(ez.add('10', 16, { base: 16 }), '20'); //16 is sixteen, rendered in hex
	assert.equal(ez.divide('1', '3'), '0.' + '3'.repeat(20)); //engine default precision
	assert.equal(ez.divide('1', '3', { precision: 3 }), '0.333');
});
