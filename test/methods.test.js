//Behavioral tests of the public API, §1-15: every wrapper against the engine's documented
//behavior, every composition against its definition. node --test, no external dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ez from '../src/num-ez.js';

//=== §1 validators ===
test('numberPattern / integerPattern / floatPattern', () => {
	assert.ok(ez.numberPattern().test('-1.5'));
	assert.ok(!ez.numberPattern().test('007')); //a leading zero is a costume
	assert.ok(ez.numberPattern(16).test('FF')); //case-sets: a..f == A..F
	assert.ok(!ez.numberPattern(2, { sign: false }).test('-1'));
	assert.ok(ez.integerPattern().test('42') && !ez.integerPattern().test('4.2'));
	assert.ok(ez.floatPattern().test('4.2') && !ez.floatPattern().test('42'));
	assert.ok(ez.numberPattern(['0', '1', ['a', 'A']]).test('1A0')); //a glyph-set digit
	assert.equal(ez.numberPattern(16), ez.numberPattern(16)); //the engine's cache: one RegExp
});

//=== §2 equality and order ===
test('equals / identical / notEquals / compare / greaterOrEqual / lessOrEqual / greaterThan / lessThan', () => {
	assert.equal(ez.equals('1', '1.0'), true);
	assert.equal(ez.equals('ff', '255', { base: 16 }), false); //0xff = 255, 0x255 = 597
	assert.equal(ez.equals('ff', 255, { base: 16 }), true); //a numeric operand is the value 255
	assert.equal(ez.identical('1', '1.0'), false);
	assert.equal(ez.notEquals('1', '2'), true);
	assert.equal(ez.notEquals('1', '1.0'), false);
	assert.equal(ez.compare('a', 'b', { base: 16 }), -1);
	assert.equal(ez.greaterOrEqual('10', '10'), true);
	assert.equal(ez.lessOrEqual('9', '10'), true);
	assert.equal(ez.greaterThan('10', '10'), false);
	assert.equal(ez.greaterThan('10.1', '10'), true);
	assert.equal(ez.lessThan('-1', '0'), true);
	assert.equal(ez.lessThan(1n, '1'), false);
});
test('comparator / sortAscending / sortDescending', () => {
	assert.deepEqual(['ff', 'a', '10'].sort(ez.comparator({ base: 16 })), ['a', '10', 'ff']);
	assert.deepEqual(ez.sortAscending(['10', '9', '100']), ['9', '10', '100']);
	assert.deepEqual(ez.sortDescending(['10', '9', '100']), ['100', '10', '9']);
	assert.deepEqual(ez.sortAscending([3, '2', 1n]), [1n, '2', 3]); //items come back as given
	assert.deepEqual(ez.sortAscending(new Set(['2', '1'])), ['1', '2']);
	assert.deepEqual(ez.sortAscending(new Map([['a', '2'], ['b', '1']])), ['1', '2']); //a Map contributes its values
	const src = ['2', '1'];
	ez.sortAscending(src);
	assert.deepEqual(src, ['2', '1']); //a copy is sorted, not the input
});
test('isZero / isPositive / isNegative / isBetween', () => {
	assert.equal(ez.isZero('0.0'), true);
	assert.equal(ez.isZero('-0'), true);
	assert.equal(ez.isPositive('0.001'), true);
	assert.equal(ez.isNegative('-0.001'), true);
	assert.equal(ez.isNegative('0'), false);
	assert.equal(ez.isBetween('5', '1', '10'), true);
	assert.equal(ez.isBetween('10', '1', '10'), true); //inclusive
	assert.equal(ez.isBetween('10.1', '1', '10'), false);
	assert.equal(ez.isBetween('f', '0', 'ff', { base: 16 }), true);
});

