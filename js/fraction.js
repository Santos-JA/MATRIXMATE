(() => {
  'use strict';

  function gcdBig(a, b) {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b !== 0n) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a === 0n ? 1n : a;
  }

  function normalize(n, d = 1n) {
    if (typeof n !== 'bigint') n = BigInt(n);
    if (typeof d !== 'bigint') d = BigInt(d);
    if (d === 0n) {
      throw new Error('Division by zero in rational arithmetic.');
    }
    if (n === 0n) {
      return { n: 0n, d: 1n };
    }
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcdBig(n, d);
    return { n: n / g, d: d / g };
  }

  function fromNumber(val) {
    if (typeof val === 'object' && val !== null && 'n' in val && 'd' in val) {
      return normalize(val.n, val.d);
    }
    if (typeof val === 'bigint') {
      return normalize(val, 1n);
    }
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        throw new Error('Non-finite numeric value encountered.');
      }
      if (Math.abs(val) < 1e-15) return { n: 0n, d: 1n };
      if (Number.isInteger(val)) {
        if (Math.abs(val) <= Number.MAX_SAFE_INTEGER) {
          return normalize(BigInt(val), 1n);
        }
      }
      const str = String(val);
      return fromString(str);
    }
    if (typeof val === 'string') {
      return fromString(val);
    }
    throw new Error('Unsupported numeric input.');
  }

  function fromString(raw) {
    const s = String(raw).trim();
    if (!s) {
      throw new Error('Empty numeric input.');
    }
    // Support fraction string like "3/4" or "-5/8"
    const fracMatch = s.match(/^([+-]?)\s*(\d+)\s*\/\s*(\d+)$/);
    if (fracMatch) {
      const sign = fracMatch[1] === '-' ? -1n : 1n;
      const num = BigInt(fracMatch[2]) * sign;
      const den = BigInt(fracMatch[3]);
      return normalize(num, den);
    }
    // Support decimal or scientific notation
    const sciMatch = s.match(/^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/);
    if (sciMatch) {
      const sign = sciMatch[1] === '-' ? -1n : 1n;
      const intPart = sciMatch[2] || '0';
      const fracPart = sciMatch[3] || '';
      const expPart = sciMatch[4] ? parseInt(sciMatch[4], 10) : 0;
      const digits = BigInt(intPart + fracPart) * sign;
      const scale = expPart - fracPart.length;
      if (scale >= 0) {
        return normalize(digits * (10n ** BigInt(scale)), 1n);
      } else {
        return normalize(digits, 10n ** BigInt(-scale));
      }
    }
    const asNum = Number(s);
    if (!Number.isFinite(asNum)) {
      throw new Error(`Invalid number "${s}".`);
    }
    if (Math.abs(asNum) < 1e-15) return { n: 0n, d: 1n };
    if (Number.isInteger(asNum) && Math.abs(asNum) <= Number.MAX_SAFE_INTEGER) {
      return normalize(BigInt(asNum), 1n);
    }
    // Fallback rational approximation for binary float quirks (e.g. 0.1 + 0.2 -> 3/10)
    const roundedStr = Number(asNum.toPrecision(12)).toString();
    if (/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(roundedStr)) {
      return fromString(roundedStr);
    }
    return normalize(BigInt(Math.round(asNum * 1e9)), 1000000000n);
  }

  const ZERO = { n: 0n, d: 1n };
  const ONE = { n: 1n, d: 1n };

  function isZero(a) {
    return a.n === 0n;
  }

  function isOne(a) {
    return a.n === a.d;
  }

  function neg(a) {
    return a.n === 0n ? ZERO : { n: -a.n, d: a.d };
  }

  function abs(a) {
    return a.n < 0n ? { n: -a.n, d: a.d } : { n: a.n, d: a.d };
  }

  function add(a, b) {
    return normalize(a.n * b.d + b.n * a.d, a.d * b.d);
  }

  function sub(a, b) {
    return normalize(a.n * b.d - b.n * a.d, a.d * b.d);
  }

  function mul(a, b) {
    if (a.n === 0n || b.n === 0n) return ZERO;
    return normalize(a.n * b.n, a.d * b.d);
  }

  function div(a, b) {
    if (b.n === 0n) throw new Error('Division by zero.');
    if (a.n === 0n) return ZERO;
    return normalize(a.n * b.d, a.d * b.n);
  }

  function compareAbs(a, b) {
    // Compare |a| vs |b| using cross-multiplication: |a.n| * b.d vs |b.n| * a.d
    const lhs = abs(a).n * b.d;
    const rhs = abs(b).n * a.d;
    if (lhs > rhs) return 1;
    if (lhs < rhs) return -1;
    return 0;
  }

  function toNumber(a) {
    const val = Number(a.n) / Number(a.d);
    return Object.is(val, -0) ? 0 : val;
  }

  function toDecimalString(a, maxDecimals = 6) {
    if (a.n === 0n) return '0';
    const sign = a.n < 0n ? '-' : '';
    const num = abs(a).n;
    const den = a.d;
    if (den === 1n) return sign + num.toString();
    const intPart = num / den;
    let rem = num % den;
    if (rem === 0n) return sign + intPart.toString();
    let fracDigits = '';
    for (let i = 0; i < maxDecimals && rem !== 0n; i++) {
      rem *= 10n;
      fracDigits += (rem / den).toString();
      rem %= den;
    }
    fracDigits = fracDigits.replace(/0+$/, '');
    return fracDigits ? `${sign}${intPart.toString()}.${fracDigits}` : `${sign}${intPart.toString()}`;
  }

  function format(a, mode = 'fraction') {
    const q = fromNumber(a);
    if (q.n === 0n) return '0';
    if (mode === 'decimal') {
      return toDecimalString(q, 6);
    }
    if (q.d === 1n) {
      return q.n.toString();
    }
    return `${q.n.toString()}/${q.d.toString()}`;
  }

  function formatSigned(a, mode = 'fraction') {
    const q = fromNumber(a);
    const str = format(q, mode);
    if (q.n < 0n) {
      return `− ${str.slice(1)}`;
    }
    return `+ ${str}`;
  }

  function formatParen(a, mode = 'fraction') {
    const q = fromNumber(a);
    const str = format(q, mode);
    if (q.n < 0n || q.d !== 1n) {
      return `(${str.replace(/^-/, '−')})`;
    }
    return str;
  }

  function formatDisplay(a, mode = 'fraction') {
    const q = fromNumber(a);
    return format(q, mode).replace(/^-/, '−');
  }

  window.MatrixMateFrac = {
    ZERO,
    ONE,
    normalize,
    fromNumber,
    fromString,
    isZero,
    isOne,
    neg,
    abs,
    add,
    sub,
    mul,
    div,
    compareAbs,
    toNumber,
    toDecimalString,
    format,
    formatSigned,
    formatParen,
    formatDisplay
  };
})();
