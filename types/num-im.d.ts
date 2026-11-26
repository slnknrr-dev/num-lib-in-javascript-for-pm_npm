/**
 * Type declarations for @slnknrr/num-im — numbers as text, in any base, without lying.
 *
 * Hand-written to mirror src/num-im.js. Every value in and out is a digit-STRING (or a number/bigint
 * that fits); `base` is notation, not value. Methods are static — you never `new numim()`.
 *
 * @author Yury Slinkin <slnknrr.dev@gmail.com>
 * @copyright (c) 2026 Yury Slinkin
 * @source https://github.com/slnknrr-dev/num-lib-in-javascript-for-pm_npm/tree/num-im
 * @license MIT (see LICENSE.md)
 */

/** A value num-im can read: a digit-string (in the active base), or a number/bigint understood as base-10. */
export type Numeric = string | number | bigint;

/** A base: a radix 2–36, a custom alphabet string, or an array whose entries may be glyph-sets (aliases). */
export type BaseSpec = number | string | ReadonlyArray<string | ReadonlyArray<string>>;

/** Tri-state result: `-1` / `0` / `1`. */
export type Trit = -1 | 0 | 1;

/** Any accepted collection of values. Map contributes its values. */
export type Enumerable =
    | Iterable<Numeric>
    | ArrayLike<Numeric>
    | ReadonlySet<Numeric>
    | ReadonlyMap<unknown, Numeric>;

/** Tie-breaking / direction rule for `round`. "half" is base/2, so ties only exist in even bases. */
export type RoundMode = 'half-up' | 'half-even' | 'half-odd' | 'floor' | 'ceil' | 'trunc';

export interface BaseOptions {
    /** Base used to read string operands and render the result. Default `10`. */
    base?: BaseSpec;
}
export interface RenderOptions extends BaseOptions {
    /** Fraction digits emitted when a division does not terminate. Default `20`. `0` truncates to an integer. */
    precision?: number;
    /** `false` renders the magnitude (drops the sign). */
    sign?: boolean;
}
export interface AggregateOptions extends RenderOptions {
    /** Trim the input first: `+n` drops from the front, `-n` from the back. */
    offset?: number;
}

export interface ReOptions {
    /** `true` require a sign, `false` forbid one, default optional. */
    sign?: boolean;
    /** `true` require a fraction, `false` forbid one, default optional. */
    float?: boolean;
}
export interface EqOptions extends BaseOptions {
    /** Sign policy: default must match, `true` both must carry, `false` ignore. */
    sign?: boolean;
}
export interface PredicateOptions extends BaseOptions {
    sign?: boolean;
    float?: boolean;
}
export interface PopcntOptions extends BaseOptions {
    /** Digit to count — a value, or a glyph in the base. Default: the top glyph (base−1); base 2 ⇒ set bits. */
    digit?: Numeric;
}
export interface DigitAtOptions extends BaseOptions {
    /** Index origin. Default `'lsd'` (least-significant). */
    from?: 'lsd' | 'msd';
}
export interface MirrorOptions extends RenderOptions {
    /** Keep leading zeros exposed by the reversal instead of trimming them. */
    keepLeadingZeros?: boolean;
}
export interface FmtOptions extends RenderOptions {
    /** `true` ⇒ `,`, or a custom separator string. */
    group?: boolean | string;
    /** Digits per group. Default `3`. */
    groupSize?: number;
    /** Pad/round the fraction to exactly this many digits. */
    fracDigits?: number;
    /** Sign presentation. Default: leading `-` for negatives only. */
    signStyle?: 'paren' | 'always' | 'none';
}
export interface SciOptions extends RenderOptions {
    /** Exponent marker (must not be a glyph of the base). Default `'e'` for base ≤ 14, else `'^'`. */
    marker?: string;
    /** Significant digits in the mantissa. Default `6`. */
    sigdigits?: number;
    /** Engineering notation: exponent a multiple of 3. */
    eng?: boolean;
}
export interface GetNumOptions extends RenderOptions {
    sign?: boolean;
    float?: boolean;
    /** Cap the parsed value at this magnitude. */
    max?: Numeric;
    /** With `max`: return `null` when exceeded instead of clamping. */
    RUST_LIKE_RULE_IF_GREATER_THAN_MAX?: boolean;
}
export interface ModeOptions extends RenderOptions {
    /** Return every tied winner as an array. */
    all?: boolean;
}
export interface AvgOptions extends AggregateOptions {
    /** De-duplicate before averaging. */
    unique?: boolean;
}
export interface VarianceOptions extends AggregateOptions {
    /** Sample variance (divide by n−1) instead of population. */
    sample?: boolean;
}
export interface DiffOptions extends AggregateOptions {
    /** Order of differencing. Default `1`. */
    order?: number;
}
export interface ClampOptions extends RenderOptions {
    /** Lower bound. Omit for no lower bound. */
    min?: Numeric;
}
export interface StepOptions extends RenderOptions {
    /** Grid origin. Default `0`. */
    origin?: Numeric;
    /** Rounding toward the grid. Default nearest (half-up). */
    rounding?: 'floor' | 'ceil' | 'round';
}
export interface ScaleOptions extends RenderOptions {
    inLo?: Numeric;
    inHi?: Numeric;
    outLo?: Numeric;
    outHi?: Numeric;
}
export interface IotaOptions extends RenderOptions {
    start?: Numeric;
    step?: Numeric;
}
export interface RandomOptions extends RenderOptions {
    /** Number of digits when `max` is absent. Default `8`. */
    digits?: number;
    /** Upper bound (exclusive). */
    max?: Numeric;
    /** Use Web Crypto (`globalThis.crypto`) instead of `Math.random`. */
    secure?: boolean;
}
export interface RebaseOptions extends RenderOptions {
    from?: BaseSpec;
    to?: BaseSpec;
}
export interface StringifyOptions extends RenderOptions {
    from?: BaseSpec;
}

