// Type declarations for num-ez. Hand-authored, like the engine's: the runtime is untyped ESM,
// and every function here is one call into @slnknrr/num-im with the result translated at the
// boundary (boolean instead of the tri-state eq, arrays instead of digit generators, full keys
// on result objects). Kept in lockstep with src/num-ez.js. Option and result types are the
// engine's own, re-exported for convenience.

import type {
	Numeric, BaseSpec, Trit, Enumerable, RoundMode,
	BaseOptions, RenderOptions, AggregateOptions, ReOptions, EqOptions, PredicateOptions,
	PopcntOptions, DigitAtOptions, MirrorOptions, FmtOptions, SciOptions, GetNumOptions,
	ModeOptions, AvgOptions, VarianceOptions, DiffOptions, ClampOptions, StepOptions,
	ScaleOptions, IotaOptions, RandomOptions, RebaseOptions, StringifyOptions,
	LeadingNumber,
} from '@slnknrr/num-im';

export type {
	Numeric, BaseSpec, Trit, Enumerable, RoundMode,
	BaseOptions, RenderOptions, AggregateOptions, ReOptions, EqOptions, PredicateOptions,
	PopcntOptions, DigitAtOptions, MirrorOptions, FmtOptions, SciOptions, GetNumOptions,
	ModeOptions, AvgOptions, VarianceOptions, DiffOptions, ClampOptions, StepOptions,
	ScaleOptions, IotaOptions, RandomOptions, RebaseOptions, StringifyOptions,
	LeadingNumber,
};

/** Quotient and remainder of {@link divideWithRemainder}, both rendered in the base. */
export interface QuotientRemainder {
	quotient: string;
	remainder: string;
}

/** Structural parts of a number, as reported by {@link parts}. */
export interface Parts {
	sign: -1 | 1;
	/** The integer part, canonical, without a sign. */
	integer: string;
	/** The fractional digits, or `''`. */
	fraction: string;
}

/** Options for {@link round}: rendering plus the tie rule. */
export interface RoundOptions extends RenderOptions {
	/** Default `'half-up'`. */
	mode?: RoundMode;
}

/** Options for the everyday conversions: the base `n` is read in (or rendered into), and the precision of a fraction. */
export interface ConvertOptions {
	/** Default `10`. */
	base?: BaseSpec;
	/** Fraction digits when the value does not terminate in the target base. Default `20`. */
	precision?: number;
}

// -- 1. validators --

/** Anchored regex for a canonical number in `base` (default 10). `sign` / `float`: `true` require, `false` forbid. */
export function numberPattern(base?: BaseSpec, opts?: ReOptions): RegExp;
/** Integers only. */
export function integerPattern(base?: BaseSpec): RegExp;
/** A fractional part is required. */
export function floatPattern(base?: BaseSpec): RegExp;

// -- 2. equality and order --

