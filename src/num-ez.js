//=== CONVENTIONS ===
//
//1. WHAT THIS IS. num-ez is the friendly face of num-im: the same engine, no arithmetic of
//   its own. Every function here is one call into the num-im class plus a translation of the
//   result into what a JavaScript programmer expects from a number utility library. The
//   engine keeps its contract — exact rationals in the core, digit-strings at the boundary.
//   This file IS the boundary.
//
//2. WHAT CHANGES AT THE BOUNDARY.
//   - the tri-state `eq` becomes two booleans. `equals` answers the value question: num-im's
//     1 ("equal value, same written system") and -1 ("equal value only") are both a yes.
//     `identical` keeps the strict 1. Anything else would make the "ez" in the name a lie.
//   - `cmp` stays -1 / 0 / 1. That IS the familiar shape — it is what Array.prototype.sort
//     expects — so `compare` keeps it and `comparator()` packs it for `sort`. The boolean
//     opinions (`greaterThan`, `lessThan`, `greaterOrEqual`, `lessOrEqual`) sit next to it.
//   - lazy digit generators become arrays: `addDigits(a, b)` is the digits of the sum, least
//     significant first, ready to index.
//   - result objects get full keys: { quotient, remainder } instead of { q, r },
//     { sign, integer, fraction } instead of { sign, int, frac }.
//   - values stay STRINGS. A `Number` would round past 2^53 and knows only base 10, which is
//     exactly what the engine exists to avoid. `toNumber` is the one deliberate exit, and it
//     refuses to lose digits.
//   - `undefined` for an empty aggregate, `null` for a missing modular inverse and `NaN` for
//     the sign of a non-number pass through unchanged; the boolean companions (`isZero`,
//     `isPositive`, `isNegative`, `isSafeInteger`) answer the yes/no form directly.
//   - SyntaxError / RangeError / TypeError pass through untouched. They mean the CALLER is
//     wrong — a bad digit, a division by zero, a non-integer where an integer is required —
//     and hiding that is the opposite of easy. Validate input with `isNumber` first.
//
//3. NO STATE, NO CONFIGURATION. Everything goes through the num-im class as it ships. Bases
//   are per call, in the same trailing `options` object the engine takes; `options.base`
//   defaults to 10 in exactly one place — the engine.
//
//4. COMPOSITIONS. Functions marked "composition" are built from num-im methods only and
//   contain no arithmetic of their own. Argument validation stays in the engine wherever the
//   engine already does it; the few checks here guard arguments the engine never sees.
//
//5. ONE ARGUMENT SHAPE. Optional arguments are forwarded as-is (undefined included), so the
//   engine's own defaults apply and there is exactly one place where a default is defined.
//   Where the engine takes a positional base (`digits(n, base)`), so does the wrapper.

import { numim as N } from '@slnknrr/num-im';

//2^53 - 1, as a decimal VALUE: a numeric argument is always read as base-10 by the engine,
//whatever `options.base` says, so it is safe to hand to `compare` in any base.
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

//the engine's Enumerable, materialized the way the engine does it: a Map contributes its
//values, everything else is spread. Used by the sorting compositions only.
const items = (xs) => xs instanceof Map ? [...xs.values()] : Array.from(xs);


//=========================================================================
//=== 1. VALIDATORS. The regex IS the grammar of a canonical number in a base.
//=========================================================================

//anchored regex for a canonical number in `base`; opts.sign / opts.float: true require,
//false forbid, absent optional
export function numberPattern(base, opts) { return N.re(base, opts); }
//integers only
export function integerPattern(base) { return N.reint(base); }
//a fractional part is required
export function floatPattern(base) { return N.refloat(base); }


//=========================================================================
//=== 2. EQUALITY AND ORDER. Cross-base, no float math.
//=== The engine's eq is 1 / -1 / 0; here 1 and -1 are both "equal in value".
//=========================================================================