//=== §3 bit-weight order ===
test('compareBitWeight and its opinions', () => {
	//bw(255) = 8 (a power of two -> +8), bw(7) = 3 (not -> -3)
	assert.equal(ez.compareBitWeight('7', '255'), -1);
	assert.equal(ez.compareBitWeight('255', '255'), 0);
	assert.equal(ez.equalsBitWeight('255', '200'), true); //both 8 bits
	assert.equal(ez.notEqualsBitWeight('7', '255'), true);
	assert.equal(ez.greaterOrEqualBitWeight('255', '7'), true);
	assert.equal(ez.lessOrEqualBitWeight('7', '255'), true);
});

//=== §4 digit streams ===
test('addDigits / subtractDigits / multiplyDigits / divideDigits', () => {
	assert.deepEqual(ez.addDigits('99', '1'), ['0', '0', '1']);
	assert.deepEqual(ez.subtractDigits('100', '1'), ['9', '9']);
	assert.deepEqual(ez.multiplyDigits('12', '12'), ['4', '4', '1']);
	assert.deepEqual(ez.divideDigits('1', '4'), ['0', '2', '5']); //every digit of the result, fraction included
	assert.deepEqual(ez.addDigits('f', '1', { base: 16 }), ['0', '1']);
});

//=== §5 arithmetic ===
test('add / subtract / multiply / divide across bases', () => {
	const A = '123456789012345678901234567890', B = '98765432109876543210';
	assert.equal(ez.add(A, B), (BigInt(A) + BigInt(B)).toString());
	assert.equal(ez.subtract(A, B), (BigInt(A) - BigInt(B)).toString());
	assert.equal(ez.multiply(A, B), (BigInt(A) * BigInt(B)).toString());
	assert.equal(ez.divide('10', '4'), '2.5');
	assert.equal(ez.multiply('ff', 'ff', { base: 16 }), 'fe01');
	assert.equal(ez.add('1', '1', { base: 2 }), '10');
	assert.equal(ez.add('0.1', '0.2'), '0.3'); //not 0.30000000000000004
});
test('negate / increment / decrement / remainder / modulo / divideWithRemainder', () => {
	assert.equal(ez.negate('5'), '-5');
	assert.equal(ez.negate('0'), '0'); //never -0
	assert.equal(ez.increment('9'), '10');
	assert.equal(ez.decrement('10'), '9');
	assert.equal(ez.remainder('-7', '3'), '-1'); //sign of the dividend
	assert.equal(ez.modulo('-7', '3'), '2'); //Euclidean
	assert.deepEqual(ez.divideWithRemainder('-7', '3'), { quotient: '-2', remainder: '-1' });
});
test('power / integerSqrt / integerRoot / gcd / lcm', () => {
	assert.equal(ez.power('2', '64'), '18446744073709551616');
	assert.equal(ez.power('-2', '3'), '-8');
	assert.equal(ez.integerSqrt('145'), '12');
	assert.equal(ez.integerRoot('27', '3'), '3');
	assert.equal(ez.gcd('12', '18'), '6');
	assert.equal(ez.lcm('4', '6'), '12');
	assert.throws(() => ez.power('2', '-1'), RangeError);
});

//=== §6 modular arithmetic ===
test('multiplyMod / powerMod / modInverse / isPrime', () => {
	assert.equal(ez.multiplyMod('7', '8', '5'), '1');
	assert.equal(ez.powerMod('2', '100', '1000000007'), '976371285');
	assert.equal(ez.modInverse('3', '7'), '5'); //3 * 5 = 15 = 1 mod 7
	assert.equal(ez.modInverse('2', '4'), null);
	assert.equal(ez.isPrime('97'), true);
	assert.equal(ez.isPrime('91'), false); //7 * 13
	assert.equal(ez.isPrime('170141183460469231731687303715884105727'), true); //2^127 - 1
});

//=== §7 rounding ===
test('round / floor / ceil / truncate', () => {
	assert.equal(ez.round('2.5'), '3'); //half-up (away from zero)
	assert.equal(ez.round('-2.5'), '-3');
	assert.equal(ez.round('2.5', { mode: 'half-even' }), '2');
	assert.equal(ez.round('3.14159', { precision: 2 }), '3.14');
	assert.equal(ez.floor('-2.5'), '-3');
	assert.equal(ez.ceil('-2.5'), '-2');
	assert.equal(ez.truncate('-2.7'), '-2');
	assert.equal(ez.truncate('2.789', { precision: 1 }), '2.7');
});