/** Structural split of a number. */
export interface NumberParts {
    sign: -1 | 1;
    int: string;
    frac: string;
}
/** Quotient and remainder, both rendered. */
export interface QuotRem {
    q: string;
    r: string;
}
/** A leading match from `getnum`. */
export interface LeadingNumber {
    value: string;
    end: number;
}

export declare class numim {
    // ── regex generation ─────────────────────────────────────────────────
    /** Anchored regex matching a canonical number in `base`. The validator IS the grammar. */
    static re(base?: BaseSpec, options?: ReOptions): RegExp;
    /** Integer-only validator. */
    static reint(base?: BaseSpec): RegExp;
    /** Float-required validator (must carry a fraction). */
    static refloat(base?: BaseSpec): RegExp;

    // ── equality & order ─────────────────────────────────────────────────
    /** `1` equal value & written system · `-1` equal value only · `0` unequal. */
    static eq(n1: Numeric, n2: Numeric, options?: EqOptions): Trit;
    /** Provably different in value? */
    static ne(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;
    /** Three-way compare: `-1` / `0` / `1`. */
    static cmp(n1: Numeric, n2: Numeric, options?: BaseOptions): Trit;
    static ge(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;
    static le(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;

    // ── bit-weight order ─────────────────────────────────────────────────
    static eqbw(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;
    static nebw(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;
    static gebw(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;
    static lebw(n1: Numeric, n2: Numeric, options?: BaseOptions): boolean;
    static cmpbw(n1: Numeric, n2: Numeric, options?: BaseOptions): Trit;

    // ── lazy arithmetic ──────────────────────────────────────────────────
    /** Sum digits, least-significant first. */
    static ladd(a: Numeric, b: Numeric, options?: RenderOptions): IterableIterator<string>;
    static lsub(a: Numeric, b: Numeric, options?: RenderOptions): IterableIterator<string>;
    static lmul(a: Numeric, b: Numeric, options?: RenderOptions): IterableIterator<string>;
    /** Quotient digits, most-significant first. */
    static ldiv(a: Numeric, b: Numeric, options?: RenderOptions): IterableIterator<string>;

    // ── immediate arithmetic ─────────────────────────────────────────────
    static add(a: Numeric, b: Numeric, options?: RenderOptions): string;
    static sub(a: Numeric, b: Numeric, options?: RenderOptions): string;
    static mul(a: Numeric, b: Numeric, options?: RenderOptions): string;
    /** Non-terminating quotients stop at `options.precision` (default 20). */
    static div(a: Numeric, b: Numeric, options?: RenderOptions): string;
    static neg(n: Numeric, options?: RenderOptions): string;
    static inc(n: Numeric, options?: RenderOptions): string;
    static dec(n: Numeric, options?: RenderOptions): string;
    /** Truncated remainder — sign of the dividend (C `%`). */
    static rem(a: Numeric, b: Numeric, options?: RenderOptions): string;
    /** Quotient and remainder in one pass. */
    static divrem(a: Numeric, b: Numeric, options?: RenderOptions): QuotRem;
    /** Euclidean modulo — result in `[0, |b|)`. */
    static mod(a: Numeric, b: Numeric, options?: RenderOptions): string;
    /** Power with a non-negative integer exponent, exact. */
    static pow(a: Numeric, k: Numeric, options?: RenderOptions): string;
    /** Integer square root, floor. */
    static isqrt(n: Numeric, options?: RenderOptions): string;
    /** Integer k-th root, floor. */
    static root(n: Numeric, k: Numeric, options?: RenderOptions): string;
    static gcd(a: Numeric, b: Numeric, options?: RenderOptions): string;
    static lcm(a: Numeric, b: Numeric, options?: RenderOptions): string;

    // ── modular arithmetic ───────────────────────────────────────────────
    static mulmod(a: Numeric, b: Numeric, m: Numeric, options?: RenderOptions): string;
    /** Modular exponentiation. NOT constant-time — do not use on secret exponents. */
    static powmod(a: Numeric, k: Numeric, m: Numeric, options?: RenderOptions): string;
    /** Modular inverse, or `null` when `gcd(a, m) ≠ 1`. */
    static modinv(a: Numeric, m: Numeric, options?: RenderOptions): string | null;
    /** Probable primality by deterministic Miller–Rabin. */
    static isprime(n: Numeric, options?: BaseOptions): boolean;

    // ── rounding ─────────────────────────────────────────────────────────
    static round(n: Numeric, options?: RenderOptions & { mode?: RoundMode }): string;
    static floor(n: Numeric, options?: RenderOptions): string;
    static ceil(n: Numeric, options?: RenderOptions): string;
    static trunc(n: Numeric, options?: RenderOptions): string;

    // ── base logic & shifts ──────────────────────────────────────────────
    /** Multiply by `base^k` (the shift count `k` is read in-base). */
    static shl(n: Numeric, k: Numeric, options?: RenderOptions): string;
    /** Divide by `base^k`, toward zero. */
    static shr(n: Numeric, k: Numeric, options?: RenderOptions): string;
    static and(a: Numeric, b: Numeric, options?: RenderOptions): string;
    static or(a: Numeric, b: Numeric, options?: RenderOptions): string;
    static xor(a: Numeric, b: Numeric, options?: RenderOptions): string;
    /** Ones-complement inside a `width`-digit field. Throws if the value overflows the field. */
    static not(n: Numeric, width: Numeric, options?: RenderOptions): string;

    // ── bit metrics ──────────────────────────────────────────────────────
    static bw(n: Numeric, options?: BaseOptions): number;
    static bc(n: Numeric, options?: BaseOptions): number;
    static fits(n: Numeric, width: Numeric, options?: BaseOptions): boolean;
    static clz(n: Numeric, width?: Numeric, options?: BaseOptions): number;
    static clo(n: Numeric, width?: Numeric, options?: BaseOptions): number;
    static ctz(n: Numeric, options?: BaseOptions): number;
    static cto(n: Numeric, options?: BaseOptions): number;
    static popcnt(n: Numeric, options?: PopcntOptions): number;

    // ── digit surgery ────────────────────────────────────────────────────
    /** Rotate the digit sequence (negative `k` = rotate right). */
    static rotdig(n: Numeric, k: Numeric, options?: RenderOptions): string;
    static mirror(n: Numeric, options?: MirrorOptions): string;
    /** Digit count of the integer part. `base` is positional here. */
    static digits(n: Numeric, base?: BaseSpec): number;
    /** Value of the k-th digit. */
    static digitat(n: Numeric, k: Numeric, options?: DigitAtOptions): number;
    /** Replace the k-th (LSD-indexed) digit and re-canonicalize. */
    static setdigit(n: Numeric, k: Numeric, d: Numeric, options?: RenderOptions): string;

    // ── format & parse ───────────────────────────────────────────────────
    static fmt(n: Numeric, options?: FmtOptions): string;
    static sci(n: Numeric, options?: SciOptions): string;
    static trim(n: Numeric, options?: RenderOptions): string;
    static split(n: Numeric, options?: RenderOptions): NumberParts;
    /** Parse the leading valid number off a string. */
    static getnum(str: string, options?: GetNumOptions): LeadingNumber | null;
    /** Parse a whole string; trailing junk throws. */
    static parsenum(str: string, options?: GetNumOptions): string;
    /** Parse a canonical decimal integer to BigInt. */
    static parsebig(str: string | number | bigint): bigint;
    static stringify(n: Numeric, options?: StringifyOptions): string;
    /** Convert a value between bases — the headline "any base". */
    static rebase(val: Numeric, options?: RebaseOptions): string;

    // ── predicates ───────────────────────────────────────────────────────
    static isnum(str: Numeric, options?: PredicateOptions): boolean;
    static isint(str: Numeric, options?: PredicateOptions): boolean;
    static isfloat(str: Numeric, options?: PredicateOptions): boolean;
    static ishex(str: Numeric, options?: ReOptions): boolean;
    static isdec(str: Numeric, options?: ReOptions): boolean;
    static isoct(str: Numeric, options?: ReOptions): boolean;
    static isbin(str: Numeric, options?: ReOptions): boolean;
    static iseven(str: Numeric, options?: BaseOptions): boolean;
    static isodd(str: Numeric, options?: BaseOptions): boolean;
    /** Exact k-th power? Default `k = 2`. */
    static ispow(n: Numeric, k?: Numeric, options?: BaseOptions): boolean;

    // ── aggregates ───────────────────────────────────────────────────────
    static min(enumerable: Enumerable, options?: AggregateOptions): string | undefined;
    static max(enumerable: Enumerable, options?: AggregateOptions): string | undefined;
    static sum(enumerable: Enumerable, options?: AggregateOptions): string;
    static prod(enumerable: Enumerable, options?: AggregateOptions): string;
    static cumsum(enumerable: Enumerable, options?: AggregateOptions): string[];
    static avg(enumerable: Enumerable, options?: AvgOptions): string | undefined;
    static med(enumerable: Enumerable, options?: AggregateOptions): string | undefined;
    static mode(enumerable: Enumerable, options: ModeOptions & { all: true }): string[];
    static mode(enumerable: Enumerable, options?: ModeOptions): string | undefined;
    /** Spread: max − min. */
    static range(enumerable: Enumerable, options?: AggregateOptions): string | undefined;
    static variance(enumerable: Enumerable, options?: VarianceOptions): string;
    static stdev(enumerable: Enumerable, options?: VarianceOptions): string;
    static quantile(enumerable: Enumerable, q: Numeric, options?: AggregateOptions): string | undefined;
    static clamp(n: Numeric, max: Numeric, options?: ClampOptions): string;
    static abs(n: Numeric, options?: RenderOptions): string;
    /** `-1` / `0` / `1`, or `NaN` if `n` is not a number. */
    static sign(n: Numeric, options?: BaseOptions): number;
    /** `sign(n) * Infinity`. */
    static infinity(n: Numeric, options?: BaseOptions): number;
    static step(n: Numeric, size: Numeric, options?: StepOptions): string;
    static diff(enumerable: Enumerable, options?: DiffOptions): string[];
    static norm(enumerable: Enumerable, options?: AggregateOptions): string[];
    static scale(n: Numeric, options?: ScaleOptions): string;

    // ── sequences & combinatorics ────────────────────────────────────────
    static iota(n: Numeric, options?: IotaOptions): string[];
    static fact(n: Numeric, options?: RenderOptions): string;
    static fib(n: Numeric, options?: RenderOptions): string;
    static choose(n: Numeric, k: Numeric, options?: RenderOptions): string;
    static random(options?: RandomOptions): string;

    // ── checksums ────────────────────────────────────────────────────────
    static digitsum(n: Numeric, options?: BaseOptions): number;
    static droot(n: Numeric, options?: BaseOptions): number;
}

/** Base-10 fast-path validators — hand-written oracles for `re(10, …)`. */
export declare const intre: RegExp;
export declare const uintre: RegExp;
export declare const floatre: RegExp;
export declare const ufloatre: RegExp;
