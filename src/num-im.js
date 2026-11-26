/**
 * @fileoverview num-im — core: numbers as text, in any base, without lying.
 *
 * Design axioms:
 *   - String-first: IEEE-754 forgets past 2^53; digit-strings never do. Public I/O is strings.
 *   - Any base 2..36, or a custom alphabet; one "digit" may be a SET of glyphs (case pairs).
 *   - Canonical form is enforced, not suggested: no leading zeros, one representation per value.
 *   - `base` is first-class: it governs how strings are READ and WRITTEN, nothing else.
 *
 * Implementation note (the honest version of the spec's schoolbook algorithms):
 *   A number's VALUE is base-independent — the base is only notation. So internally every value is an
 *   EXACT rational `{ s: -1|0|1, n: BigInt>=0, d: BigInt>=1 }` meaning `s * n / d`, always reduced.
 *   BigInt is exact past 2^53 (the whole promise), and rationals make add/sub/mul/div exact and
 *   base-agnostic. Parsing maps a base-`b` string to `n / b^fraclen`; rendering long-divides back into
 *   base `b`, stopping early when it terminates or at `precision` when it repeats. The digit-streaming /
 *   zero-GC story from the draft is a future optimization; correctness first.
 *
 * Renames applied (see README "Design decisions"): C-like lowercase run-on (reint, ishex, getnum,
 *   parsenum, parsebig, rotdig; exports intre/uintre/floatre/ufloatre); arith min->sub, lmin->lsub;
 *   `mod` collision split into `mode` (statistic), `rem` (truncated remainder), `mod` (Euclidean modulo);
 *   `re*` option unified to `sign` (grammar knob) — distinct from cmp/eq's `sign` (match policy).
 *
 * @author Yury Slinkin <slnknrr.dev@gmail.com>
 * @copyright (c) 2026 Yury Slinkin
 * @source https://github.com/slnknrr-dev/num-lib-in-javascript-for-pm_npm/tree/num-im
 * @license MIT (see LICENSE.md)
 */

const base10e36 = 'abcdefghijklmnopqrstuvwxyz';
const base10e36_up = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Default fraction digits emitted when a division does not terminate in the target base.
const DEFAULT_PRECISION = 20;

const _alphaCache = new Map();
// Compiled-regex cache for re(): the comment above re() promises "generate once, cache it" — this is the it.
// Keyed by the base PRIMITIVE (number|string) -> a 9-slot array indexed by sign×float, so a cache hit
// builds no key string at all (zero heap churn on the hot predicate path). A non-global RegExp is
// stateless under .test(), so sharing one instance is safe. Array alphabets go in _reCacheArr, keyed by
// JSON content (they're the rare path, and array literals differ by reference each call).
const _reCache = new Map();
const _reCacheArr = new Map();

// ── internal core ───────────────────────────────────────────────────────────

/** Resolve a baseSpec into { radix, out:value->glyph, val:glyph->value, sets:value->glyph[] }. */
function _alphabet(base) {
    if (typeof base === 'number' || typeof base === 'bigint') {
        const b = Number(base);
        if (!Number.isInteger(b) || b < 2 || b > 36) throw new RangeError(`base out of range 2..36: ${base}`);
        const hit = _alphaCache.get(b);
        if (hit) return hit;
        const out = [], val = new Map(), sets = [];
        for (let i = 0; i < b; i++) {
            if (i < 10) { const c = String(i); out.push(c); val.set(c, i); sets.push([c]); }
            else {
                const lo = base10e36[i - 10], up = base10e36_up[i - 10];
                out.push(lo); val.set(lo, i); val.set(up, i); sets.push([lo, up]);
            }
        }
        const rec = { radix: b, out, val, sets };
        _alphaCache.set(b, rec);
        return rec;
    }
    // reserved glyphs are a parser bug in costume; a repeated glyph makes the alphabet ambiguous — reject both.
    const guard = (g, val) => {
        if (g === '-' || g === '.' || g === '\\') throw new SyntaxError(`glyph "${g}" is reserved (sign/point/escape)`);
        if (val.has(g)) throw new SyntaxError(`duplicate glyph "${g}" in alphabet`);
    };
    if (typeof base === 'string') {
        const glyphs = [...base], out = [], val = new Map(), sets = [];
        glyphs.forEach((g, i) => { guard(g, val); out.push(g); val.set(g, i); sets.push([g]); });
        if (out.length < 2) throw new RangeError('alphabet needs >= 2 glyphs');
        return { radix: glyphs.length, out, val, sets };
    }
    if (Array.isArray(base)) {
        const out = [], val = new Map(), sets = [];
        base.forEach((g, i) => {
            const arr = Array.isArray(g) ? g : [g];
            arr.forEach((x) => { guard(x, val); val.set(x, i); });
            out.push(arr[0]); sets.push(arr.slice());
        });
        if (out.length < 2) throw new RangeError('alphabet needs >= 2 glyphs');
        return { radix: base.length, out, val, sets };
    }
    throw new TypeError('base must be a number, string alphabet, or array alphabet');
}

function _ipow(b, k) { return b ** BigInt(k); }
function _bigGcd(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a; }
function _reduce(x) {
    let { s, n, d } = x;
    if (n === 0n) return { s: 0, n: 0n, d: 1n };
    if (d < 0n) { d = -d; s = -s; }
    const g = _bigGcd(n, d);
    return { s, n: n / g, d: d / g };
}

/** Parse a base-`base` digit string into a reduced rational. Lenient (leading zeros, +, spaces ok). */
function _parseStr(str, base) {
    if (typeof str !== 'string') throw new TypeError('string expected');
    const { radix, val } = _alphabet(base);
    const R = BigInt(radix);
    const t = str.trim();
    let i = 0, s = 1;
    if (t[i] === '-') { s = -1; i++; } else if (t[i] === '+') { i++; }
    let n = 0n, e = 0, point = false, any = false;
    for (; i < t.length; i++) {
        const c = t[i];
        if (c === '.') { if (point) throw new SyntaxError('two radix points'); point = true; continue; }
        const dv = val.get(c);
        if (dv === undefined) throw new SyntaxError(`bad digit for base ${radix}: "${c}"`);
        n = n * R + BigInt(dv); if (point) e++; any = true;
    }
    if (!any) throw new SyntaxError('no digits');
    if (n === 0n) s = 0;
    return _reduce({ s, n, d: _ipow(R, e) });
}

/** Coerce number|bigint|string into a rational. number/bigint are base-10 VALUES; strings read in `base`. */
function _val(x, base = 10) {
    if (typeof x === 'bigint') return _reduce({ s: x < 0n ? -1 : x > 0n ? 1 : 0, n: x < 0n ? -x : x, d: 1n });
    if (typeof x === 'number') {
        if (!Number.isFinite(x)) throw new RangeError('non-finite number');
        return _parseStr(String(x), 10);
    }
    if (typeof x === 'string') return _parseStr(x, base);
    if (x && typeof x === 'object' && 'n' in x && 'd' in x && 's' in x) return x; // internal rational
    throw new TypeError('unsupported value');
}
function _tryVal(x, base = 10) { try { return _val(x, base); } catch { return null; } }

function _bigToBase(m, R, out) {
    if (m === 0n) return out[0];
    let s = '';
    while (m > 0n) { s = out[Number(m % R)] + s; m /= R; }
    return s;
}