//equal in value: '0' and '0.0' are equal, '42' and '43' are not. opts.sign: false ignores the sign
export function equals(a, b, opts) { return N.eq(a, b, opts) !== 0; }
//composition: equal in value AND written the same way — the engine's strict 1.
//'0' and '0.0' are equal but not identical
export function identical(a, b, opts) { return N.eq(a, b, opts) === 1; }
//provably different in value
export function notEquals(a, b, opts) { return N.ne(a, b, opts); }
//-1 / 0 / 1 — the shape Array.prototype.sort expects
export function compare(a, b, opts) { return N.cmp(a, b, opts); }
export function greaterOrEqual(a, b, opts) { return N.ge(a, b, opts); }
export function lessOrEqual(a, b, opts) { return N.le(a, b, opts); }
//compositions: the strict opinions on compare
export function greaterThan(a, b, opts) { return N.cmp(a, b, opts) > 0; }
export function lessThan(a, b, opts) { return N.cmp(a, b, opts) < 0; }
//composition: a comparator for sort: ['10', '9', '100'].sort(comparator()) -> ['9', '10', '100'].
//`opts` is fixed once, so the base does not have to travel with every comparison.
export function comparator(opts) { return (a, b) => N.cmp(a, b, opts); }
//compositions: sorted copies by numeric value. The items come back as they were given (strings,
//numbers, bigints); only the order changes. A Map contributes its values, as in the engine.
export function sortAscending(xs, opts) { return items(xs).sort(comparator(opts)); }
export function sortDescending(xs, opts) { return items(xs).sort((a, b) => N.cmp(b, a, opts)); }
//compositions: sign questions. The engine's sign is -1 / 0 / 1, or NaN for a non-number,
//so all three are false for something that is not a number.
export function isZero(n, opts) { return N.sign(n, opts) === 0; }
export function isPositive(n, opts) { return N.sign(n, opts) === 1; }
export function isNegative(n, opts) { return N.sign(n, opts) === -1; }
//composition: min <= n <= max, inclusive at both ends (a range of exact values has no reason
//to be half-open). min > max is the caller's mistake, as in the engine's clamp.
export function isBetween(n, min, max, opts) {
	if (N.cmp(min, max, opts) > 0) throw new RangeError('num-ez: isBetween(n, min, max) — min > max');
	return N.cmp(n, min, opts) >= 0 && N.cmp(n, max, opts) <= 0;
}


//=========================================================================
//=== 3. BIT-WEIGHT ORDER. Compare by how a value packs, not by how big it is.
//=========================================================================

//-1 / 0 / 1 by a signed bit-count of the integer part
export function compareBitWeight(a, b, opts) { return N.cmpbw(a, b, opts); }
export function equalsBitWeight(a, b, opts) { return N.eqbw(a, b, opts); }
export function notEqualsBitWeight(a, b, opts) { return N.nebw(a, b, opts); }
export function greaterOrEqualBitWeight(a, b, opts) { return N.gebw(a, b, opts); }
export function lessOrEqualBitWeight(a, b, opts) { return N.lebw(a, b, opts); }


//=========================================================================
//=== 4. DIGIT STREAMS. The engine's lazy arithmetic, materialized: the digits of the result
//=== as an array of one-glyph strings. Sum, difference and product come least-significant
//=== first; the quotient comes most-significant first, as the engine yields them.
//=========================================================================

export function addDigits(a, b, opts) { return Array.from(N.ladd(a, b, opts)); }
export function subtractDigits(a, b, opts) { return Array.from(N.lsub(a, b, opts)); }
export function multiplyDigits(a, b, opts) { return Array.from(N.lmul(a, b, opts)); }
export function divideDigits(a, b, opts) { return Array.from(N.ldiv(a, b, opts)); }


//=========================================================================
//=== 5. ARITHMETIC. Exact past 2^53 and across bases; the result is a canonical string
//=== rendered in opts.base. A non-terminating division stops at opts.precision (default 20).
//=========================================================================

export function add(a, b, opts) { return N.add(a, b, opts); }
export function subtract(a, b, opts) { return N.sub(a, b, opts); }
export function multiply(a, b, opts) { return N.mul(a, b, opts); }
export function divide(a, b, opts) { return N.div(a, b, opts); }
//sign flip; never '-0'
export function negate(n, opts) { return N.neg(n, opts); }
export function increment(n, opts) { return N.inc(n, opts); }
export function decrement(n, opts) { return N.dec(n, opts); }
//truncated remainder — the sign of the dividend, like the % operator
export function remainder(a, b, opts) { return N.rem(a, b, opts); }
//Euclidean modulo — the result is always in [0, |b|)
export function modulo(a, b, opts) { return N.mod(a, b, opts); }
//quotient and remainder in one pass, under full names
export function divideWithRemainder(a, b, opts) {
	const { q, r } = N.divrem(a, b, opts);
	return { quotient: q, remainder: r };
}
//non-negative integer exponent, exact
export function power(a, k, opts) { return N.pow(a, k, opts); }
//floor(sqrt(n)) and floor(n^(1/k)), exact on integers
export function integerSqrt(n, opts) { return N.isqrt(n, opts); }
export function integerRoot(n, k, opts) { return N.root(n, k, opts); }
export function gcd(a, b, opts) { return N.gcd(a, b, opts); }
export function lcm(a, b, opts) { return N.lcm(a, b, opts); }