//=== §8 shifts and bitwise ===
test('shiftLeft / shiftRight / bitAnd / bitOr / bitXor / bitNot', () => {
	assert.equal(ez.shiftLeft('12', '2'), '1200'); //base 10: times 10^2
	assert.equal(ez.shiftLeft('1', '11', { base: 2 }), '1000'); //the count is read in-base: '11' is three
	assert.equal(ez.shiftRight('1234', '2'), '12');
	assert.equal(ez.bitAnd('12', '10'), '8');
	assert.equal(ez.bitOr('12', '10'), '14');
	assert.equal(ez.bitXor('12', '10'), '6');
	assert.equal(ez.bitNot('0101', '100', { base: 2 }), '1010'); //width '100' = four bits
	assert.throws(() => ez.bitNot('256', '2'), RangeError); //overflows a 2-digit field
});

//=== §9 bit metrics ===
test('bitWidth / bitCeil / fitsBits / leadingZeros / leadingOnes / trailingZeros / trailingTopDigits / popCount', () => {
	assert.equal(ez.bitWidth('255'), 8);
	assert.equal(ez.bitWidth('0'), 0);
	assert.equal(ez.bitCeil('255'), 8);
	assert.equal(ez.bitCeil('256'), 16); //9 bits -> next power of two
	assert.equal(ez.fitsBits('255', '8'), true);
	assert.equal(ez.fitsBits('256', '8'), false);
	assert.equal(ez.leadingZeros('1', '8'), 7);
	assert.equal(ez.leadingOnes('240', '8'), 4); //0b11110000
	assert.equal(ez.trailingZeros('1000'), 3); //base 10: three zero digits
	assert.equal(ez.trailingZeros('1000', { base: 2 }), 3);
	assert.equal(ez.trailingTopDigits('1999'), 3); //nines in decimal
	assert.equal(ez.trailingTopDigits('0111', { base: 2 }), 3); //ones in binary
	assert.equal(ez.popCount('255', { base: 10, digit: '5' }), 2);
	assert.equal(ez.popCount('1011', { base: 2 }), 3);
});

//=== §10 digit surgery ===
test('rotateDigits / reverseDigits / digitCount / digitAt / setDigit', () => {
	assert.equal(ez.rotateDigits('1234', '1'), '2341');
	assert.equal(ez.rotateDigits('1234', '-1'), '4123');
	assert.equal(ez.reverseDigits('1200'), '21');
	assert.equal(ez.reverseDigits('1200', { keepLeadingZeros: true }), '0021');
	assert.equal(ez.digitCount('1234'), 4);
	assert.equal(ez.digitCount('ff', 16), 2); //positional base
	assert.equal(ez.digitAt('1234', '0'), 4); //least-significant first by default
	assert.equal(ez.digitAt('1234', '0', { from: 'msd' }), 1);
	assert.equal(ez.setDigit('1234', '0', '9'), '1239');
});

