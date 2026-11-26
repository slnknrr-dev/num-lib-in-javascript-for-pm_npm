/**
 * @fileoverview Known-answer tests — the spec's algorithm blocks, made falsifiable.
 *
 * The point of a "numbers as text, without lying" library is that you can PROVE it isn't lying.
 * So: integer ops are cross-checked against BigInt (the exact oracle), base conversions against
 * hand-known values, and the base-10 fast-path regexes against the generic `re(10)` grammar.
 * If a test here is green, the corresponding method is not a vibe.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { numim as N, intre, uintre, floatre, ufloatre } from '../src/num-im.js';

// BigInt oracle: whatever integer arithmetic claims, BigInt already knows the truth.
const bi = (a, op, b) => op(BigInt(a), BigInt(b)).toString();

describe('regex generation — the validator IS the grammar', () => {
    test('hex: canonical accepted, leading zeros rejected', () => {
        const hex = N.re(16);
        assert.ok(hex.test('-1a.f0'));
        assert.ok(hex.test('ff'));
        assert.ok(hex.test('FF'));           // case-set: a..f == A..F
        assert.ok(!hex.test('00f'));         // leading zero is a costume
        assert.ok(!hex.test('g'));           // not a hex digit
    });
    test('reint / refloat gate the fraction', () => {
        assert.ok(N.reint(10).test('42'));
        assert.ok(!N.reint(10).test('4.2'));
        assert.ok(N.refloat(10).test('4.2'));
        assert.ok(!N.refloat(10).test('42')); // float REQUIRED
    });
    test('sign / float knobs', () => {
        assert.ok(!N.re(2, { sign: false }).test('-1'));
        assert.ok(N.re(2, { sign: false }).test('101'));
        assert.ok(!N.re(2, { float: false }).test('1.0'));
    });
    test('custom alphabet with a case-set digit', () => {
        const re = N.re(['0', '1', ['a', 'A']]);
        assert.ok(re.test('1a1'));
        assert.ok(re.test('1A1'));
        assert.ok(!re.test('12'));
    });
    test('exported base-10 fast paths behave', () => {
        assert.ok(intre.test('-123') && intre.test('0'));
        assert.ok(!intre.test('007') && !intre.test('1.5'));
        assert.ok(!uintre.test('-1'));
        assert.ok(floatre.test('12.5') && floatre.test('12'));
        assert.ok(!ufloatre.test('-1.5'));
    });
    test('fast paths agree with the generic generator (oracle)', () => {
        for (const s of ['0', '7', '-7', '42', '-42', '007', '1.5', '-1.5', '1.', '.5', 'x', '', '-0']) {
            assert.equal(N.reint(10).test(s), intre.test(s), `int:${s}`);
            assert.equal(N.re(10).test(s), floatre.test(s), `float:${s}`);
        }
    });
});

describe('equality & order — cross-base, no float math', () => {
    test('cmp / ge / le, both operands read in the chosen base', () => {
        assert.equal(N.cmp('10', '9'), 1);
        assert.equal(N.cmp('9', '10'), -1);
        assert.equal(N.cmp('10', '10'), 0);
        assert.equal(N.cmp('ff', '255', { base: 16 }), -1);  // 0xff(255) < 0x255(597)
        assert.equal(N.cmp('a', 'b', { base: 16 }), -1);     // two hex numbers must compare, not throw
        assert.equal(N.cmp('a', 'a', { base: 16 }), 0);
        assert.ok(N.ge('10', '10') && N.ge('11', '10') && !N.ge('9', '10'));
        assert.ok(N.le('10', '10') && N.le('9', '10') && !N.le('11', '10'));
    });
    test('ne is provable difference', () => {
        assert.ok(N.ne('1', '2'));
        assert.ok(!N.ne('1', '1'));
    });
    test('eq tri-state: same value & system => 1, unequal => 0', () => {
        assert.equal(N.eq('5', '5'), 1);
        assert.equal(N.eq('5', '6'), 0);
        assert.equal(N.eq('1.5', '1.5'), 1);
    });
    test('eq tri-state: equal value, different system => -1', () => {
        // README's headline example: "0" and "0.0" are value-equal but system-different.
        assert.equal(N.eq('0', '0.0'), -1);
        assert.equal(N.eq('1', '1.0'), -1);
    });
});

describe('bit-weight order — packs, not size', () => {
    test('weight by occupied bits of the integer part', () => {
        // bw(255)=8 (power of two -> +8), bw(7)=3 (not pow2 -> -3)
        assert.ok(N.cmpbw('7', '255') < 0);       // -3 < +8
        assert.equal(N.cmpbw('255', '255'), 0);
        assert.ok(N.eqbw('255', '200'));          // both 8 bits, both pow2 metric
        assert.ok(N.nebw('7', '255'));
        assert.ok(N.gebw('255', '7') && N.lebw('7', '255'));
    });
});

describe('immediate arithmetic — where + - * / lie, and we do not', () => {
    test('exact past 2^53', () => {
        assert.equal(N.add('9007199254740992', '1'), '9007199254740993'); // 2^53 + 1
        assert.equal(N.add('9007199254740993', '9007199254740993'), '18014398509481986');
    });
    test('add/sub/mul/div cross-checked against BigInt', () => {
        const A = '123456789012345678901234567890', B = '98765432109876543210';
        assert.equal(N.add(A, B), bi(A, (x, y) => x + y, B));
        assert.equal(N.sub(A, B), bi(A, (x, y) => x - y, B));
        assert.equal(N.mul(A, B), bi(A, (x, y) => x * y, B));
    });
    test('div: terminating vs repeating (stops at precision)', () => {
        assert.equal(N.div('10', '4'), '2.5');
        assert.equal(N.div('1', '3'), '0.' + '3'.repeat(20));       // DEFAULT_PRECISION
        assert.equal(N.div('1', '4', { precision: 2 }), '0.25');
    });
    test('cross-base arithmetic', () => {
        assert.equal(N.add('ff', '1', { base: 16 }), '100');
        assert.equal(N.mul('a', 'a', { base: 16 }), '64');          // 10*10 = 0x64
        assert.equal(N.add('1', '1', { base: 2 }), '10');
    });
    test('neg / inc / dec, never -0', () => {
        assert.equal(N.neg('5'), '-5');
        assert.equal(N.neg('-5'), '5');
        assert.equal(N.neg('0'), '0');
        assert.equal(N.inc('9'), '10');
        assert.equal(N.dec('10'), '9');
    });
    test('rem (sign of dividend) vs mod (Euclidean [0,|b|))', () => {
        assert.equal(N.rem('7', '3'), '1');
        assert.equal(N.rem('-7', '3'), '-1');
        assert.equal(N.mod('-7', '3'), '2');
        assert.equal(N.mod('7', '-3'), '1');
        assert.deepEqual(N.divrem('17', '5'), { q: '3', r: '2' });
    });
    test('pow / isqrt / root', () => {
        assert.equal(N.pow('2', '64'), '18446744073709551616');
        assert.equal(N.pow('-2', '3'), '-8');
        assert.equal(N.pow('2', '0'), '1');
        assert.equal(N.pow('0', '0'), '1');
        assert.equal(N.isqrt('144'), '12');
        assert.equal(N.isqrt('145'), '12');
        assert.equal(N.isqrt('1000000000000000000000000000000'), '1000000000000000'); // (10^15)^2
        assert.equal(N.root('27', '3'), '3');
        assert.equal(N.root('16', '4'), '2');
        assert.equal(N.root('-27', '3'), '-3');
    });
    test('gcd / lcm', () => {
        assert.equal(N.gcd('48', '36'), '12');
        assert.equal(N.gcd('0', '5'), '5');
        assert.equal(N.lcm('4', '6'), '12');
        assert.equal(N.lcm('0', '5'), '0');
    });
    test('negative exponent is refused', () => {
        assert.throws(() => N.pow('2', '-1'));
    });
});

describe('modular arithmetic — the crypto floor', () => {
    const modpow = (b, e, m) => { b %= m; let r = 1n; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; };
    test('mulmod / powmod against BigInt', () => {
        assert.equal(N.mulmod('12345', '67890', '7'), ((12345n * 67890n) % 7n).toString());
        assert.equal(N.powmod('2', '10', '1000'), '24');
        assert.equal(N.powmod('2', '100', '1000000007'), modpow(2n, 100n, 1000000007n).toString());
    });
    test('modinv (and its absence)', () => {
        assert.equal(N.modinv('3', '11'), '4');    // 3*4 = 12 == 1 (mod 11)
        assert.equal(N.modinv('10', '17'), '12');
        assert.equal(N.modinv('4', '8'), null);    // gcd != 1
    });
    test('isprime: deterministic Miller-Rabin, incl. a Carmichael', () => {
        assert.ok(N.isprime('2') && N.isprime('97') && N.isprime('7919'));
        assert.ok(N.isprime('1000000007'));
        assert.ok(!N.isprime('1') && !N.isprime('0') && !N.isprime('100'));
        assert.ok(!N.isprime('561'));              // 3*11*17 — fools naive Fermat
    });
    test('isprime: strong pseudoprimes to the first 12 and 13 prime bases are composite', () => {
        assert.equal(N.isprime('3825123056546413051'), false);         // bases 2..23
        assert.equal(N.isprime('318665857834031151167461'), false);    // bases 2..37 — the old 12-base test said prime
        assert.equal(N.isprime('3317044064679887385961981'), false);   // bases 2..41 — handled by Baillie–PSW
    });
    test('isprime: Baillie–PSW above the deterministic bound, cross-checked with Mersenne numbers', () => {
        for (const p of [89n, 107n, 127n, 521n]) assert.equal(N.isprime(String(2n ** p - 1n)), true, `M${p}`);
        for (const p of [101n, 103n, 109n]) assert.equal(N.isprime(String(2n ** p - 1n)), false, `M${p}`);
        assert.equal(N.isprime(String((2n ** 61n - 1n) * (2n ** 89n - 1n))), false);
        assert.equal(N.isprime(String((2n ** 89n - 1n) ** 2n)), false);  // a square: the Lucas step rejects it
    });
    test('isprime: agrees with trial division below 20000', () => {
        const trial = (x) => { if (x < 2) return false; for (let d = 2; d * d <= x; d++) if (x % d === 0) return false; return true; };
        for (let x = 0; x < 20000; x++) assert.equal(N.isprime(String(x)), trial(x), String(x));
    });
});

describe('rounding — "half" means base/2', () => {
    test('round modes', () => {
        assert.equal(N.round('2.5'), '3');                             // half-up (away)
        assert.equal(N.round('2.4'), '2');
        assert.equal(N.round('2.5', { mode: 'half-even' }), '2');
        assert.equal(N.round('3.5', { mode: 'half-even' }), '4');
        assert.equal(N.round('3.14159', { precision: 2 }), '3.14');
    });
    test('floor / ceil / trunc, sign-aware', () => {
        assert.equal(N.floor('2.9'), '2');
        assert.equal(N.floor('-2.1'), '-3');
        assert.equal(N.ceil('2.1'), '3');
        assert.equal(N.ceil('-2.9'), '-2');
        assert.equal(N.trunc('-2.9'), '-2');
        assert.equal(N.trunc('2.9'), '2');
    });
});

describe('base logic & shifts', () => {
    test('shl / shr are base-generic (shift count is itself read in-base)', () => {
        assert.equal(N.shl('5', '3'), '5000');                 // *10^3
        assert.equal(N.shr('5000', '3'), '5');
        assert.equal(N.shl('1', '100', { base: 2 }), '10000'); // '100'(base2)=4 => *2^4
        assert.equal(N.shr('10000', '100', { base: 2 }), '1');
    });
    test('and / or / xor on magnitudes', () => {
        assert.equal(N.and('12', '10'), '8');   // 1100 & 1010
        assert.equal(N.or('12', '10'), '14');
        assert.equal(N.xor('12', '10'), '6');
        assert.equal(N.and('1100', '1010', { base: 2 }), '1000');
    });
    test('not needs a field width', () => {
        assert.equal(N.not('5', '2'), '94');                   // (10^2 - 1) - 5
        assert.equal(N.not('101', '100', { base: 2 }), '1010'); // width 4: 15 - 5
        assert.throws(() => N.not('5'));
    });
});

describe('bit metrics — from the magnitude, never via Number', () => {
    test('bw / bc / fits', () => {
        assert.equal(N.bw('0'), 0);
        assert.equal(N.bw('255'), 8);
        assert.equal(N.bw('256'), 9);
        assert.equal(N.bc('255'), 8);
        assert.equal(N.bc('256'), 16);
        assert.ok(N.fits('255', '8') && !N.fits('256', '8'));
    });
    test('clz / clo / ctz / cto', () => {
        assert.equal(N.clz('1', '8'), 7);
        assert.equal(N.clz('255', '8'), 0);
        assert.equal(N.clo('255', '8'), 8);
        assert.equal(N.clo('240', '8'), 4);
        assert.equal(N.ctz('1000', { base: 2 }), 3);   // trailing zeros of binary 1000
        assert.equal(N.ctz('100'), 2);
        assert.equal(N.cto('111', { base: 2 }), 3);
        assert.equal(N.cto('99'), 2);
    });
    test('popcnt', () => {
        assert.equal(N.popcnt('11111111', { base: 2 }), 8);
        assert.equal(N.popcnt('111', { base: 2 }), 3);
        assert.equal(N.popcnt('0', { base: 2 }), 0);
        assert.equal(N.popcnt('1010', { digit: 1 }), 2);
    });
});

describe('digit surgery — zeros are not silently trimmed', () => {
    test('rotdig circular, keeps leading zeros', () => {
        assert.equal(N.rotdig('12345', '1'), '23451');
        assert.equal(N.rotdig('12345', '-1'), '51234');
    });
    test('mirror trims new leading zeros unless told not to', () => {
        assert.equal(N.mirror('12345'), '54321');
        assert.equal(N.mirror('120'), '21');
        assert.equal(N.mirror('120', { keepLeadingZeros: true }), '021');
    });
    test('digits / digitat / setdigit', () => {
        assert.equal(N.digits('12345'), 5);
        assert.equal(N.digits('0'), 1);
        assert.equal(N.digitat('12345', '0'), 5);                 // LSD index 0 = last digit
        assert.equal(N.digitat('12345', '4'), 1);                 // LSD index 4 = first digit
        assert.equal(N.digitat('12345', '0', { from: 'msd' }), 1); // MSD index 0 = first digit
        assert.equal(N.setdigit('12345', '0', '9'), '12349');
        assert.equal(N.setdigit('12345', '4', '9'), '92345');
    });
});

describe('format & parse — presentation is not value', () => {
    test('split into structural parts', () => {
        assert.deepEqual(N.split('-3.14'), { sign: -1, int: '3', frac: '14' });
        assert.deepEqual(N.split('5'), { sign: 1, int: '5', frac: '' });
    });
    test('fmt: grouping and sign styles', () => {
        assert.equal(N.fmt('1234567', { group: true }), '1,234,567');
        assert.equal(N.fmt('1234.5', { group: true }), '1,234.5');
        assert.equal(N.fmt('-5', { signStyle: 'paren' }), '(5)');
        assert.equal(N.fmt('5', { signStyle: 'always' }), '+5');
        assert.equal(N.fmt('1234.5678', { fracDigits: 2 }), '1234.57');
        assert.equal(N.fmt('1234.5', { fracDigits: 3 }), '1234.500');
    });
    test('sci: exponent is a power of base', () => {
        assert.equal(N.sci('12345'), '1.2345e+4');
        assert.equal(N.sci('0.00123'), '1.23e-3');
        assert.equal(N.sci('-12345'), '-1.2345e+4');
        assert.equal(N.sci('0'), '0');
    });
    test('trim strips cosmetic noise', () => {
        assert.equal(N.trim('007'), '7');
        assert.equal(N.trim('1.50'), '1.5');
        assert.equal(N.trim('-0'), '0');
    });
    test('getnum / parsenum / parsebig', () => {
        assert.deepEqual(N.getnum('42abc'), { value: '42', end: 2 });
        assert.deepEqual(N.getnum('3.14xyz'), { value: '3.14', end: 4 });
        assert.equal(N.getnum('zzz'), null);
        assert.deepEqual(N.getnum('999', { max: '100' }), { value: '100', end: 3 });
        assert.equal(N.getnum('999', { max: '100', RUST_LIKE_RULE_IF_GREATER_THAN_MAX: true }), null);
        assert.equal(N.parsenum('3.14'), '3.14');
        assert.throws(() => N.parsenum('42abc'));
        assert.equal(N.parsebig('123'), 123n);
        assert.equal(N.parsebig('-5'), -5n);
        assert.throws(() => N.parsebig('007'));
    });
    test('rebase / stringify — the headline any-base', () => {
        assert.equal(N.rebase('255', { from: 10, to: 16 }), 'ff');
        assert.equal(N.rebase('ff', { from: 16, to: 10 }), '255');
        assert.equal(N.rebase('100', { from: 10, to: 2 }), '1100100');
        assert.equal(N.stringify('255', { base: 16 }), 'ff');
    });
});

describe('predicates — one regex, one truth', () => {
    test('type predicates', () => {
        assert.ok(N.isnum('12.5') && N.isint('12') && !N.isint('12.5'));
        assert.ok(N.isfloat('1.5') && !N.isfloat('1'));
        assert.ok(N.ishex('ff') && !N.ishex('gg'));
        assert.ok(N.isdec('42') && N.isbin('101') && !N.isbin('102'));
        assert.ok(N.isoct('17') && !N.isoct('18'));
    });
    test('parity and powers', () => {
        assert.ok(N.iseven('4') && !N.iseven('3'));
        assert.ok(N.isodd('3') && !N.isodd('4'));
        assert.ok(N.ispow('8', '3'));       // 2^3
        assert.ok(N.ispow('9'));            // default k=2
        assert.ok(!N.ispow('10'));
    });
});

describe('aggregates — cmp-based, precision-safe', () => {
    const xs = [3, 1, 4, 1, 5, 9, 2, 6];
    test('min/max/sum/prod/range', () => {
        assert.equal(N.min(xs), '1');
        assert.equal(N.max(xs), '9');
        assert.equal(N.sum([1, 2, 3, 4]), '10');
        assert.equal(N.prod([2, 3, 4]), '24');
        assert.equal(N.range([1, 5, 3]), '4');
        assert.equal(N.min([]), undefined);
    });
    test('avg / med / mode', () => {
        assert.equal(N.avg([1, 2, 3]), '2');
        assert.equal(N.avg([1, 1, 2, 3], { unique: true }), '2');
        assert.equal(N.med([1, 2, 3]), '2');
        assert.equal(N.med([1, 2, 3, 4]), '2.5');
        assert.equal(N.mode([1, 1, 2, 3, 3, 3]), '3');
        assert.deepEqual(N.mode([1, 1, 2, 2], { all: true }), ['1', '2']);
    });
    test('cumsum / diff', () => {
        assert.deepEqual(N.cumsum([1, 2, 3, 4]), ['1', '3', '6', '10']);
        assert.deepEqual(N.diff([1, 4, 9, 16]), ['3', '5', '7']);
        assert.deepEqual(N.diff([1, 4, 9, 16], { order: 2 }), ['2', '2']);
    });
    test('variance / stdev (population)', () => {
        const data = [2, 4, 4, 4, 5, 5, 7, 9];   // classic: variance 4, stdev 2
        assert.equal(N.variance(data), '4');
        assert.equal(N.stdev(data), '2');
    });
    test('quantile (median === q0.5)', () => {
        assert.equal(N.quantile([1, 2, 3, 4], '0.5'), '2.5');
        assert.equal(N.quantile([1, 2, 3, 4], '0'), '1');
        assert.equal(N.quantile([1, 2, 3, 4], '1'), '4');
    });
    test('clamp / abs / sign / infinity', () => {
        assert.equal(N.clamp('5', '10'), '5');
        assert.equal(N.clamp('15', '10'), '10');
        assert.equal(N.clamp('5', '10', { min: '8' }), '8');
        assert.equal(N.abs('-5'), '5');
        assert.equal(N.sign('-5'), -1);
        assert.equal(N.sign('0'), 0);
        assert.ok(Number.isNaN(N.sign('zzz')));
        assert.equal(N.infinity('3'), Infinity);
        assert.equal(N.infinity('-3'), -Infinity);
    });
    test('step / norm / scale', () => {
        assert.equal(N.step('7', '5'), '5');
        assert.equal(N.step('8', '5'), '10');
        assert.deepEqual(N.norm([0, 5, 10]), ['0', '0.5', '1']);
        assert.equal(N.scale('5', { inLo: 0, inHi: 10, outLo: 0, outHi: 100 }), '50');
    });
    test('works over Set and Map values', () => {
        assert.equal(N.sum(new Set([1, 2, 3])), '6');
        assert.equal(N.sum(new Map([['a', 1], ['b', 2]])), '3');
    });
});

describe('sequences & combinatorics — big-number witnesses', () => {
    test('iota', () => {
        assert.deepEqual(N.iota('5'), ['0', '1', '2', '3', '4']);
        assert.deepEqual(N.iota('3', { start: '1', step: '2' }), ['1', '3', '5']);
    });
    test('fact / fib / choose past 2^53', () => {
        assert.equal(N.fact('0'), '1');
        assert.equal(N.fact('20'), '2432902008176640000');
        let f = 1n; for (let i = 2n; i <= 25n; i++) f *= i;
        assert.equal(N.fact('25'), f.toString());          // 25! overflows 2^53 by miles
        assert.equal(N.fib('10'), '55');
        assert.equal(N.fib('90'), '2880067194370816120');
        assert.equal(N.choose('52', '5'), '2598960');
        assert.equal(N.choose('5', '0'), '1');
        assert.equal(N.choose('5', '6'), '0');
    });
    test('random: structural bounds hold', () => {
        for (let i = 0; i < 50; i++) {
            const r = N.random({ max: '100' });
            assert.ok(N.ge('99', r) && N.ge(r, '0'), `bound: ${r}`);
        }
        assert.equal(N.random({ base: 2, digits: 10 }).length, 10);
        assert.ok(N.isbin(N.random({ base: 2, digits: 12 })));
        assert.ok(typeof N.random({ secure: true, digits: 4 }) === 'string');
    });
});

describe('checksums — well-formed extended to self-consistent', () => {
    test('digitsum / droot', () => {
        assert.equal(N.digitsum('123'), 6);
        assert.equal(N.digitsum('0'), 0);
        assert.equal(N.droot('123'), 6);
        assert.equal(N.droot('99'), 9);
        assert.equal(N.droot('12345'), 6);
    });
});

describe('lazy arithmetic — one digit per next()', () => {
    test('generators reconstruct the eager result', () => {
        assert.equal([...N.ladd('12', '34')].reverse().join(''), '46');  // LSD-first
        assert.equal([...N.lsub('50', '8')].reverse().join(''), '42');
        assert.equal([...N.lmul('12', '12')].reverse().join(''), '144');
        assert.equal([...N.ldiv('100', '4')].join(''), '25');            // MSD-first
    });
    test('fractional results stream ALL their digits, not just the integer part', () => {
        assert.deepEqual([...N.ldiv('1', '2')], ['0', '5']);            // 0.5 -> 0,5 (MSD)
        assert.deepEqual([...N.lmul('1.5', '1.5')], ['5', '2', '2']);   // 2.25 -> reversed digits (LSD)
    });
});

describe('regression — bugs found while verifying', () => {
    test('precision:0 truncates to an integer, never a naked trailing point', () => {
        assert.equal(N.div('1', '3', { precision: 0 }), '0');   // was "0."
        assert.equal(N.div('7', '2', { precision: 0 }), '3');   // was "3."
        assert.equal(N.mul('0.5', '1', { precision: 0 }), '0');
        assert.ok(!N.add('2.9', '0', { precision: 0 }).includes('.'));
    });
    test('root() rejects a non-positive degree with a clear error', () => {
        assert.throws(() => N.root('27', '0'), /degree/);       // was cryptic "Infinity ... BigInt"
        assert.throws(() => N.root('27', '-2'), /degree/);
        assert.equal(N.root('27', '1'), '27');
    });
    test('not() refuses a value that overflows its field instead of going negative', () => {
        assert.throws(() => N.not('20', '1'), /field/);         // was "-11"
        assert.equal(N.not('9', '1'), '0');                     // 9 fits a 1-digit base-10 field
        assert.equal(N.not('5', '2'), '94');                    // still correct when it fits
    });
});

describe('custom base for counts & widths — same spec as re(), incl. glyph-sets', () => {
    const C = [['o', 'O'], ['l', 'L']];   // base 2: o/O = 0, l/L = 1

    test('fits / clz / clo read the width in the (custom) base', () => {
        // width 'lo' = binary 10 = 2 in C; asymmetry gone — was NaN/false before
        assert.equal(N.clz('l', 'lo', { base: C }), N.clz('1', '10', { base: 2 }));
        assert.equal(N.clz('l', 'lo', { base: C }), 1);
        assert.equal(N.fits('l', 'lo', { base: C }), true);      // bw(1)=1 <= 2
        assert.equal(N.fits('lll', 'lo', { base: C }), false);   // bw(7)=3 <= 2 ? no
        assert.equal(N.clo('lll', 'll', { base: C }), 3);        // width 'll'=3 => '111' => 3 leading ones
        assert.equal(N.clo('lll', 'lll', { base: C }), 0);       // width 7 => '0000111' => 0 leading ones
    });

    test('glyph-set aliases resolve in the width', () => {
        assert.equal(N.clz('L', 'LO', { base: C }), 1);          // uppercase aliases == 'lo'
        assert.equal(N.clz('l', 'LO', { base: C }), 1);          // mixed case
    });

    test('a numeric width is still decimal, regardless of base', () => {
        assert.equal(N.clz('1', 8, { base: 16 }), 7);            // the number 8 means 8, not 0x8-in-base
        assert.equal(N.fits('255', 8), true);
    });

    test('popcnt digit accepts a glyph in the base', () => {
        assert.equal(N.popcnt('fff', { base: 16, digit: 'f' }), 3);
        assert.equal(N.popcnt('fff', { base: 16, digit: 15 }), 3);   // a number still works
        assert.equal(N.popcnt('lll', { base: C, digit: 'l' }), 3);
        assert.equal(N.popcnt('lll', { base: C, digit: 'L' }), 3);   // glyph-set alias
    });

    test('a bad glyph for the base fails fast instead of silently NaN-ing', () => {
        assert.throws(() => N.clz('l', '9', { base: C }));       // '9' is not a glyph of C
    });
});

describe('re() — memoization, escaping, alphabet validation', () => {
    test('re/reint are cached by (base, sign, float) — compiled once, not per call', () => {
        assert.equal(N.re(16), N.re(16));                       // same object back
        assert.equal(N.reint(10), N.reint(10));
        assert.equal(N.re(['0', '1']), N.re(['0', '1']));       // custom alphabet cached by content
        assert.notEqual(N.re(16), N.re(16, { sign: true }));    // sign changes the grammar => new entry
        assert.notEqual(N.re(['0', '1']), N.re(['0', '2']));    // different alphabet => new entry
    });
    test('a number base and a string alphabet never collide in the cache', () => {
        assert.ok(N.re(10).test('5'));       // decimal accepts '5'
        assert.ok(!N.re('01').test('5'));    // binary alphabet {0,1} — '5' is not a glyph
    });
    test('glyphs with regex metacharacters are escaped', () => {
        assert.ok(N.re(['0', '1', '+', '*']).test('+*+'));
        assert.ok(N.re(['0', '1', '(', ')']).test('()'));
    });
    test('reserved and duplicate glyphs are rejected (fail-fast)', () => {
        assert.throws(() => N.re(['0', '-']), /reserved/);
        assert.throws(() => N.re(['0', '.']), /reserved/);
        assert.throws(() => N.re(['0', '1', '1']), /duplicate/);
        assert.throws(() => N.re([['a', 'A'], ['b', 'a']]), /duplicate/);   // 'a' reused across sets
    });
});