//=========================================================================
//=== 6. MODULAR ARITHMETIC. Correct, not hardened: powerMod is not constant-time.
//=========================================================================

//(a * b) mod m, non-negative
export function multiplyMod(a, b, m, opts) { return N.mulmod(a, b, m, opts); }
//a^k mod m — the RSA / DH primitive. Leaks timing on the exponent; do not use on secrets
export function powerMod(a, k, m, opts) { return N.powmod(a, k, m, opts); }
//modular inverse, or null when gcd(a, m) != 1
export function modInverse(a, m, opts) { return N.modinv(a, m, opts); }
//deterministic Miller-Rabin
export function isPrime(n, opts) { return N.isprime(n, opts); }


//=========================================================================
//=== 7. ROUNDING. To opts.precision fractional digits (default 0). "Half" means base/2.
//=========================================================================

//opts.mode: 'half-up' (default) | 'half-even' | 'half-odd' | 'floor' | 'ceil' | 'trunc'
export function round(n, opts) { return N.round(n, opts); }
export function floor(n, opts) { return N.floor(n, opts); }
export function ceil(n, opts) { return N.ceil(n, opts); }
//toward zero
export function truncate(n, opts) { return N.trunc(n, opts); }


//=========================================================================
//=== 8. SHIFTS AND BITWISE. Shifts are base-generic (multiply / divide by base^k, with the
//=== count k read in-base); the bitwise trio works on the magnitudes in base-2 terms.
//=========================================================================

export function shiftLeft(n, k, opts) { return N.shl(n, k, opts); }
//drops the k least-significant digits, toward zero; integers only
export function shiftRight(n, k, opts) { return N.shr(n, k, opts); }
export function bitAnd(a, b, opts) { return N.and(a, b, opts); }
export function bitOr(a, b, opts) { return N.or(a, b, opts); }
export function bitXor(a, b, opts) { return N.xor(a, b, opts); }
//ones-complement inside a `width`-digit field; width is mandatory, overflow throws
export function bitNot(n, width, opts) { return N.not(n, width, opts); }


//=========================================================================
//=== 9. BIT METRICS. Integers only, computed from the magnitude, never via Number.
//=========================================================================

//bits needed to encode |n|; 0 for 0
export function bitWidth(n, opts) { return N.bw(n, opts); }
//smallest power of two >= bitWidth(n)
export function bitCeil(n, opts) { return N.bc(n, opts); }
//does n fit in a `width`-bit field?
export function fitsBits(n, width, opts) { return N.fits(n, width, opts); }
//leading zeros / ones in a `width`-bit view (width defaults to bitWidth(n), so zeros are 0)
export function leadingZeros(n, width, opts) { return N.clz(n, width, opts); }
export function leadingOnes(n, width, opts) { return N.clo(n, width, opts); }
//trailing zero DIGITS in the base: how many times the base divides n
export function trailingZeros(n, opts) { return N.ctz(n, opts); }
//trailing top-glyph digits in the base: ones in binary, nines in decimal, f's in hex
export function trailingTopDigits(n, opts) { return N.cto(n, opts); }
//set bits in base 2; occurrences of opts.digit (default: the top glyph) in any other base
export function popCount(n, opts) { return N.popcnt(n, opts); }


//=========================================================================
//=== 10. DIGIT SURGERY. On the digit sequence of the integer part; zeros are not silently trimmed.
//=========================================================================

//circular rotation by k places (negative k rotates right); leading zeros are kept
export function rotateDigits(n, k, opts) { return N.rotdig(n, k, opts); }
//'123' -> '321'; new leading zeros are trimmed unless opts.keepLeadingZeros
export function reverseDigits(n, opts) { return N.mirror(n, opts); }
//digit count of the integer part. `base` is positional here, as in the engine
export function digitCount(n, base) { return N.digits(n, base); }
//value of the k-th digit; opts.from: 'lsd' (default) | 'msd'. 0 when k is out of range
export function digitAt(n, k, opts) { return N.digitat(n, k, opts); }
//replace the k-th (least-significant-indexed) digit and re-canonicalize
export function setDigit(n, k, d, opts) { return N.setdigit(n, k, d, opts); }


//=========================================================================
//=== 11. FORMAT AND PARSE. Presentation is not value.
//=========================================================================