/** Equal in value: `'0'` and `'0.0'` are equal. `opts.sign: false` ignores the sign. */
export function equals(a: Numeric, b: Numeric, opts?: EqOptions): boolean;
/** Equal in value and written the same way — the engine's strict `1`. */
export function identical(a: Numeric, b: Numeric, opts?: EqOptions): boolean;
/** Provably different in value. */
export function notEquals(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
/** `-1` / `0` / `1` — the shape `Array.prototype.sort` expects. */
export function compare(a: Numeric, b: Numeric, opts?: BaseOptions): Trit;
export function greaterOrEqual(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
export function lessOrEqual(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
export function greaterThan(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
export function lessThan(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
/** A comparator for `sort`, with the base fixed once. */
export function comparator(opts?: BaseOptions): (a: Numeric, b: Numeric) => Trit;
/** A sorted copy by numeric value; the items come back as given. A Map contributes its values. */
export function sortAscending<T extends Numeric>(xs: ReadonlyMap<unknown, T>, opts?: BaseOptions): T[];
export function sortAscending<T extends Numeric>(xs: Iterable<T> | ArrayLike<T>, opts?: BaseOptions): T[];
export function sortDescending<T extends Numeric>(xs: ReadonlyMap<unknown, T>, opts?: BaseOptions): T[];
export function sortDescending<T extends Numeric>(xs: Iterable<T> | ArrayLike<T>, opts?: BaseOptions): T[];
/** `false` for a non-number. */
export function isZero(n: Numeric, opts?: BaseOptions): boolean;
export function isPositive(n: Numeric, opts?: BaseOptions): boolean;
export function isNegative(n: Numeric, opts?: BaseOptions): boolean;
/** `min <= n <= max`, inclusive at both ends. `min > max` throws `RangeError`. */
export function isBetween(n: Numeric, min: Numeric, max: Numeric, opts?: BaseOptions): boolean;

// -- 3. bit-weight order --

/** Three-way compare by a signed bit-count of the integer part. */
export function compareBitWeight(a: Numeric, b: Numeric, opts?: BaseOptions): Trit;
export function equalsBitWeight(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
export function notEqualsBitWeight(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
export function greaterOrEqualBitWeight(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;
export function lessOrEqualBitWeight(a: Numeric, b: Numeric, opts?: BaseOptions): boolean;

// -- 4. digit streams: the engine's lazy arithmetic as arrays of one-glyph strings --

/** Digits of the sum, least-significant first. */
export function addDigits(a: Numeric, b: Numeric, opts?: RenderOptions): string[];
export function subtractDigits(a: Numeric, b: Numeric, opts?: RenderOptions): string[];
export function multiplyDigits(a: Numeric, b: Numeric, opts?: RenderOptions): string[];
/** Digits of the quotient, most-significant first. */
export function divideDigits(a: Numeric, b: Numeric, opts?: RenderOptions): string[];

// -- 5. arithmetic: exact, rendered in opts.base --

export function add(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function subtract(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function multiply(a: Numeric, b: Numeric, opts?: RenderOptions): string;
/** A non-terminating quotient stops at `opts.precision` (default 20). */
export function divide(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function negate(n: Numeric, opts?: RenderOptions): string;
export function increment(n: Numeric, opts?: RenderOptions): string;
export function decrement(n: Numeric, opts?: RenderOptions): string;
/** Truncated remainder — the sign of the dividend, like `%`. */
export function remainder(a: Numeric, b: Numeric, opts?: RenderOptions): string;
/** Euclidean modulo — always in `[0, |b|)`. */
export function modulo(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function divideWithRemainder(a: Numeric, b: Numeric, opts?: RenderOptions): QuotientRemainder;
/** Non-negative integer exponent, exact. */
export function power(a: Numeric, k: Numeric, opts?: RenderOptions): string;
/** `floor(sqrt(n))`. */
export function integerSqrt(n: Numeric, opts?: RenderOptions): string;
/** `floor(n^(1/k))`. */
export function integerRoot(n: Numeric, k: Numeric, opts?: RenderOptions): string;
export function gcd(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function lcm(a: Numeric, b: Numeric, opts?: RenderOptions): string;

// -- 6. modular arithmetic --

export function multiplyMod(a: Numeric, b: Numeric, m: Numeric, opts?: RenderOptions): string;
/** `a^k mod m`. Not constant-time — do not use on secret exponents. */
export function powerMod(a: Numeric, k: Numeric, m: Numeric, opts?: RenderOptions): string;
/** The modular inverse, or `null` when `gcd(a, m) != 1`. */
export function modInverse(a: Numeric, m: Numeric, opts?: RenderOptions): string | null;
export function isPrime(n: Numeric, opts?: BaseOptions): boolean;

// -- 7. rounding --

export function round(n: Numeric, opts?: RoundOptions): string;
export function floor(n: Numeric, opts?: RenderOptions): string;
export function ceil(n: Numeric, opts?: RenderOptions): string;
/** Toward zero. */
export function truncate(n: Numeric, opts?: RenderOptions): string;

// -- 8. shifts and bitwise --

/** Multiply by `base^k`; `k` is read in-base. */
export function shiftLeft(n: Numeric, k: Numeric, opts?: RenderOptions): string;
/** Drop the `k` least-significant digits, toward zero. */
export function shiftRight(n: Numeric, k: Numeric, opts?: RenderOptions): string;
export function bitAnd(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function bitOr(a: Numeric, b: Numeric, opts?: RenderOptions): string;
export function bitXor(a: Numeric, b: Numeric, opts?: RenderOptions): string;
/** Ones-complement inside a `width`-digit field; overflow throws `RangeError`. */
export function bitNot(n: Numeric, width: Numeric, opts?: RenderOptions): string;

// -- 9. bit metrics --

export function bitWidth(n: Numeric, opts?: BaseOptions): number;
export function bitCeil(n: Numeric, opts?: BaseOptions): number;
export function fitsBits(n: Numeric, width: Numeric, opts?: BaseOptions): boolean;
export function leadingZeros(n: Numeric, width?: Numeric, opts?: BaseOptions): number;
export function leadingOnes(n: Numeric, width?: Numeric, opts?: BaseOptions): number;
/** Trailing zero digits in the base. */
export function trailingZeros(n: Numeric, opts?: BaseOptions): number;
/** Trailing top-glyph digits: ones in binary, nines in decimal. */
export function trailingTopDigits(n: Numeric, opts?: BaseOptions): number;
export function popCount(n: Numeric, opts?: PopcntOptions): number;

// -- 10. digit surgery --

export function rotateDigits(n: Numeric, k: Numeric, opts?: RenderOptions): string;
export function reverseDigits(n: Numeric, opts?: MirrorOptions): string;
/** Digit count of the integer part. `base` is positional here, as in the engine. */
export function digitCount(n: Numeric, base?: BaseSpec): number;
export function digitAt(n: Numeric, k: Numeric, opts?: DigitAtOptions): number;
export function setDigit(n: Numeric, k: Numeric, d: Numeric, opts?: RenderOptions): string;

// -- 11. format and parse --

export function format(n: Numeric, opts?: FmtOptions): string;
export function scientific(n: Numeric, opts?: SciOptions): string;
/** Cosmetic noise stripped back to the canonical form. */
export function canonical(n: Numeric, opts?: RenderOptions): string;
export function parts(n: Numeric, opts?: RenderOptions): Parts;
/** The leading number of a string, or `null`. */
export function parseLeading(str: string, opts?: GetNumOptions): LeadingNumber | null;
/** The whole string; trailing junk throws `SyntaxError`. */
export function parse(str: string, opts?: GetNumOptions): string;
/** A canonical decimal integer to `BigInt`. */
export function toBigInt(str: string | number | bigint): bigint;
export function stringify(n: Numeric, opts?: StringifyOptions): string;
/** The same value in another notation: `opts.from` to `opts.to`. */
export function convertBase(n: Numeric, opts?: RebaseOptions): string;
export function toBinary(n: Numeric, opts?: ConvertOptions): string;
export function toOctal(n: Numeric, opts?: ConvertOptions): string;
export function toHex(n: Numeric, opts?: ConvertOptions): string;
export function fromBinary(n: Numeric, opts?: ConvertOptions): string;
export function fromOctal(n: Numeric, opts?: ConvertOptions): string;
export function fromHex(n: Numeric, opts?: ConvertOptions): string;
/** To a JS number. Throws `RangeError` when `|n| > 2^53 - 1`; a fraction becomes the nearest double. */
export function toNumber(n: Numeric, opts?: ConvertOptions): number;

// -- 12. predicates: canonical form, by regex --

export function isNumber(str: Numeric, opts?: PredicateOptions): boolean;
export function isInteger(str: Numeric, opts?: PredicateOptions): boolean;
export function isFloat(str: Numeric, opts?: PredicateOptions): boolean;
export function isHex(str: Numeric, opts?: ReOptions): boolean;
export function isDecimal(str: Numeric, opts?: ReOptions): boolean;
export function isOctal(str: Numeric, opts?: ReOptions): boolean;
export function isBinary(str: Numeric, opts?: ReOptions): boolean;
export function isEven(str: Numeric, opts?: BaseOptions): boolean;
export function isOdd(str: Numeric, opts?: BaseOptions): boolean;
/** Exact k-th power, `k` default 2. */
export function isPower(n: Numeric, k?: Numeric, opts?: BaseOptions): boolean;
/** A canonical integer within `±(2^53 - 1)`. */
export function isSafeInteger(str: Numeric, opts?: PredicateOptions): boolean;

// -- 13. aggregates --

export function min(xs: Enumerable, opts?: AggregateOptions): string | undefined;
export function max(xs: Enumerable, opts?: AggregateOptions): string | undefined;
export function sum(xs: Enumerable, opts?: AggregateOptions): string;
export function product(xs: Enumerable, opts?: AggregateOptions): string;
export function cumulativeSum(xs: Enumerable, opts?: AggregateOptions): string[];
export function mean(xs: Enumerable, opts?: AvgOptions): string | undefined;
export function median(xs: Enumerable, opts?: AggregateOptions): string | undefined;
export function mode(xs: Enumerable, opts: ModeOptions & { all: true }): string[];
export function mode(xs: Enumerable, opts?: ModeOptions): string | undefined;
/** `max - min`. */
export function spread(xs: Enumerable, opts?: AggregateOptions): string | undefined;
export function variance(xs: Enumerable, opts?: VarianceOptions): string;
export function standardDeviation(xs: Enumerable, opts?: VarianceOptions): string;
export function quantile(xs: Enumerable, q: Numeric, opts?: AggregateOptions): string | undefined;
export function clamp(n: Numeric, max: Numeric, opts?: ClampOptions): string;
export function abs(n: Numeric, opts?: RenderOptions): string;
/** `-1` / `0` / `1`, or `NaN` for a non-number. */
export function sign(n: Numeric, opts?: BaseOptions): number;
export function signedInfinity(n: Numeric, opts?: BaseOptions): number;
/** Snap to a grid of `size` from `opts.origin`. */
export function quantize(n: Numeric, size: Numeric, opts?: StepOptions): string;
export function differences(xs: Enumerable, opts?: DiffOptions): string[];
export function normalize(xs: Enumerable, opts?: AggregateOptions): string[];
export function rescale(n: Numeric, opts?: ScaleOptions): string;

// -- 14. sequences and combinatorics --

/** `[start, start + step, ...)` of length `n`. */
export function range(n: Numeric, opts?: IotaOptions): string[];
export function factorial(n: Numeric, opts?: RenderOptions): string;
export function fibonacci(n: Numeric, opts?: RenderOptions): string;
export function binomial(n: Numeric, k: Numeric, opts?: RenderOptions): string;
export function random(opts?: RandomOptions): string;

// -- 15. checksums --

export function digitSum(n: Numeric, opts?: BaseOptions): number;
export function digitalRoot(n: Numeric, opts?: BaseOptions): number;

/** Every function above, on one frozen object. */
export interface NumEz {
	readonly numberPattern: typeof numberPattern;
	readonly integerPattern: typeof integerPattern;
	readonly floatPattern: typeof floatPattern;
	readonly equals: typeof equals;
	readonly identical: typeof identical;
	readonly notEquals: typeof notEquals;
	readonly compare: typeof compare;
	readonly greaterOrEqual: typeof greaterOrEqual;
	readonly lessOrEqual: typeof lessOrEqual;
	readonly greaterThan: typeof greaterThan;
	readonly lessThan: typeof lessThan;
	readonly comparator: typeof comparator;
	readonly sortAscending: typeof sortAscending;
	readonly sortDescending: typeof sortDescending;
	readonly isZero: typeof isZero;
	readonly isPositive: typeof isPositive;
	readonly isNegative: typeof isNegative;
	readonly isBetween: typeof isBetween;
	readonly compareBitWeight: typeof compareBitWeight;
	readonly equalsBitWeight: typeof equalsBitWeight;
	readonly notEqualsBitWeight: typeof notEqualsBitWeight;
	readonly greaterOrEqualBitWeight: typeof greaterOrEqualBitWeight;
	readonly lessOrEqualBitWeight: typeof lessOrEqualBitWeight;
	readonly addDigits: typeof addDigits;
	readonly subtractDigits: typeof subtractDigits;
	readonly multiplyDigits: typeof multiplyDigits;
	readonly divideDigits: typeof divideDigits;
	readonly add: typeof add;
	readonly subtract: typeof subtract;
	readonly multiply: typeof multiply;
	readonly divide: typeof divide;
	readonly negate: typeof negate;
	readonly increment: typeof increment;
	readonly decrement: typeof decrement;
	readonly remainder: typeof remainder;
	readonly modulo: typeof modulo;
	readonly divideWithRemainder: typeof divideWithRemainder;
	readonly power: typeof power;
	readonly integerSqrt: typeof integerSqrt;
	readonly integerRoot: typeof integerRoot;
	readonly gcd: typeof gcd;
	readonly lcm: typeof lcm;
	readonly multiplyMod: typeof multiplyMod;
	readonly powerMod: typeof powerMod;
	readonly modInverse: typeof modInverse;
	readonly isPrime: typeof isPrime;
	readonly round: typeof round;
	readonly floor: typeof floor;
	readonly ceil: typeof ceil;
	readonly truncate: typeof truncate;
	readonly shiftLeft: typeof shiftLeft;
	readonly shiftRight: typeof shiftRight;
	readonly bitAnd: typeof bitAnd;
	readonly bitOr: typeof bitOr;
	readonly bitXor: typeof bitXor;
	readonly bitNot: typeof bitNot;
	readonly bitWidth: typeof bitWidth;
	readonly bitCeil: typeof bitCeil;
	readonly fitsBits: typeof fitsBits;
	readonly leadingZeros: typeof leadingZeros;
	readonly leadingOnes: typeof leadingOnes;
	readonly trailingZeros: typeof trailingZeros;
	readonly trailingTopDigits: typeof trailingTopDigits;
	readonly popCount: typeof popCount;
	readonly rotateDigits: typeof rotateDigits;
	readonly reverseDigits: typeof reverseDigits;
	readonly digitCount: typeof digitCount;
	readonly digitAt: typeof digitAt;
	readonly setDigit: typeof setDigit;
	readonly format: typeof format;
	readonly scientific: typeof scientific;
	readonly canonical: typeof canonical;
	readonly parts: typeof parts;
	readonly parseLeading: typeof parseLeading;
	readonly parse: typeof parse;
	readonly toBigInt: typeof toBigInt;
	readonly stringify: typeof stringify;
	readonly convertBase: typeof convertBase;
	readonly toBinary: typeof toBinary;
	readonly toOctal: typeof toOctal;
	readonly toHex: typeof toHex;
	readonly fromBinary: typeof fromBinary;
	readonly fromOctal: typeof fromOctal;
	readonly fromHex: typeof fromHex;
	readonly toNumber: typeof toNumber;
	readonly isNumber: typeof isNumber;
	readonly isInteger: typeof isInteger;
	readonly isFloat: typeof isFloat;
	readonly isHex: typeof isHex;
	readonly isDecimal: typeof isDecimal;
	readonly isOctal: typeof isOctal;
	readonly isBinary: typeof isBinary;
	readonly isEven: typeof isEven;
	readonly isOdd: typeof isOdd;
	readonly isPower: typeof isPower;
	readonly isSafeInteger: typeof isSafeInteger;
	readonly min: typeof min;
	readonly max: typeof max;
	readonly sum: typeof sum;
	readonly product: typeof product;
	readonly cumulativeSum: typeof cumulativeSum;
	readonly mean: typeof mean;
	readonly median: typeof median;
	readonly mode: typeof mode;
	readonly spread: typeof spread;
	readonly variance: typeof variance;
	readonly standardDeviation: typeof standardDeviation;
	readonly quantile: typeof quantile;
	readonly clamp: typeof clamp;
	readonly abs: typeof abs;
	readonly sign: typeof sign;
	readonly signedInfinity: typeof signedInfinity;
	readonly quantize: typeof quantize;
	readonly differences: typeof differences;
	readonly normalize: typeof normalize;
	readonly rescale: typeof rescale;
	readonly range: typeof range;
	readonly factorial: typeof factorial;
	readonly fibonacci: typeof fibonacci;
	readonly binomial: typeof binomial;
	readonly random: typeof random;
	readonly digitSum: typeof digitSum;
	readonly digitalRoot: typeof digitalRoot;
}

declare const ez: NumEz;
export default ez;
