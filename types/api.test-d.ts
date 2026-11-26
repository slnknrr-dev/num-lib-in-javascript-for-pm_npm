// Type-level test: exercises the public surface so `tsc --noEmit` fails if the declarations
// drift. Not executed at runtime; imports resolve ./num-ez.js -> ./num-ez.d.ts.
import ez, {
	numberPattern, integerPattern, equals, identical, compare, comparator, sortAscending, sortDescending,
	greaterThan, isZero, isBetween, compareBitWeight, equalsBitWeight, addDigits, divideDigits,
	add, divide, divideWithRemainder, power, integerSqrt, gcd, powerMod, modInverse, isPrime,
	round, truncate, shiftLeft, bitNot, bitWidth, leadingZeros, popCount,
	rotateDigits, reverseDigits, digitCount, digitAt, format, scientific, canonical, parts,
	parseLeading, parse, toBigInt, convertBase, toHex, fromBinary, toNumber,
	isNumber, isInteger, isSafeInteger, min, sum, mean, mode, spread, quantile, clamp, sign, quantize,
	differences, normalize, rescale, range, factorial, binomial, random, digitSum, digitalRoot,
} from './num-ez.js';
import type {
	Numeric, BaseSpec, Trit, Enumerable, Parts, QuotientRemainder, LeadingNumber, NumEz, ConvertOptions,
} from './num-ez.js';

// helper to assert a static type without runtime effect
declare function expect<T>(value: T): void;

// validators are RegExp
expect<RegExp>(numberPattern());
expect<RegExp>(numberPattern(16, { sign: false, float: false }));
expect<RegExp>(integerPattern(['0', '1', ['a', 'A']]));

// equality: booleans; compare keeps the comparator shape
expect<boolean>(equals('0', '0.0'));
expect<boolean>(equals('-5', '5', { sign: false }));
expect<boolean>(identical('5', 5n));
expect<Trit>(compare('10', '9'));
expect<Trit>(compare('ff', 'a', { base: 16 }));
expect<boolean>(greaterThan('2', 1));
expect<boolean>(isZero('0'));
expect<boolean>(isBetween('5', '1', '10'));
expect<(a: Numeric, b: Numeric) => Trit>(comparator({ base: 16 }));
expect<string[]>(sortAscending(['10', '9']));
expect<number[]>(sortDescending([10, 9]));
expect<Array<string | number>>(sortAscending(new Set<string | number>(['1', 2])));
expect<string[]>(sortAscending(new Map([['a', '1']])));

// bit-weight
expect<Trit>(compareBitWeight('7', '255'));
expect<boolean>(equalsBitWeight('255', '200'));

// digit streams are arrays of strings
expect<string[]>(addDigits('99', '1'));
expect<string[]>(divideDigits('10', '4', { base: 10, precision: 3 }));

// arithmetic: strings in, strings out; numbers and bigints accepted
expect<string>(add('9007199254740992', 1));
expect<string>(divide(1n, 3, { precision: 5 }));
expect<QuotientRemainder>(divideWithRemainder('17', '5'));
expect<string>(divideWithRemainder('17', '5').quotient);
expect<string>(power('2', '64'));
expect<string>(integerSqrt('144'));
expect<string>(gcd('12', '18', { base: 10 }));
expect<string>(powerMod('2', '100', '1000000007'));
expect<string | null>(modInverse('3', '7'));
expect<boolean>(isPrime('97'));

// rounding, shifts, bits
expect<string>(round('2.5', { mode: 'half-even' }));
expect<string>(truncate('-2.7', { precision: 0 }));
expect<string>(shiftLeft('1', '3', { base: 2 }));
expect<string>(bitNot('5', '8', { base: 2 }));
expect<number>(bitWidth('255'));
expect<number>(leadingZeros('1', '8'));
expect<number>(popCount('ff', { base: 16, digit: 'f' }));

// digit surgery
expect<string>(rotateDigits('1234', '1'));
expect<string>(reverseDigits('1200', { keepLeadingZeros: true }));
expect<number>(digitCount('ff', 16)); // positional base, as in the engine
expect<number>(digitAt('1234', '0', { from: 'msd' }));

// format and parse
expect<string>(format('1234567.5', { group: true, fracDigits: 2, signStyle: 'paren' }));
expect<string>(scientific('123456', { sigdigits: 3, eng: true }));
expect<string>(canonical('007.50'));
expect<Parts>(parts('-12.5'));
expect<string>(parts('-12.5').integer);
expect<LeadingNumber | null>(parseLeading('42px', { max: '100' }));
expect<string>(parse('42'));
expect<bigint>(toBigInt('42'));
expect<string>(convertBase('ff', { from: 16, to: 2 }));
expect<string>(toHex('255'));
expect<string>(fromBinary('1111', { base: 16 }));
expect<number>(toNumber('42'));
const co: ConvertOptions = { base: 16, precision: 4 };
expect<string>(toHex('0.5', co));

// predicates
expect<boolean>(isNumber('1.5', { base: 10, float: true }));
expect<boolean>(isInteger(42));
expect<boolean>(isSafeInteger('9007199254740991'));

// aggregates
const xs: Enumerable = new Set(['1', '2']);
expect<string | undefined>(min(xs));
expect<string>(sum([1, 2n, '3'], { offset: 1 }));
expect<string | undefined>(mean(xs, { unique: true }));
expect<string[]>(mode(['1', '1', '2', '2'], { all: true }));
expect<string | undefined>(mode(['1', '1', '2']));
expect<string | undefined>(spread(xs));
expect<string | undefined>(quantile(xs, '0.5'));
expect<string>(clamp('15', '10', { min: '0' }));
expect<number>(sign('abc'));
expect<string>(quantize('17', '5', { origin: '1', rounding: 'floor' }));
expect<string[]>(differences(['1', '4', '9'], { order: 2 }));
expect<string[]>(normalize(xs));
expect<string>(rescale('5', { inLo: 0, inHi: 10, outLo: 0, outHi: 1 }));

// sequences
expect<string[]>(range('3', { start: '5', step: '2' }));
expect<string>(factorial('25'));
expect<string>(binomial('10', '3'));
expect<string>(random({ digits: 4, secure: true }));
expect<number>(digitSum('1234'));
expect<number>(digitalRoot('1234'));

// the default object is the same surface
expect<NumEz>(ez);
expect<typeof add>(ez.add);
expect<boolean>(ez.isPrime('7'));

// aliases are usable
const b: BaseSpec = 'αβγ';
expect<string>(add('α', 'β', { base: b }));

// -- negative cases: these MUST error --
// @ts-expect-error a boolean is not a Numeric
add(true, '1');
// @ts-expect-error `to` is a RebaseOptions key, not a ConvertOptions key
toHex('255', { to: 2 });
// @ts-expect-error equals is a boolean, not the engine's tri-state
expect<Trit>(equals('1', '1'));
// @ts-expect-error the default object is frozen
ez.add = add;
// @ts-expect-error an unknown round mode
round('2.5', { mode: 'banker' });
// @ts-expect-error the engine's name does not exist here
ez.isnum('1');
// @ts-expect-error the engine's { q, r } keys were renamed
divideWithRemainder('1', '2').q;
// @ts-expect-error a bit-weight comparison is not a boolean
expect<boolean>(compareBitWeight('1', '2'));