//grouping, fixed fraction, sign style: opts { group, groupSize, fracDigits, signStyle }
export function format(n, opts) { return N.fmt(n, opts); }
//scientific / engineering notation; the exponent is a power of the base
export function scientific(n, opts) { return N.sci(n, opts); }
//cosmetic noise stripped back to the canonical form: '007.50' -> '7.5'
export function canonical(n, opts) { return N.trim(n, opts); }
//structural parts under full names: { sign, integer, fraction }
export function parts(n, opts) {
	const { sign, int, frac } = N.split(n, opts);
	return { sign, integer: int, fraction: frac };
}
//the leading number of a string: { value, end } or null. opts { max, sign, float }
export function parseLeading(str, opts) { return N.getnum(str, opts); }
//the whole string as a number; trailing junk throws SyntaxError
export function parse(str, opts) { return N.parsenum(str, opts); }
//a canonical decimal integer -> BigInt
export function toBigInt(str) { return N.parsebig(str); }
//render a value read in opts.from (default 10) into opts.base (default 10)
export function stringify(n, opts) { return N.stringify(n, opts); }
//the headline: the same value in another notation. opts { from, to }
export function convertBase(n, opts) { return N.rebase(n, opts); }

//compositions: the everyday conversions. `n` is read in opts.base (default 10) and rendered
//in the named base, or the other way round; opts.precision applies to a fraction.
export function toBinary(n, opts) { return N.rebase(n, { from: opts?.base ?? 10, to: 2, precision: opts?.precision }); }
export function toOctal(n, opts) { return N.rebase(n, { from: opts?.base ?? 10, to: 8, precision: opts?.precision }); }
export function toHex(n, opts) { return N.rebase(n, { from: opts?.base ?? 10, to: 16, precision: opts?.precision }); }
export function fromBinary(n, opts) { return N.rebase(n, { from: 2, to: opts?.base ?? 10, precision: opts?.precision }); }
export function fromOctal(n, opts) { return N.rebase(n, { from: 8, to: opts?.base ?? 10, precision: opts?.precision }); }
export function fromHex(n, opts) { return N.rebase(n, { from: 16, to: opts?.base ?? 10, precision: opts?.precision }); }
//composition: the one deliberate exit to a JS number. |n| beyond 2^53 - 1 would lose digits
//silently, so it throws RangeError instead; a fraction becomes the nearest double, which is
//what asking for a Number means.
export function toNumber(n, opts) {
	if (N.cmp(N.abs(n, opts), MAX_SAFE, opts) > 0) throw new RangeError('num-ez: toNumber — |n| exceeds 2^53 - 1, a Number would lose digits');
	return Number(N.rebase(n, { from: opts?.base ?? 10, to: 10, precision: opts?.precision }));
}


//=========================================================================
//=== 12. PREDICATES. Every one is a regex test: canonical form, not lenient parsing.
//=== '007' is not a number, it is a costume.
//=========================================================================

//valid number in opts.base (default 10); opts.sign / opts.float as in numberPattern
export function isNumber(str, opts) { return N.isnum(str, opts); }
export function isInteger(str, opts) { return N.isint(str, opts); }
//carries a fractional part
export function isFloat(str, opts) { return N.isfloat(str, opts); }
export function isHex(str, opts) { return N.ishex(str, opts); }
export function isDecimal(str, opts) { return N.isdec(str, opts); }
export function isOctal(str, opts) { return N.isoct(str, opts); }
export function isBinary(str, opts) { return N.isbin(str, opts); }
//value parity; false for a fraction or a non-number
export function isEven(str, opts) { return N.iseven(str, opts); }
export function isOdd(str, opts) { return N.isodd(str, opts); }
//exact k-th power, k default 2
export function isPower(n, k, opts) { return N.ispow(n, k, opts); }
//composition: a canonical integer that a JS number holds exactly — Number.isSafeInteger for
//digit-strings. The bound is compared as a value, so it holds in any base.
export function isSafeInteger(str, opts) {
	return N.isint(str, opts) && N.cmp(N.abs(str, opts), MAX_SAFE, opts) <= 0;
}


//=========================================================================
//=== 13. AGGREGATES. Over an Array, Set, Map (its values) or array-like; exact, base-aware.
//=== opts.offset trims the input first: +n drops from the front, -n from the back.
//=========================================================================