//=== §11 format and parse ===
test('format / scientific / canonical / parts', () => {
	assert.equal(ez.format('1234567.891', { group: true, fracDigits: 2 }), '1,234,567.89');
	assert.equal(ez.format('-5', { signStyle: 'paren' }), '(5)');
	assert.equal(ez.format('1234567', { group: ' ', groupSize: 3 }), '1 234 567');
	assert.equal(ez.scientific('123456', { sigdigits: 3 }), '1.234e+5'); //the engine's sigdigits counts the mantissa's fraction digits
	assert.equal(ez.scientific('123456', { sigdigits: 3, eng: true }), '123.456e+3');
	assert.equal(ez.canonical('007.50'), '7.5');
	assert.equal(ez.canonical('+42'), '42');
	assert.deepEqual(ez.parts('3.25'), { sign: 1, integer: '3', fraction: '25' });
});
test('parseLeading / parse / toBigInt / stringify / convertBase', () => {
	assert.deepEqual(ez.parseLeading('42px'), { value: '42', end: 2 });
	assert.equal(ez.parseLeading('px'), null);
	assert.equal(ez.parse('42'), '42');
	assert.equal(ez.toBigInt('9007199254740993'), 9007199254740993n);
	assert.equal(ez.stringify('255', { base: 16 }), 'ff');
	assert.equal(ez.convertBase('255', { from: 10, to: 2 }), '11111111');
	assert.equal(ez.convertBase('ff', { from: 16, to: 10 }), '255');
	assert.equal(ez.convertBase('0.5', { from: 10, to: 2 }), '0.1');
});
test('toBinary / toOctal / toHex / fromBinary / fromOctal / fromHex', () => {
	assert.equal(ez.toBinary('10'), '1010');
	assert.equal(ez.toOctal('64'), '100');
	assert.equal(ez.toHex('255'), 'ff');
	assert.equal(ez.toHex('-255'), '-ff');
	assert.equal(ez.fromBinary('1010'), '10');
	assert.equal(ez.fromOctal('100'), '64');
	assert.equal(ez.fromHex('FF'), '255');
	assert.equal(ez.toHex('377', { base: 8 }), 'ff'); //read in octal, rendered in hex
	assert.equal(ez.fromHex('ff', { base: 2 }), '11111111'); //read in hex, rendered in binary
	assert.equal(ez.toBinary('0.1', { precision: 8 }), '0.00011001'); //a non-terminating fraction stops at precision
	assert.equal(ez.toHex('18446744073709551616'), '10000000000000000'); //2^64, exact
});

//=== §12 predicates ===
test('isNumber / isInteger / isFloat / isHex / isDecimal / isOctal / isBinary', () => {
	assert.equal(ez.isNumber('-1.5'), true);
	assert.equal(ez.isNumber('1.'), false);
	assert.equal(ez.isNumber('ff', { base: 16 }), true);
	assert.equal(ez.isInteger('42'), true);
	assert.equal(ez.isInteger('007'), false); //canonical form only
	assert.equal(ez.isFloat('4.2'), true);
	assert.equal(ez.isFloat('42'), false);
	assert.equal(ez.isHex('dead.beef'), true);
	assert.equal(ez.isDecimal('12a'), false);
	assert.equal(ez.isOctal('777'), true);
	assert.equal(ez.isOctal('8'), false);
	assert.equal(ez.isBinary('101'), true);
	assert.equal(ez.isBinary('-101', { sign: false }), false);
});
test('isEven / isOdd / isPower / isSafeInteger', () => {
	assert.equal(ez.isEven('10'), true);
	assert.equal(ez.isOdd('10'), false);
	assert.equal(ez.isEven('2.5'), false); //a fraction has no parity
	assert.equal(ez.isOdd('abc'), false); //a non-number has none either
	assert.equal(ez.isPower('16'), true); //square by default
	assert.equal(ez.isPower('8', '3'), true);
	assert.equal(ez.isPower('12'), false);
	assert.equal(ez.isSafeInteger('9007199254740991'), true);
	assert.equal(ez.isSafeInteger('-9007199254740991'), true);
	assert.equal(ez.isSafeInteger('9007199254740992'), false);
	assert.equal(ez.isSafeInteger('1.5'), false);
	assert.equal(ez.isSafeInteger('007'), false); //not canonical
	assert.equal(ez.isSafeInteger('1fffffffffffff', { base: 16 }), true); //2^53 - 1 in hex
	assert.equal(ez.isSafeInteger('20000000000000', { base: 16 }), false); //2^53
});