/** Render a rational into base `base`. opts: { base, sign:false=>abs, precision }. */
function _render(x, base = 10, opts = {}) {
    const { radix, out } = _alphabet(base);
    const R = BigInt(radix);
    const r = _reduce(x);
    if (r.n === 0n) return out[0];
    const prec = opts.precision != null ? opts.precision : DEFAULT_PRECISION;
    let str = _bigToBase(r.n / r.d, R, out);
    let rem = r.n % r.d;
    if (rem !== 0n) {
        let frac = '';
        for (let i = 0; i < prec && rem !== 0n; i++) { rem *= R; frac += out[Number(rem / r.d)]; rem %= r.d; }
        if (frac !== '') str += '.' + frac;   // precision:0 truncates to the integer — no naked trailing point
    }
    if (opts.sign !== false && r.s < 0) str = '-' + str;
    return str;
}

// value-level rational ops
function _neg(A) { return { s: -A.s, n: A.n, d: A.d }; }
function _abs(A) { return { s: A.s === 0 ? 0 : 1, n: A.n, d: A.d }; }
function _add(A, B) {
    const n = BigInt(A.s) * A.n * B.d + BigInt(B.s) * B.n * A.d, d = A.d * B.d;
    return _reduce({ s: n < 0n ? -1 : n > 0n ? 1 : 0, n: n < 0n ? -n : n, d });
}
function _sub(A, B) { return _add(A, _neg(B)); }
function _mul(A, B) { return _reduce({ s: A.s * B.s, n: A.n * B.n, d: A.d * B.d }); }
function _divr(A, B) { if (B.s === 0) throw new RangeError('division by zero'); return _reduce({ s: A.s * B.s, n: A.n * B.d, d: A.d * B.n }); }
function _cmpr(A, B) {
    if (A.s !== B.s) return A.s < B.s ? -1 : 1;
    if (A.s === 0) return 0;
    const l = A.n * B.d, r = B.n * A.d, c = l < r ? -1 : l > r ? 1 : 0;
    return A.s < 0 ? -c : c;
}
function _fromInt(bi) { return { s: bi < 0n ? -1 : bi > 0n ? 1 : 0, n: bi < 0n ? -bi : bi, d: 1n }; }
function _int(A) { const r = _reduce(A); if (r.d !== 1n) throw new RangeError('not an integer'); return BigInt(r.s) * r.n; }

/** Truncated division of rationals -> { q, r } with r's sign following the dividend. */
function _divrem(A, B) {
    if (B.s === 0) throw new RangeError('division by zero');
    const qmag = (A.n * B.d) / (B.n * A.d);          // floor(|a|/|b|)
    const Q = _reduce({ s: A.s * B.s, n: qmag, d: 1n });
    const Rr = _sub(A, _mul(Q, B));                  // exact remainder
    return { q: Q, r: Rr };
}

/** Round a rational to an integer. mode: 'half-up'(away) | 'half-even' | 'half-odd' | 'floor' | 'ceil' | 'trunc'. */
function _roundInt(A, mode = 'half-up') {
    const r = _reduce(A);
    if (r.d === 1n) return r;
    const q = r.n / r.d, rem = r.n % r.d;            // magnitude floor toward zero
    let up = false;
    if (mode === 'trunc') up = false;
    else if (mode === 'floor') up = r.s < 0;         // toward -inf: negatives round away
    else if (mode === 'ceil') up = r.s > 0;          // toward +inf: positives round away
    else {
        const twice = 2n * rem;
        if (twice > r.d) up = true;
        else if (twice === r.d) up = mode === 'half-even' ? (q % 2n === 1n) : mode === 'half-odd' ? (q % 2n === 0n) : true;
    }
    const mag = up ? q + 1n : q;
    return _reduce({ s: mag === 0n ? 0 : r.s, n: mag, d: 1n });
}
function _roundP(A, base, p, mode) {
    const scale = _fromInt(_ipow(BigInt(_alphabet(base).radix), p));
    return _divr(_roundInt(_mul(A, scale), mode), scale);
}