//undefined on empty input
export function min(xs, opts) { return N.min(xs, opts); }
export function max(xs, opts) { return N.max(xs, opts); }
export function sum(xs, opts) { return N.sum(xs, opts); }
export function product(xs, opts) { return N.prod(xs, opts); }
//running totals
export function cumulativeSum(xs, opts) { return N.cumsum(xs, opts); }
//arithmetic mean; opts.unique de-duplicates first. undefined on empty input
export function mean(xs, opts) { return N.avg(xs, opts); }
export function median(xs, opts) { return N.med(xs, opts); }
//most frequent value; opts.all returns every tied winner as an array
export function mode(xs, opts) { return N.mode(xs, opts); }
//max - min (the engine calls it range; the sequence generator is `range` here)
export function spread(xs, opts) { return N.range(xs, opts); }
//population variance; opts.sample divides by n - 1
export function variance(xs, opts) { return N.variance(xs, opts); }
export function standardDeviation(xs, opts) { return N.stdev(xs, opts); }
//interpolated quantile at rank q in [0, 1]
export function quantile(xs, q, opts) { return N.quantile(xs, q, opts); }
//bound n to [opts.min, max]; the lower bound is optional, as in the engine
export function clamp(n, max, opts) { return N.clamp(n, max, opts); }
export function abs(n, opts) { return N.abs(n, opts); }
//-1 / 0 / 1, or NaN for a non-number
export function sign(n, opts) { return N.sign(n, opts); }
//sign(n) * Infinity
export function signedInfinity(n, opts) { return N.infinity(n, opts); }
//snap n to a grid of `size` from opts.origin; opts.rounding: 'round' (default) | 'floor' | 'ceil'
export function quantize(n, size, opts) { return N.step(n, size, opts); }
//pairwise differences; opts.order for higher differences
export function differences(xs, opts) { return N.diff(xs, opts); }
//min-max normalization into [0, 1]
export function normalize(xs, opts) { return N.norm(xs, opts); }
//linear rescale from [inLo, inHi] to [outLo, outHi]
export function rescale(n, opts) { return N.scale(n, opts); }


//=========================================================================
//=== 14. SEQUENCES AND COMBINATORICS. Big-number witnesses: exact where a double overflows.
//=========================================================================

//[start, start + step, ...) of length n, as strings in the base
export function range(n, opts) { return N.iota(n, opts); }
export function factorial(n, opts) { return N.fact(n, opts); }
//fast doubling, O(log n)
export function fibonacci(n, opts) { return N.fib(n, opts); }
//n choose k
export function binomial(n, k, opts) { return N.choose(n, k, opts); }
//a random canonical number: opts { digits, max, secure }; secure uses Web Crypto
export function random(opts) { return N.random(opts); }


//=========================================================================
//=== 15. CHECKSUMS
//=========================================================================

//sum of the digit values of the integer part
export function digitSum(n, opts) { return N.digitsum(n, opts); }
//1 + (n - 1) mod (base - 1)
export function digitalRoot(n, opts) { return N.droot(n, opts); }


//=========================================================================
//=== DEFAULT EXPORT — every function above, frozen. `import ez from '@slnknrr/num-ez'`.
//=========================================================================

const ez = Object.freeze({
	//1
	numberPattern, integerPattern, floatPattern,
	//2
	equals, identical, notEquals, compare, greaterOrEqual, lessOrEqual, greaterThan, lessThan,
	comparator, sortAscending, sortDescending, isZero, isPositive, isNegative, isBetween,
	//3
	compareBitWeight, equalsBitWeight, notEqualsBitWeight, greaterOrEqualBitWeight, lessOrEqualBitWeight,
	//4
	addDigits, subtractDigits, multiplyDigits, divideDigits,
	//5
	add, subtract, multiply, divide, negate, increment, decrement, remainder, modulo,
	divideWithRemainder, power, integerSqrt, integerRoot, gcd, lcm,
	//6
	multiplyMod, powerMod, modInverse, isPrime,
	//7
	round, floor, ceil, truncate,
	//8
	shiftLeft, shiftRight, bitAnd, bitOr, bitXor, bitNot,
	//9
	bitWidth, bitCeil, fitsBits, leadingZeros, leadingOnes, trailingZeros, trailingTopDigits, popCount,
	//10
	rotateDigits, reverseDigits, digitCount, digitAt, setDigit,
	//11
	format, scientific, canonical, parts, parseLeading, parse, toBigInt, stringify, convertBase,
	toBinary, toOctal, toHex, fromBinary, fromOctal, fromHex, toNumber,
	//12
	isNumber, isInteger, isFloat, isHex, isDecimal, isOctal, isBinary, isEven, isOdd, isPower, isSafeInteger,
	//13
	min, max, sum, product, cumulativeSum, mean, median, mode, spread, variance, standardDeviation,
	quantile, clamp, abs, sign, signedInfinity, quantize, differences, normalize, rescale,
	//14
	range, factorial, fibonacci, binomial, random,
	//15
	digitSum, digitalRoot,
});

export default ez;