//=== §13 aggregates ===
test('min / max / sum / product / cumulativeSum / mean / median / mode / spread', () => {
	const xs = ['3', '1', '2', '2'];
	assert.equal(ez.min(xs), '1');
	assert.equal(ez.max(xs), '3');
	assert.equal(ez.sum(xs), '8');
	assert.equal(ez.product(xs), '12');
	assert.deepEqual(ez.cumulativeSum(xs), ['3', '4', '6', '8']);
	assert.equal(ez.mean(xs), '2');
	assert.equal(ez.mean(xs, { unique: true }), '2'); //(3 + 1 + 2) / 3
	assert.equal(ez.median(xs), '2');
	assert.equal(ez.median(['1', '2', '3', '4']), '2.5');
	assert.equal(ez.mode(xs), '2');
	assert.deepEqual(ez.mode(['1', '1', '2', '2'], { all: true }), ['1', '2']);
	assert.equal(ez.spread(xs), '2');
	assert.equal(ez.sum(['0.1', '0.2', '0.3']), '0.6'); //exact
	assert.equal(ez.sum(['1', '2', '3'], { offset: 1 }), '5'); //offset trims from the front
	assert.equal(ez.sum(new Map([['a', 'ff'], ['b', '1']]), { base: 16 }), '100');
});
test('variance / standardDeviation / quantile', () => {
	assert.equal(ez.variance(['2', '4', '4', '4', '5', '5', '7', '9']), '4');
	assert.equal(ez.variance(['1', '2', '3', '4'], { sample: true }), '1.66666666666666666666');
	assert.equal(ez.standardDeviation(['2', '4', '4', '4', '5', '5', '7', '9']), '2');
	assert.equal(ez.quantile(['1', '2', '3', '4'], '0.5'), '2.5');
	assert.equal(ez.quantile(['1', '2', '3', '4'], '0'), '1');
	assert.throws(() => ez.quantile(['1'], '2'), RangeError);
});
test('clamp / abs / sign / signedInfinity / quantize / differences / normalize / rescale', () => {
	assert.equal(ez.clamp('15', '10'), '10');
	assert.equal(ez.clamp('-5', '10', { min: '0' }), '0');
	assert.equal(ez.abs('-1.5'), '1.5');
	assert.equal(ez.sign('-3'), -1);
	assert.equal(ez.sign('0'), 0);
	assert.equal(ez.signedInfinity('-3'), -Infinity);
	assert.equal(ez.quantize('17', '5'), '15');
	assert.equal(ez.quantize('17', '5', { rounding: 'ceil' }), '20');
	assert.equal(ez.quantize('17', '5', { origin: '1' }), '16');
	assert.deepEqual(ez.differences(['1', '4', '9', '16']), ['3', '5', '7']);
	assert.deepEqual(ez.differences(['1', '4', '9', '16'], { order: 2 }), ['2', '2']);
	assert.deepEqual(ez.normalize(['0', '5', '10']), ['0', '0.5', '1']);
	assert.equal(ez.rescale('5', { inLo: 0, inHi: 10, outLo: 0, outHi: 100 }), '50');
});

//=== §14 sequences and combinatorics ===
test('range / factorial / fibonacci / binomial / random', () => {
	assert.deepEqual(ez.range('3'), ['0', '1', '2']);
	assert.deepEqual(ez.range('3', { start: '5', step: '2' }), ['5', '7', '9']);
	assert.deepEqual(ez.range('3', { start: 'a', base: 16 }), ['a', 'b', 'c']);
	assert.equal(ez.factorial('25'), '15511210043330985984000000'); //overflows a double
	assert.equal(ez.fibonacci('100'), '354224848179261915075');
	assert.equal(ez.binomial('50', '25'), '126410606437752');
	assert.equal(ez.binomial('5', '7'), '0');
	assert.ok(ez.isNumber(ez.random()));
	assert.equal(ez.random({ digits: 4 }).length, 4);
	assert.ok(ez.isBinary(ez.random({ base: 2, digits: 8 })));
	assert.ok(ez.lessThan(ez.random({ max: '10', secure: true }), '10'));
});

//=== §15 checksums ===
test('digitSum / digitalRoot', () => {
	assert.equal(ez.digitSum('1234'), 10);
	assert.equal(ez.digitSum('ff', { base: 16 }), 30);
	assert.equal(ez.digitalRoot('1234'), 1);
	assert.equal(ez.digitalRoot('0'), 0);
	assert.equal(ez.digitalRoot('ff', { base: 16 }), 15);
});