function _bisqrt(n) { if (n < 0n) throw new RangeError('sqrt of negative'); if (n < 2n) return n; let x = n, y = (x + 1n) / 2n; while (y < x) { x = y; y = (x + n / x) / 2n; } return x; }
function _biroot(n, k) {
    if (!Number.isInteger(k) || k < 1) throw new RangeError(`root degree must be a positive integer, got ${k}`); // k<1 => 1/k blows up to Infinity
    if (k === 1) return n;
    if (n < 0n) { if (k % 2 === 0) throw new RangeError('even root of negative'); return -_biroot(-n, k); }
    if (n < 2n) return n;
    const K = BigInt(k);
    let x = 1n << BigInt(Math.ceil((n.toString(2).length) / k) + 1);
    for (;;) { const y = ((K - 1n) * x + n / x ** (K - 1n)) / K; if (y >= x) break; x = y; }
    while (x ** K > n) x--;
    while ((x + 1n) ** K <= n) x++;
    return x;
}
function _modpow(b, e, m) { if (m === 1n) return 0n; b %= m; if (b < 0n) b += m; let r = 1n; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
function _egcd(a, b) { let or = a, r = b, os = 1n, s = 0n, ot = 0n, t = 1n; while (r !== 0n) { const q = or / r; [or, r] = [r, or - q * r]; [os, s] = [s, os - q * s]; [ot, t] = [t, ot - q * t]; } return { g: or, x: os, y: ot }; }
// Primality. The first 13 prime bases make Miller–Rabin deterministic below 3317044064679887385961981
// (the 12 bases 2..37 alone are fooled by 318665857834031151167461). Above that bound: Baillie–PSW —
// a strong base-2 test plus a strong Lucas test — which has no known counterexample.
const _MR_BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
const _MR_LIMIT = 3317044064679887385961981n;
function _strongProbable(n, a, d, r) {
    let x = _modpow(a, d, n);
    if (x === 1n || x === n - 1n) return true;
    for (let i = 1n; i < r; i++) { x = x * x % n; if (x === n - 1n) return true; }
    return false;
}
function _jacobi(a, n) {
    a %= n; if (a < 0n) a += n;
    let t = 1;
    while (a !== 0n) {
        while ((a & 1n) === 0n) { a >>= 1n; const m = n % 8n; if (m === 3n || m === 5n) t = -t; }
        [a, n] = [n, a];
        if (a % 4n === 3n && n % 4n === 3n) t = -t;
        a %= n;
    }
    return n === 1n ? t : 0;
}
/** Strong Lucas probable-prime test, Selfridge's parameters (P = 1). `n` is odd, > 41, not a square of a small prime. */
function _strongLucas(n) {
    const s0 = _bisqrt(n); if (s0 * s0 === n) return false;
    let D = 5n;
    for (;;) {
        const j = _jacobi(D, n);
        if (j === -1) break;
        if (j === 0 && (D < 0n ? -D : D) !== n) return false;
        D = D > 0n ? -(D + 2n) : -(D - 2n);
    }
    const Q = (1n - D) / 4n;
    const mod = (x) => { x %= n; return x < 0n ? x + n : x; };
    const half = (x) => (x & 1n) ? (x + n) >> 1n : x >> 1n;
    let d = n + 1n, s = 0; while ((d & 1n) === 0n) { d >>= 1n; s++; }
    let U = 1n, V = 1n, Qk = mod(Q);                       // k = 1: U1 = 1, V1 = P = 1
    const bits = d.toString(2);
    for (let i = 1; i < bits.length; i++) {
        U = mod(U * V); V = mod(V * V - 2n * Qk); Qk = mod(Qk * Qk);          // k → 2k
        if (bits[i] === '1') {                                                // 2k → 2k + 1
            const u = half(mod(U + V)), v = half(mod(D * U + V));
            U = u; V = v; Qk = mod(Qk * Q);
        }
    }
    if (U === 0n || V === 0n) return true;
    for (let r = 1; r < s; r++) { V = mod(V * V - 2n * Qk); Qk = mod(Qk * Qk); if (V === 0n) return true; }
    return false;
}
function _isprimeBI(n) {
    if (n < 2n) return false;
    for (const p of _MR_BASES) { if (n % p === 0n) return n === p; }
    let d = n - 1n, r = 0n; while ((d & 1n) === 0n) { d >>= 1n; r++; }
    if (n < _MR_LIMIT) return _MR_BASES.every((a) => _strongProbable(n, a, d, r));
    return _strongProbable(n, 2n, d, r) && _strongLucas(n);
}

/** Materialize an enumerable (Array|Set|Map|array-like|Set-like) to an array, then trim by offset. */
function _items(en, offset = 0) {
    let arr;
    if (Array.isArray(en)) arr = en.slice();
    else if (en instanceof Set) arr = [...en];
    else if (en instanceof Map) arr = [...en.values()];
    else if (en && typeof en.length === 'number') arr = Array.from(en);
    else if (en && typeof en.size === 'number' && typeof en[Symbol.iterator] === 'function') arr = [...en];
    else throw new TypeError('not an enumerable');
    if (offset > 0) arr = arr.slice(offset);
    else if (offset < 0) arr = arr.slice(0, Math.max(0, arr.length + offset));
    return arr;
}
function _vals(en, base, offset = 0) { return _items(en, offset).map((x) => _val(x, base)); }

function _esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// "System" probes for eq's tri-state: was a fraction / sign glyph WRITTEN? Value alone can't tell.
function _carriesfrac(x) {
    if (typeof x === 'string') return x.includes('.');
    if (typeof x === 'number') return !Number.isInteger(x);
    if (x && typeof x === 'object' && 'd' in x) return x.d !== 1n;
    return false;
}
function _carriessign(x) { return /^\s*-/.test(typeof x === 'string' ? x : String(x)); }

class numim {

    // ── REGEX GENERATION ──────────────────────────────────────────────────
    // The validator IS the grammar. Generate it once, cache it, and "a number" stops being a vibe.

    /** Build an anchored regex matching a canonical number in `base`. Acceptance defines the type. */
    static re(base = 10, options = {}) {
        // Grammar depends ONLY on (base, sign, float). Encode sign×float as an int 0..8 and index a per-base
        // slot — a hit on a number/string base allocates nothing (no per-call key string). Arrays: content-keyed.
        const si = options.sign === true ? 0 : options.sign === false ? 1 : 2;
        const fi = options.float === true ? 0 : options.float === false ? 1 : 2;
        const idx = si * 3 + fi;
        const isArr = typeof base === 'object';
        const cache = isArr ? _reCacheArr : _reCache;
        const bkey = isArr ? JSON.stringify(base) : base;    // primitive base IS its own key — no string built
        let slot = cache.get(bkey);
        if (slot === undefined) cache.set(bkey, slot = new Array(9));
        else if (slot[idx] !== undefined) return slot[idx];  // hot path: predicates land here, zero garbage
        const { radix, sets } = _alphabet(base);
        const grp = (a) => a.length === 1 ? _esc(a[0]) : '(?:' + a.map(_esc).join('|') + ')';
        const all = [], nz = [];
        for (let v = 0; v < radix; v++) { all.push(...sets[v]); if (v > 0) nz.push(...sets[v]); }
        const ALL = grp(all), NZ = grp(nz), ZERO = grp(sets[0]);
        const sign = si === 0 ? '-' : si === 1 ? '' : '-?';
        const int = '(?:' + ZERO + '|' + NZ + ALL + '*)';
        const frac = fi === 0 ? ('\\.' + ALL + '+') : fi === 1 ? '' : '(?:\\.' + ALL + '+)?';
        const compiled = new RegExp('^' + sign + int + frac + '$');
        slot[idx] = compiled;
        return compiled;
    }

    /** Integer-only validator. */
    static reint(base = 10) { return this.re(base, { float: false }); }

    /** Float-required validator (must carry a fractional part). */
    static refloat(base = 10) { return this.re(base, { float: true }); }

    // ── EQUALITY & ORDER ──────────────────────────────────────────────────
    // cmp is the primitive; eq/ne/ge/le are opinions about its output. Cross-base, no float math.

    /** Tri-state equality: 1 = equal value & same system, -1 = equal value diff system, 0 = unequal. */
    static eq(n1, n2, options = {}) {
        const base = options.base ?? 10;
        const A = _val(n1, base), B = _val(n2, base);
        if (_cmpr(_abs(A), _abs(B)) !== 0) return 0;
        // sign policy: null(default)=must match, true=both carry, false=ignore
        if (options.sign !== false && A.s !== B.s && !(A.s === 0 && B.s === 0)) return 0;
        // "System" is the WRITTEN form, not the value: "0.0" reduces to 0/1, so d==1 can't see the point
        // it was born with. Read fraction/sign off the source glyphs — that's the whole reason -1 exists.
        const aFrac = _carriesfrac(n1), bFrac = _carriesfrac(n2);
        const aSigned = _carriessign(n1), bSigned = _carriessign(n2);
        return (aFrac === bFrac && aSigned === bSigned) ? 1 : -1;
    }

    /** Inequality: true = provably different value. Its own question, not !eq. */
    static ne(n1, n2, options = {}) {
        const base = options.base ?? 10;
        return _cmpr(_val(n1, base), _val(n2, base)) !== 0;
    }

    /** Sign-aware three-way compare: -1 (<) | 0 (=) | 1 (>). Both sides read in the chosen base. */
    static cmp(n1, n2, options = {}) {
        const base = options.base ?? 10;
        return _cmpr(_val(n1, base), _val(n2, base));
    }

    /** n1 >= n2. */
    static ge(n1, n2, options = {}) { return this.cmp(n1, n2, options) >= 0; }

    /** n1 <= n2. */
    static le(n1, n2, options = {}) { return this.cmp(n1, n2, options) <= 0; }

    // ── BIT-WEIGHT ORDER ──────────────────────────────────────────────────
    // Compare by a SIGNED bit-count, not by value: magnitude = bits the integer part occupies,
    // sign of the metric = +1 if that count is a power of two else -1. The value's own sign is ignored.

    static _bwmetric(n, base) {
        const w = this.bw(this.trunc(n, { base }), { base });      // occupied bits of the integer part
        const isPow2 = w > 0 && (w & (w - 1)) === 0;
        return isPow2 ? w : -w;
    }
    /** Equal bit-weight? Two values can be far apart yet weigh the same. */
    static eqbw(n1, n2, options = {}) { return this.cmpbw(n1, n2, options) === 0; }
    /** Different bit-weight? */
    static nebw(n1, n2, options = {}) { return this.cmpbw(n1, n2, options) !== 0; }
    /** n1 >= n2 by bit-weight. */
    static gebw(n1, n2, options = {}) { return this.cmpbw(n1, n2, options) >= 0; }
    /** n1 <= n2 by bit-weight. */
    static lebw(n1, n2, options = {}) { return this.cmpbw(n1, n2, options) <= 0; }
    /** Three-way compare by the bit-weight metric. Orders by "how it packs", not "how big it is". */
    static cmpbw(n1, n2, options = {}) {
        const base = options.base ?? 10;
        const w1 = this._bwmetric(n1, base), w2 = this._bwmetric(n2, base);
        return w1 < w2 ? -1 : w1 > w2 ? 1 : 0;
    }

    // ── LAZY ARITHMETIC ───────────────────────────────────────────────────
    // Generators that yield one result digit per next(). Correctness first: they yield the digits of the
    // eager result (add/sub/mul LSD-first, div MSD-first). True streaming is a later optimization.

    static *_streamDigits(str, msdFirst) {
        const digits = str.replace('-', '').replace('.', '');   // every digit of the result — dropping the fraction is a lie
        const seq = msdFirst ? digits : [...digits].reverse().join('');
        for (const c of seq) yield c;
    }
    /** Lazy add: yield sum digits, least-significant first. */
    static *ladd(a, b, options = {}) { yield* this._streamDigits(this.add(a, b, options), false); }
    /** Lazy subtract. */
    static *lsub(a, b, options = {}) { yield* this._streamDigits(this.sub(a, b, options), false); }
    /** Lazy divide: yield quotient digits most-significant first. */
    static *ldiv(a, b, options = {}) { yield* this._streamDigits(this.div(a, b, options), true); }
    /** Lazy multiply. */
    static *lmul(a, b, options = {}) { yield* this._streamDigits(this.mul(a, b, options), false); }

    // ── IMMEDIATE ARITHMETIC ──────────────────────────────────────────────
    // Eager, full result. Exact past 2^53 and across bases — where `+ - * /` lie.

    /** Add across a base, eagerly. */
    static add(a, b, options = {}) { const base = options.base ?? 10; return _render(_add(_val(a, base), _val(b, base)), base, options); }
    /** Subtract across a base. */
    static sub(a, b, options = {}) { const base = options.base ?? 10; return _render(_sub(_val(a, base), _val(b, base)), base, options); }
    /** Multiply across a base. */
    static mul(a, b, options = {}) { const base = options.base ?? 10; return _render(_mul(_val(a, base), _val(b, base)), base, options); }
    /** Divide across a base. Non-terminating quotients stop at options.precision (default 20). */
    static div(a, b, options = {}) { const base = options.base ?? 10; return _render(_divr(_val(a, base), _val(b, base)), base, options); }

    /** Negate: flip the sign, canonically. Never "-0". */
    static neg(n, options = {}) { const base = options.base ?? 10; return _render(_neg(_val(n, base)), base, options); }
    /** Increment by one. */
    static inc(n, options = {}) { const base = options.base ?? 10; return _render(_add(_val(n, base), _fromInt(1n)), base, options); }
    /** Decrement by one. */
    static dec(n, options = {}) { const base = options.base ?? 10; return _render(_sub(_val(n, base), _fromInt(1n)), base, options); }

    /** Truncated remainder: sign follows the DIVIDEND (C `%`). */
    static rem(a, b, options = {}) { const base = options.base ?? 10; return _render(_divrem(_val(a, base), _val(b, base)).r, base, options); }
    /** Quotient AND remainder in one pass: { q, r } as strings. */
    static divrem(a, b, options = {}) {
        const base = options.base ?? 10;
        const { q, r } = _divrem(_val(a, base), _val(b, base));
        return { q: _render(q, base, options), r: _render(r, base, options) };
    }
    /** Euclidean modulo: result always in [0,|b|). */
    static mod(a, b, options = {}) {
        const base = options.base ?? 10;
        const B = _val(b, base);
        let t = _divrem(_val(a, base), B).r;
        if (t.s < 0) t = _add(t, _abs(B));
        return _render(t, base, options);
    }

    /** Power with a non-negative integer exponent (exponentiation by squaring, via exact BigInt powers). */
    static pow(a, k, options = {}) {
        const base = options.base ?? 10;
        const A = _val(a, base), K = Number(_int(_val(k, base)));
        if (K < 0) throw new RangeError('negative exponent — use div/precision');
        const KB = BigInt(K);
        const s = A.s === 0 ? (K === 0 ? 1 : 0) : (A.s < 0 && K % 2 === 1 ? -1 : 1);
        return _render(_reduce({ s: K === 0 ? 1 : s, n: A.n ** KB, d: A.d ** KB }), base, options);
    }
    /** Integer square root, floor(sqrt(n)), exact. */
    static isqrt(n, options = {}) { const base = options.base ?? 10; return _render(_fromInt(_bisqrt(_int(_val(n, base)))), base, options); }
    /** Integer k-th root, floor(n^(1/k)). */
    static root(n, k, options = {}) { const base = options.base ?? 10; return _render(_fromInt(_biroot(_int(_val(n, base)), Number(_int(_val(k, base))))), base, options); }
    /** Greatest common divisor (non-negative). */
    static gcd(a, b, options = {}) { const base = options.base ?? 10; return _render(_fromInt(_bigGcd(_int(_val(a, base)), _int(_val(b, base)))), base, options); }
    /** Least common multiple (divide before multiplying). */
    static lcm(a, b, options = {}) {
        const base = options.base ?? 10;
        const A = _int(_val(a, base)), B = _int(_val(b, base));
        if (A === 0n || B === 0n) return _render(_fromInt(0n), base, options);
        const g = _bigGcd(A, B), r = (A < 0n ? -A : A) / g * (B < 0n ? -B : B);
        return _render(_fromInt(r), base, options);
    }

    // ── MODULAR ARITHMETIC ────────────────────────────────────────────────
    // The crypto floor. Every op reduces mod m so registers stay bounded.

    /** (a*b) mod m, non-negative. */
    static mulmod(a, b, m, options = {}) {
        const base = options.base ?? 10;
        const M = _int(_val(m, base)); if (M === 0n) throw new RangeError('modulus 0');
        let r = (_int(_val(a, base)) * _int(_val(b, base))) % M; if (r < 0n) r += M < 0n ? -M : M;
        return _render(_fromInt(r), base, options);
    }
    /** Modular exponentiation base^k mod m — the RSA/DH primitive. NOT constant-time (side-channel; flag for secrets). */
    static powmod(a, k, m, options = {}) {
        const base = options.base ?? 10;
        return _render(_fromInt(_modpow(_int(_val(a, base)), _int(_val(k, base)), _int(_val(m, base)))), base, options);
    }
    /** Modular inverse via extended Euclid. Returns null when gcd(a,m) != 1 (no inverse). */
    static modinv(a, m, options = {}) {
        const base = options.base ?? 10;
        const M = _int(_val(m, base)); let A = _int(_val(a, base)) % M; if (A < 0n) A += M < 0n ? -M : M;
        const { g, x } = _egcd(A, M < 0n ? -M : M);
        if (g !== 1n) return null;
        const mm = M < 0n ? -M : M; let inv = ((x % mm) + mm) % mm;
        return _render(_fromInt(inv), base, options);
    }
    /** Probable-primality by deterministic Miller–Rabin (exact below ~3.3e24). */
    static isprime(n, options = {}) { const base = options.base ?? 10; return _isprimeBI(_int(_val(n, base))); }

    // ── ROUNDING ──────────────────────────────────────────────────────────
    // "Half" means base/2 — so ties only exist in even bases; in odd bases `mode` is inert.

    /** Round to `precision` fractional digits (default 0), tie-rule per `mode` (default half-up/away). */
    static round(n, options = {}) { const base = options.base ?? 10; return _render(_roundP(_val(n, base), base, options.precision ?? 0, options.mode ?? 'half-up'), base, options); }
    /** Floor: toward -inf. */
    static floor(n, options = {}) { const base = options.base ?? 10; return _render(_roundP(_val(n, base), base, options.precision ?? 0, 'floor'), base, options); }
    /** Ceil: toward +inf. */
    static ceil(n, options = {}) { const base = options.base ?? 10; return _render(_roundP(_val(n, base), base, options.precision ?? 0, 'ceil'), base, options); }
    /** Trunc: toward zero (pure slice). */
    static trunc(n, options = {}) { const base = options.base ?? 10; return _render(_roundP(_val(n, base), base, options.precision ?? 0, 'trunc'), base, options); }

    // ── BASE LOGIC & SHIFTS ───────────────────────────────────────────────
    // shl/shr are base-GENERIC (multiply/divide by base^k). and/or/xor/not are base-2 ideas on the magnitude.

    /** Shift left k places: multiply by base^k. */
    static shl(n, k, options = {}) { const base = options.base ?? 10; const K = Number(_int(_val(k, base))); return _render(_mul(_val(n, base), _fromInt(_ipow(BigInt(_alphabet(base).radix), K))), base, options); }
    /** Shift right k places: drop the k least-significant digits (toward zero). */
    static shr(n, k, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        const A = _reduce(_val(n, base)); if (A.d !== 1n) throw new RangeError('shr expects an integer');
        const K = Number(_int(_val(k, base)));
        return _render(_reduce({ s: A.s, n: A.n / _ipow(R, K), d: 1n }), base, options);
    }
    /** Bitwise AND on the magnitudes (base-2 semantics). */
    static and(a, b, options = {}) { const base = options.base ?? 10; return _render(_fromInt((_int(_abs(_val(a, base))) & _int(_abs(_val(b, base))))), base, options); }
    /** Bitwise OR. */
    static or(a, b, options = {}) { const base = options.base ?? 10; return _render(_fromInt((_int(_abs(_val(a, base))) | _int(_abs(_val(b, base))))), base, options); }
    /** Bitwise XOR. */
    static xor(a, b, options = {}) { const base = options.base ?? 10; return _render(_fromInt((_int(_abs(_val(a, base))) ^ _int(_abs(_val(b, base))))), base, options); }
    /** Bitwise NOT within a field width: (base^width - 1) - n. Width is mandatory — ~n is nonsense unbounded. */
    static not(n, width, options = {}) {
        if (width == null) throw new RangeError('not() requires a field width');
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        const W = Number(_int(_val(width, base)));
        const field = _ipow(R, W), m = _int(_abs(_val(n, base)));
        if (m >= field) throw new RangeError(`not(): value exceeds a ${W}-digit field in base ${Number(R)}`); // else the complement goes negative
        return _render(_fromInt(field - 1n - m), base, options);
    }

    // ── BIT METRICS ───────────────────────────────────────────────────────
    // Integer-only. Computed from the magnitude, never by casting to Number.

    /** Bit-width: bits needed to encode |n|. bw(0)=0. */
    static bw(n, options = {}) { const base = options.base ?? 10; const m = _int(_abs(_val(n, base))); return m === 0n ? 0 : m.toString(2).length; }
    /** Bit-ceil: smallest power of two >= bw(n). */
    static bc(n, options = {}) { const w = this.bw(n, options); if (w === 0) return 0; let p = 1; while (p < w) p <<= 1; return p; }
    /** Does n fit in a `width`-bit field? */
    static fits(n, width, options = {}) { const base = options.base ?? 10; return this.bw(n, options) <= Number(_int(_val(width, base))); }
    /** Count leading zeros of n in a `width`-bit field (default width = bw(n) => 0). `width` is read in-base. */
    static clz(n, width, options = {}) { const base = options.base ?? 10; const w = width == null ? this.bw(n, options) : Number(_int(_val(width, base))); return w - this.bw(n, options); }
    /** Count leading ones from the MSB of the `width`-bit view. `width` is read in-base. */
    static clo(n, width, options = {}) {
        const base = options.base ?? 10; const w = width == null ? this.bw(n, options) : Number(_int(_val(width, base)));
        let m = _int(_abs(_val(n, base))); const bits = m.toString(2).padStart(w, '0');
        let c = 0; for (const ch of bits) { if (ch === '1') c++; else break; } return c;
    }
    /** Count trailing zeros: how many times `base` divides n. */
    static ctz(n, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        let m = _int(_abs(_val(n, base))); if (m === 0n) return 0; let c = 0; while (m % R === 0n) { m /= R; c++; } return c;
    }
    /** Count trailing top-glyph (base-1) digits at the least-significant end. */
    static cto(n, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        let m = _int(_abs(_val(n, base))); let c = 0; while (m > 0n && m % R === R - 1n) { m /= R; c++; } return c;
    }
    /** Population count: set bits (base 2), or occurrences of options.digit (default: max glyph) in general. */
    static popcnt(n, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        let m = _int(_abs(_val(n, base)));
        const target = options.digit != null ? _int(_val(options.digit, base)) : R - 1n;
        if (base === 2 && options.digit == null) { let c = 0; while (m > 0n) { c += Number(m & 1n); m >>= 1n; } return c; }
        let c = 0; if (m === 0n) return target === 0n ? 1 : 0; while (m > 0n) { if (m % R === target) c++; m /= R; } return c;
    }

    // ── DIGIT SURGERY ─────────────────────────────────────────────────────
    // Operate on the digit sequence itself. Rotation/reversal resurrect zeros — we do NOT trim silently.

    /** Rotate the integer digit sequence by k (circular; negative k = rotate right). Leading zeros kept. */
    static rotdig(n, k, options = {}) {
        const base = options.base ?? 10; const { out } = _alphabet(base);
        const D = _bigToBase(_int(_abs(_val(n, base))), BigInt(out.length), out);
        const L = D.length; let kk = ((Number(_int(_val(k, base))) % L) + L) % L;
        return D.slice(kk) + D.slice(0, kk);
    }
    /** Mirror integer digits: 123 -> 321. Trims new leading zeros unless options.keepLeadingZeros. */
    static mirror(n, options = {}) {
        const base = options.base ?? 10; const { out } = _alphabet(base);
        const D = _bigToBase(_int(_abs(_val(n, base))), BigInt(out.length), out);
        let r = [...D].reverse().join('');
        if (!options.keepLeadingZeros) r = r.replace(new RegExp('^' + _esc(out[0]) + '+(?=.)'), '');
        return r;
    }
    /** Count digits of the integer part in `base`, without converting the whole string. */
    static digits(n, base = 10) { const R = BigInt(_alphabet(base).radix); let m = _int(_abs(_val(n, base))); if (m === 0n) return 1; let c = 0; while (m > 0n) { m /= R; c++; } return c; }
    /** Value (0..base-1) of the k-th integer digit. from: 'lsd' (default) | 'msd'. */
    static digitat(n, k, options = {}) {
        const base = options.base ?? 10; const { out, val } = _alphabet(base);
        const D = _bigToBase(_int(_abs(_val(n, base))), BigInt(out.length), out);
        const kk = Number(_int(_val(k, base)));
        const idx = (options.from === 'msd') ? kk : D.length - 1 - kk;
        if (idx < 0 || idx >= D.length) return 0;
        return val.get(D[idx]);
    }
    /** Replace the k-th integer digit (LSD-indexed) and re-canonicalize. */
    static setdigit(n, k, d, options = {}) {
        const base = options.base ?? 10; const { out, radix } = _alphabet(base);
        const dv = Number(_int(_val(d, base))); if (dv < 0 || dv >= radix) throw new RangeError('digit out of range');
        const A = _val(n, base); const D = _bigToBase(A.n / A.d, BigInt(radix), out).split('');
        const kk = Number(_int(_val(k, base))); const idx = D.length - 1 - kk;
        if (idx < 0 || idx >= D.length) throw new RangeError('digit position out of range');
        D[idx] = out[dv];
        const mag = _parseStr(D.join(''), base);
        return _render({ s: A.s === 0 && mag.n !== 0n ? 1 : A.s, n: mag.n, d: 1n }, base, options);
    }

    // ── FORMAT & PARSE ────────────────────────────────────────────────────
    // Presentation is not value. Parse is strict; getnum is the deliberately lenient sibling.

    /** Format for humans: grouping, fixed fraction, sign style. */
    static fmt(n, options = {}) {
        const base = options.base ?? 10;
        const parts = this.split(n, { base });
        let int = parts.int;
        if (options.fracDigits != null) parts.frac = this.round(parts.sign < 0 ? '-' + int + (parts.frac ? '.' + parts.frac : '') : int + (parts.frac ? '.' + parts.frac : ''), { base, precision: options.fracDigits }).split('.')[1] ?? '';
        if (options.group) {
            const sep = typeof options.group === 'string' ? options.group : ',';
            const gs = options.groupSize ?? 3;
            int = int.replace(new RegExp(`\\B(?=(.{${gs}})+(?!.))`, 'g'), sep);
        }
        let body = int + (options.fracDigits ? '.' + (parts.frac ?? '').padEnd(options.fracDigits, '0') : parts.frac ? '.' + parts.frac : '');
        const neg = parts.sign < 0;
        switch (options.signStyle) {
            case 'paren': return neg ? '(' + body + ')' : body;
            case 'always': return (neg ? '-' : '+') + body;
            case 'none': return body;
            default: return (neg ? '-' : '') + body;
        }
    }

    /** Scientific/engineering notation. The exponent is a power of `base`; marker must not be a glyph. */
    static sci(n, options = {}) {
        const base = options.base ?? 10; const { out } = _alphabet(base);
        const marker = options.marker ?? (base <= 14 ? 'e' : '^');
        const A = _reduce(_val(n, base));
        if (A.s === 0) return out[0];
        const sig = options.sigdigits ?? 6;
        // find exponent so mantissa in [1,base)
        const digitsStr = _render(_abs(A), base, { precision: sig + 4 });
        const clean = digitsStr.replace('.', '');
        let firstNonZero = 0; while (clean[firstNonZero] === out[0]) firstNonZero++;
        const pointPos = digitsStr.indexOf('.') === -1 ? digitsStr.length : digitsStr.indexOf('.');
        let exp = pointPos - firstNonZero - 1;
        if (options.eng) { const shift = ((exp % 3) + 3) % 3; exp -= shift; }
        const mant = _render(exp >= 0 ? _divr(_abs(A), _fromInt(_ipow(BigInt(out.length), exp))) : _mul(_abs(A), _fromInt(_ipow(BigInt(out.length), -exp))), base, { precision: sig });
        return (A.s < 0 ? '-' : '') + mant + marker + (exp >= 0 ? '+' : '-') + _bigToBase(BigInt(Math.abs(exp)), BigInt(out.length), out);
    }

    /** Strip cosmetic noise back to canonical form. */
    static trim(n, options = {}) { const base = options.base ?? 10; return _render(_val(n, base), base, { ...options, precision: options.precision ?? 1e6 }); }

    /** Split into structural parts. */
    static split(n, options = {}) {
        const base = options.base ?? 10;
        const A = _reduce(_val(n, base));
        const s = A.s < 0 ? -1 : 1;
        const str = _render(_abs(A), base, { precision: options.precision ?? DEFAULT_PRECISION });
        const [int, frac = ''] = str.split('.');
        return { sign: s, int, frac };
    }

    /** Parse the LEADING valid number off a string. Returns { value, end } | null. */
    static getnum(str, options = {}) {
        const base = options.base ?? 10; const { val } = _alphabet(base);
        let i = 0, started = 0;
        if (str[i] === '-' && options.sign !== false) i++; else if (str[i] === '+') i++;
        let sawDigit = false, sawPoint = false;
        for (; i < str.length; i++) {
            const c = str[i];
            if (c === '.' && options.float !== false && !sawPoint) { sawPoint = true; continue; }
            if (!val.has(c)) break;
            sawDigit = true;
        }
        if (!sawDigit) return null;
        const prefix = str.slice(started, i);
        let value = _val(prefix, base);
        if (options.max != null) {
            const M = _val(options.max, base);
            if (_cmpr(_abs(value), _abs(M)) > 0) {
                if (options.RUST_LIKE_RULE_IF_GREATER_THAN_MAX) return null;
                value = M;
            }
        }
        return { value: _render(value, base, options), end: i };
    }

    /** Parse a WHOLE string as a number; trailing junk fails. */
    static parsenum(str, options = {}) {
        const r = this.getnum(str, options);
        if (!r || r.end !== str.length) throw new SyntaxError('not a whole number');
        return r.value;
    }

    /** Parse a decimal string to BigInt. No base games, no float. */
    static parsebig(str) { if (!intre.test(String(str))) throw new SyntaxError('not a canonical decimal integer'); return BigInt(str); }

    /** Serialize a value into `base` (from options.from, default 10). Presentation layer over rebase. */
    static stringify(n, options = {}) { return this.rebase(n, { from: options.from ?? 10, to: options.base ?? 10, ...options }); }

    /** Convert a value from one base to another — the headline "any base". */
    static rebase(val, options = {}) {
        const from = options.from ?? 10, to = options.to ?? options.base ?? 10;
        const A = _reduce(_val(val, from));
        return _render(A, to, options);
    }

    // ── PREDICATES ────────────────────────────────────────────────────────
    // Every predicate is just re(base,options).test(str). One regex, one truth.

    /** Valid number (int or float, sign optional)? */
    static isnum(str, options = {}) { return this.re(options.base ?? 10, options).test(str); }
    /** Valid integer? */
    static isint(str, options = {}) { return this.reint(options.base ?? 10).test(str); }
    /** Valid float (carries a fractional part)? */
    static isfloat(str, options = {}) { return this.refloat(options.base ?? 10).test(str); }
    /** Base-16 validity. */
    static ishex(str, options = {}) { return this.re(16, options).test(str); }
    /** Base-10 validity. */
    static isdec(str, options = {}) { return this.re(10, options).test(str); }
    /** Base-8 validity. */
    static isoct(str, options = {}) { return this.re(8, options).test(str); }
    /** Base-2 validity. */
    static isbin(str, options = {}) { return this.re(2, options).test(str); }
    /** Even? (value parity — the base only changes the shortcut, not the truth). */
    static iseven(str, options = {}) { const v = _tryVal(str, options.base ?? 10); if (!v || v.d !== 1n) return false; return v.n % 2n === 0n; }
    /** Odd? */
    static isodd(str, options = {}) { const v = _tryVal(str, options.base ?? 10); if (!v || v.d !== 1n) return false; return v.n % 2n === 1n; }
    /** Is n an exact k-th power (k default 2)? */
    static ispow(n, k, options = {}) {
        const base = options.base ?? 10; const A = _val(n, base);
        if (A.d !== 1n) return false;
        const K = k == null ? 2 : Number(_int(_val(k, base)));
        const m = A.n; if (m === 0n || m === 1n) return true;
        const r = _biroot(m, K); return r ** BigInt(K) === m;
    }

    // ── AGGREGATES ────────────────────────────────────────────────────────
    // Over Array | Set | Map | array-like. cmp-based, base-aware, precision-safe (add/div, never float).

    /** Minimum over an enumerable. */
    static min(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base, options.offset ?? 0);
        if (!xs.length) return undefined; return _render(xs.reduce((a, b) => _cmpr(b, a) < 0 ? b : a), base, options);
    }
    /** Maximum over an enumerable. */
    static max(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base, options.offset ?? 0);
        if (!xs.length) return undefined; return _render(xs.reduce((a, b) => _cmpr(b, a) > 0 ? b : a), base, options);
    }
    /** Sum over an enumerable. */
    static sum(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base, options.offset ?? 0);
        return _render(xs.reduce(_add, _fromInt(0n)), base, options);
    }
    /** Product over an enumerable (short-circuits on a zero). */
    static prod(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base, options.offset ?? 0);
        let acc = _fromInt(1n); for (const x of xs) { if (x.s === 0) { acc = _fromInt(0n); break; } acc = _mul(acc, x); }
        return _render(acc, base, options);
    }
    /** Running totals — the integral to diff's derivative. */
    static cumsum(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base, options.offset ?? 0);
        const out = []; let acc = _fromInt(0n); for (const x of xs) { acc = _add(acc, x); out.push(_render(acc, base, options)); } return out;
    }
    /** Arithmetic mean; optionally de-dupe first. */
    static avg(enumerable, options = {}) {
        const base = options.base ?? 10; let xs = _vals(enumerable, base, options.offset ?? 0);
        if (options.unique) { const seen = new Set(); xs = xs.filter((x) => { const k = _render(x, base); if (seen.has(k)) return false; seen.add(k); return true; }); }
        if (!xs.length) return undefined;
        return _render(_divr(xs.reduce(_add, _fromInt(0n)), _fromInt(BigInt(xs.length))), base, options);
    }
    /** Median: middle by order. */
    static med(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base).sort(_cmpr);
        if (!xs.length) return undefined; const m = xs.length >> 1;
        return _render(xs.length % 2 ? xs[m] : _divr(_add(xs[m - 1], xs[m]), _fromInt(2n)), base, options);
    }
    /** Mode: the most frequent value (renamed from `mod`). Returns a value, or an array on ties. */
    static mode(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _items(enumerable);
        const count = new Map(), first = new Map();
        xs.forEach((x, i) => { const k = _render(_val(x, base), base); count.set(k, (count.get(k) ?? 0) + 1); if (!first.has(k)) first.set(k, i); });
        let best = 0; for (const c of count.values()) best = Math.max(best, c);
        const winners = [...count.entries()].filter(([, c]) => c === best).sort((a, b) => first.get(a[0]) - first.get(b[0])).map(([k]) => k);
        return options.all ? winners : winners[0];
    }
    /** Spread: max - min (NOT the sequence generator `iota`). */
    static range(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base);
        if (!xs.length) return undefined;
        const lo = xs.reduce((a, b) => _cmpr(b, a) < 0 ? b : a), hi = xs.reduce((a, b) => _cmpr(b, a) > 0 ? b : a);
        return _render(_sub(hi, lo), base, options);
    }
    /** Variance (population by default; options.sample for n-1). */
    static variance(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base);
        if (xs.length < 2) return _render(_fromInt(0n), base, options);
        const mean = _divr(xs.reduce(_add, _fromInt(0n)), _fromInt(BigInt(xs.length)));
        const ss = xs.reduce((a, x) => { const d = _sub(x, mean); return _add(a, _mul(d, d)); }, _fromInt(0n));
        return _render(_divr(ss, _fromInt(BigInt(xs.length - (options.sample ? 1 : 0)))), base, options);
    }
    /** Standard deviation = sqrt(variance) to options.precision. */
    static stdev(enumerable, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        const v = _val(this.variance(enumerable, { ...options, precision: undefined }), base);
        const p = options.precision ?? 12; const scale = _ipow(R, p);
        const k = (v.n * scale * scale) / v.d;         // (variance * base^{2p}) floored
        return _render(_divr(_fromInt(_bisqrt(k)), _fromInt(scale)), base, options);
    }
    /** Quantile at fractional rank q in [0,1] (linear interpolation). med === quantile(x,0.5). */
    static quantile(enumerable, q, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base).sort(_cmpr);
        if (!xs.length) return undefined;
        const Q = _val(q, base); if (_cmpr(Q, _fromInt(0n)) < 0 || _cmpr(Q, _fromInt(1n)) > 0) throw new RangeError('q out of [0,1]');
        const idx = _mul(Q, _fromInt(BigInt(xs.length - 1)));
        const lo = Number(_int(_roundInt(idx, 'floor'))); const frac = _sub(idx, _fromInt(BigInt(lo)));
        if (lo >= xs.length - 1) return _render(xs[xs.length - 1], base, options);
        return _render(_add(xs[lo], _mul(frac, _sub(xs[lo + 1], xs[lo]))), base, options);
    }
    /** Clamp n into [min,max]. */
    static clamp(n, max, options = {}) {
        const base = options.base ?? 10; const N = _val(n, base), MAX = _val(max, base);
        const MIN = options.min != null ? _val(options.min, base) : null;
        if (MIN && _cmpr(MIN, MAX) > 0) throw new RangeError('min > max');
        if (MIN && _cmpr(N, MIN) < 0) return _render(MIN, base, options);
        if (_cmpr(N, MAX) > 0) return _render(MAX, base, options);
        return _render(N, base, options);
    }
    /** Absolute value. */
    static abs(n, options = {}) { const base = options.base ?? 10; return _render(_abs(_val(n, base)), base, options); }
    /** Sign as -1 | 0 | 1 | NaN. */
    static sign(n, options = {}) { const v = _tryVal(n, options.base ?? 10); return v ? v.s : NaN; }
    /** Signed infinity: sign(n) * Infinity. */
    static infinity(n, options = {}) { return this.sign(n, options) * Infinity; }
    /** Quantize n to the nearest grid step. */
    static step(n, size, options = {}) {
        const base = options.base ?? 10; const origin = options.origin != null ? _val(options.origin, base) : _fromInt(0n);
        const N = _val(n, base), S = _val(size, base);
        const mode = options.rounding === 'floor' ? 'floor' : options.rounding === 'ceil' ? 'ceil' : 'half-up';
        const steps = _roundInt(_divr(_sub(N, origin), S), mode);
        return _render(_add(origin, _mul(steps, S)), base, options);
    }
    /** Pairwise differences — the discrete derivative. options.order for higher differences. */
    static diff(enumerable, options = {}) {
        const base = options.base ?? 10; let xs = _vals(enumerable, base);
        const order = options.order ?? 1;
        for (let o = 0; o < order; o++) { const out = []; for (let i = 1; i < xs.length; i++) out.push(_sub(xs[i], xs[i - 1])); xs = out; }
        return xs.map((x) => _render(x, base, options));
    }
    /** Normalize into [0,1] (min-max). hi==lo -> all "0". */
    static norm(enumerable, options = {}) {
        const base = options.base ?? 10; const xs = _vals(enumerable, base);
        if (!xs.length) return [];
        const lo = xs.reduce((a, b) => _cmpr(b, a) < 0 ? b : a), hi = xs.reduce((a, b) => _cmpr(b, a) > 0 ? b : a);
        const span = _sub(hi, lo);
        if (span.s === 0) return xs.map(() => _render(_fromInt(0n), base, options));
        return xs.map((x) => _render(_divr(_sub(x, lo), span), base, options));
    }
    /** Linear rescale from [inLo,inHi] to [outLo,outHi]. */
    static scale(n, options = {}) {
        const base = options.base ?? 10;
        const inLo = _val(options.inLo ?? 0, base), inHi = _val(options.inHi ?? 1, base);
        const outLo = _val(options.outLo ?? 0, base), outHi = _val(options.outHi ?? 1, base);
        const span = _sub(inHi, inLo); if (span.s === 0) throw new RangeError('inHi == inLo (undefined slope)');
        return _render(_add(outLo, _divr(_mul(_sub(_val(n, base), inLo), _sub(outHi, outLo)), span)), base, options);
    }

    // ── SEQUENCES & COMBINATORICS ─────────────────────────────────────────
    // Big-number witnesses: 21! and F(90) both overflow 2^53 — and we don't care.

    /** Generate [start, start+step, …) of length n, in `base`. */
    static iota(n, options = {}) {
        const base = options.base ?? 10; const N = Number(_int(_val(n, base)));
        let cur = options.start != null ? _val(options.start, base) : _fromInt(0n);
        const stepV = options.step != null ? _val(options.step, base) : _fromInt(1n);
        const out = []; for (let i = 0; i < N; i++) { out.push(_render(cur, base, options)); cur = _add(cur, stepV); } return out;
    }
    /** Factorial n!, exact. */
    static fact(n, options = {}) {
        const base = options.base ?? 10; const N = _int(_val(n, base));
        if (N < 0n) throw new RangeError('factorial of negative'); let r = 1n; for (let i = 2n; i <= N; i++) r *= i;
        return _render(_fromInt(r), base, options);
    }
    /** n-th Fibonacci via fast doubling — O(log n). */
    static fib(n, options = {}) {
        const base = options.base ?? 10; const N = _int(_val(n, base));
        const fd = (k) => { if (k === 0n) return [0n, 1n]; const [a, b] = fd(k >> 1n); const c = a * (2n * b - a); const d = a * a + b * b; return (k & 1n) ? [d, c + d] : [c, d]; };
        return _render(_fromInt(fd(N < 0n ? -N : N)[0]), base, options);
    }
    /** n choose k, exact (multiply-and-divide incrementally). */
    static choose(n, k, options = {}) {
        const base = options.base ?? 10; const N = _int(_val(n, base)); let K = _int(_val(k, base));
        if (K < 0n || K > N) return _render(_fromInt(0n), base, options);
        if (K > N - K) K = N - K; let r = 1n; for (let i = 1n; i <= K; i++) r = r * (N - K + i) / i;
        return _render(_fromInt(r), base, options);
    }
    /** Random canonical number in `base`. secure:true uses WebCrypto; else Math.random (flag for nonces!). */
    static random(options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        let wc = null;
        if (options.secure) {
            // Prefer the host's Web Crypto; the require() fallback is guarded because `require` doesn't exist under ESM.
            try { wc = ('crypto' in globalThis) ? globalThis.crypto : require('crypto').webcrypto; } catch { /* no CommonJS require here */ }
            if (!wc) throw new RangeError('random({secure}) needs Web Crypto — globalThis.crypto (Node >=20 or a browser)');
        }
        const rndByte = options.secure
            ? (() => { const b = new Uint8Array(1); wc.getRandomValues(b); return b[0]; })
            : (() => Math.floor(Math.random() * 256));
        if (options.max != null) {
            const M = _int(_val(options.max, base)); if (M <= 0n) throw new RangeError('max must be > 0');
            const bits = M.toString(2).length; let x;
            do { x = 0n; for (let i = 0; i < bits; i += 8) x = (x << 8n) | BigInt(rndByte()); x &= (1n << BigInt(bits)) - 1n; } while (x >= M);
            return _render(_fromInt(x), base, options);
        }
        const digits = options.digits ?? 8; let s = '';
        const { out } = _alphabet(base);
        for (let i = 0; i < digits; i++) { let d = rndByte() % Number(R); if (i === 0 && digits > 1) d = 1 + (rndByte() % (Number(R) - 1)); s += out[d]; }
        return s;
    }

    // ── CHECKSUMS ─────────────────────────────────────────────────────────
    // The validator family, extended from "well-formed" to "self-consistent". Base-aware.

    /** Sum of digit VALUES of the integer part in `base`. */
    static digitsum(n, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        let m = _int(_abs(_val(n, base))), s = 0; if (m === 0n) return 0; while (m > 0n) { s += Number(m % R); m /= R; } return s;
    }
    /** Digital root via the closed form 1 + (n-1) mod (base-1). */
    static droot(n, options = {}) {
        const base = options.base ?? 10; const R = BigInt(_alphabet(base).radix);
        const m = _int(_abs(_val(n, base))); if (m === 0n) return 0; return Number(1n + (m - 1n) % (R - 1n));
    }
}

// ── Base-10 fast paths ──────────────────────────────────────────────────────
// Hand-written equivalents of re(10, …). Use as an ORACLE: whatever re(10) accepts, these must too.
export const intre = /^\-{0,1}(0|[1-9][0-9]{0,})$/;
export const uintre = /^(0|[1-9][0-9]{0,})$/;
export const floatre = /^\-{0,1}(0|[1-9][0-9]{0,})(\.[0-9]{1,}){0,1}$/;
export const ufloatre = /^(0|[1-9][0-9]{0,})(\.[0-9]{1,}){0,1}$/;

export { numim };
