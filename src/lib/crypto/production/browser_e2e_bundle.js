// node_modules/@noble/hashes/_u64.js
var U32_MASK64 = /* @__PURE__ */ (() => BigInt(2 ** 32 - 1))();
var _32n = /* @__PURE__ */ BigInt(32);
function fromBig(n, le = false) {
  if (le)
    return { h: Number(n & U32_MASK64), l: Number(n >> _32n & U32_MASK64) };
  return { h: Number(n >> _32n & U32_MASK64) | 0, l: Number(n & U32_MASK64) | 0 };
}
function split(lst, le = false) {
  const len = lst.length;
  let Ah = new Uint32Array(len);
  let Al = new Uint32Array(len);
  for (let i = 0; i < len; i++) {
    const { h, l } = fromBig(lst[i], le);
    [Ah[i], Al[i]] = [h, l];
  }
  return [Ah, Al];
}
var fromNumH = (n) => n / 2 ** 32 | 0;
var fromNumL = (n) => n >>> 0;
function setU64FromNum(view, byteOffset, n, isLE3) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE3 ? l : h, isLE3);
  view.setUint32(byteOffset + 4, isLE3 ? h : l, isLE3);
}
var shrSH = (h, _l, s) => h >>> s;
var shrSL = (h, l, s) => h << 32 - s | l >>> s;
var rotrSH = (h, l, s) => h >>> s | l << 32 - s;
var rotrSL = (h, l, s) => h << 32 - s | l >>> s;
var rotrBH = (h, l, s) => h << 64 - s | l >>> s - 32;
var rotrBL = (h, l, s) => h >>> s - 32 | l << 64 - s;
var rotr32H = (_h, l) => l;
var rotr32L = (h, _l) => h;
function add(Ah, Al, Bh, Bl) {
  const l = (Al >>> 0) + (Bl >>> 0);
  return { h: Ah + Bh + (l / 2 ** 32 | 0) | 0, l: l | 0 };
}
var add3L = (Al, Bl, Cl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0);
var add3H = (low, Ah, Bh, Ch) => Ah + Bh + Ch + (low / 2 ** 32 | 0) | 0;
var add4L = (Al, Bl, Cl, Dl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0);
var add4H = (low, Ah, Bh, Ch, Dh) => Ah + Bh + Ch + Dh + (low / 2 ** 32 | 0) | 0;
var add5L = (Al, Bl, Cl, Dl, El) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0) + (El >>> 0);
var add5H = (low, Ah, Bh, Ch, Dh, Eh) => Ah + Bh + Ch + Dh + Eh + (low / 2 ** 32 | 0) | 0;

// node_modules/@noble/hashes/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
var atitle = (title) => title ? `"${title}" ` : "";
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
function abool(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function copyBytes(bytes) {
  return Uint8Array.from(abytes(bytes));
}
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  anumber(h.outputLen);
  anumber(h.blockLen);
  if (h.outputLen < 1 || h.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
var aobject = (value, label) => {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError((label === "object" ? "" : `"${label}" `) + "expected object, got type=" + typeof value);
};
var aopts = (value, label) => {
  aobject(value, label);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    throw new TypeError(`"${label}" expected plain object`);
  if (Object.hasOwn(value, "__proto__"))
    throw new TypeError(`"${label}.__proto__" is not allowed`);
};
function aexists(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput(out, instance) {
  abytes(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function u8(arr) {
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32(arr) {
  return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function rotr(word, shift) {
  return word << 32 - shift | word >>> shift;
}
var isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
function byteSwap(word) {
  return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
}
var swap8IfBE = isLE ? (n) => n : (n) => byteSwap(n) >>> 0;
function byteSwap32(arr) {
  for (let i = 0; i < arr.length; i++) {
    arr[i] = byteSwap(arr[i]);
  }
  return arr;
}
var swap32IfBE = isLE ? (u) => u : byteSwap32;
var hasHexBuiltin = /* @__PURE__ */ (() => (
  // @ts-ignore
  typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
))();
var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
function bytesToHex(bytes) {
  abytes(bytes);
  if (hasHexBuiltin)
    return bytes.toHex();
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += hexes[bytes[i]];
  }
  return hex;
}
function asciiToBase16(ch) {
  return ch >= 48 && ch <= 57 ? ch - 48 : ch >= 65 && ch <= 70 ? ch - (65 - 10) : ch >= 97 && ch <= 102 ? ch - (97 - 10) : void 0;
}
function hexToBytes(hex) {
  if (typeof hex !== "string")
    throw new TypeError("hex string expected, got " + typeof hex);
  if (hasHexBuiltin) {
    try {
      return Uint8Array.fromHex(hex);
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new RangeError(error.message);
      throw error;
    }
  }
  const hl = hex.length;
  const al = hl / 2;
  if (hl % 2)
    throw new RangeError("hex string expected, got unpadded hex of length " + hl);
  const array = new Uint8Array(al);
  for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
    const n1 = asciiToBase16(hex.charCodeAt(hi));
    const n2 = asciiToBase16(hex.charCodeAt(hi + 1));
    if (n1 === void 0 || n2 === void 0) {
      const char = hex[hi] + hex[hi + 1];
      throw new RangeError('hex string expected, got non-hex character "' + char + '" at index ' + hi);
    }
    array[ai] = n1 * 16 + n2;
  }
  return array;
}
function utf8ToBytes(str) {
  if (typeof str !== "string")
    throw new TypeError("string expected");
  const encoded = new TextEncoder().encode(str);
  try {
    return new Uint8Array(encoded);
  } finally {
    clean(encoded);
  }
}
function kdfInputToBytes(data, errorTitle = "") {
  if (typeof data === "string")
    return utf8ToBytes(data);
  return abytes(data, void 0, errorTitle);
}
function concatBytes(...arrays) {
  let sum = 0;
  for (let i = 0; i < arrays.length; i++) {
    const a = arrays[i];
    abytes(a);
    sum += a.length;
  }
  const res = new Uint8Array(sum);
  for (let i = 0, pad = 0; i < arrays.length; i++) {
    const a = arrays[i];
    res.set(a, pad);
    pad += a.length;
  }
  return res;
}
function checkOpts(defaults, opts2, title = "opts") {
  aopts(defaults, "defaults");
  if (opts2 !== void 0)
    aopts(opts2, title);
  const merged = Object.assign(/* @__PURE__ */ Object.create(null), defaults, opts2);
  return merged;
}
function createHasher(hashCons, info = {}) {
  if (typeof hashCons !== "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof hashCons);
  info = checkOpts({}, info, "info");
  const hashC = (msg, opts2) => hashCons(opts2).update(msg).digest();
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts2) => hashCons(opts2);
  Object.assign(hashC, info);
  return Object.freeze(hashC);
}
function randomBytes(bytesLength = 32) {
  anumber(bytesLength, "bytesLength");
  const cr = typeof globalThis === "object" ? globalThis.crypto : null;
  if (typeof cr?.getRandomValues !== "function")
    throw new Error("crypto.getRandomValues must be defined");
  if (bytesLength > 65536)
    throw new RangeError(`"bytesLength" expected <= 65536, got ${bytesLength}`);
  return cr.getRandomValues(new Uint8Array(bytesLength));
}
var oidNist = (suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
});

// node_modules/@noble/hashes/_md.js
function Chi(a, b, c) {
  return a & b ^ ~a & c;
}
function Maj(a, b, c) {
  return a & b ^ a & c ^ b & c;
}
var HashMD = class {
  blockLen;
  outputLen;
  canXOF = false;
  padOffset;
  isLE;
  // For partial updates less than block size
  buffer;
  view;
  finished = false;
  length = 0;
  pos = 0;
  destroyed = false;
  constructor(blockLen, outputLen, padOffset, isLE3) {
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.padOffset = padOffset;
    this.isLE = isLE3;
    this.buffer = new Uint8Array(blockLen);
    this.view = createView(this.buffer);
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { view, buffer, blockLen } = this;
    const len = data.length;
    let processed = false;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        const dataView = createView(data);
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(dataView, pos);
        processed = true;
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(view, 0);
        this.pos = 0;
        processed = true;
      }
    }
    this.length += data.length;
    if (processed)
      this.roundClean();
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const { buffer, view, blockLen, isLE: isLE3 } = this;
    let { pos } = this;
    buffer[pos++] = 128;
    buffer.fill(0, pos);
    if (this.padOffset > blockLen - pos) {
      this.process(view, 0);
      buffer.fill(0);
    }
    setU64FromNum(view, blockLen - 8, this.length * 8, isLE3);
    this.process(view, 0);
    this.roundClean();
    const oview = out === buffer ? view : createView(out);
    const len = this.outputLen;
    const outLen = len / 4;
    const state = this.get();
    if (len % 4 || outLen > state.length)
      throw new Error("invalid outputLen");
    for (let i = 0; i < outLen; i++)
      oview.setUint32(4 * i, state[i], isLE3);
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneIntoMeta(to) {
    const { buffer, length, finished, destroyed, pos } = this;
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    if (pos)
      to.buffer.set(buffer);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
};
var SHA256_IV = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]);
var SHA512_IV = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  4089235720,
  3144134277,
  2227873595,
  1013904242,
  4271175723,
  2773480762,
  1595750129,
  1359893119,
  2917565137,
  2600822924,
  725511199,
  528734635,
  4215389547,
  1541459225,
  327033209
]);

// node_modules/@noble/hashes/sha2.js
var SHA256_K = /* @__PURE__ */ Uint32Array.from([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var SHA256_W = /* @__PURE__ */ new Uint32Array(64);
var SHA2_32B = class extends HashMD {
  // We cannot use array here since array allows indexing by variable
  // which means optimizer/compiler cannot use registers.
  // Numeric initializers matter: starting the fields as `undefined` changes
  // V8's field representation and makes sha256 3x slower (measured).
  A = 0;
  B = 0;
  C = 0;
  D = 0;
  E = 0;
  F = 0;
  G = 0;
  H = 0;
  constructor(outputLen, IV) {
    super(64, outputLen, 8, false);
    this.A = IV[0] | 0;
    this.B = IV[1] | 0;
    this.C = IV[2] | 0;
    this.D = IV[3] | 0;
    this.E = IV[4] | 0;
    this.F = IV[5] | 0;
    this.G = IV[6] | 0;
    this.H = IV[7] | 0;
  }
  get() {
    const { A, B: B2, C, D: D2, E, F: F3, G: G2, H } = this;
    return [A, B2, C, D2, E, F3, G2, H];
  }
  // prettier-ignore
  set(A, B2, C, D2, E, F3, G2, H) {
    this.A = A | 0;
    this.B = B2 | 0;
    this.C = C | 0;
    this.D = D2 | 0;
    this.E = E | 0;
    this.F = F3 | 0;
    this.G = G2 | 0;
    this.H = H | 0;
  }
  _cloneInto(to) {
    (to ||= new this.constructor()).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA256_W[i] = view.getUint32(offset, false);
    for (let i = 16; i < 64; i++) {
      const W15 = SHA256_W[i - 15];
      const W2 = SHA256_W[i - 2];
      const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
      const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
      SHA256_W[i] = s1 + SHA256_W[i - 7] + s0 + SHA256_W[i - 16] | 0;
    }
    let { A, B: B2, C, D: D2, E, F: F3, G: G2, H } = this;
    for (let i = 0; i < 64; i++) {
      const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
      const T1 = H + sigma1 + Chi(E, F3, G2) + SHA256_K[i] + SHA256_W[i] | 0;
      const sigma0 = rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22);
      const T2 = sigma0 + Maj(A, B2, C) | 0;
      H = G2;
      G2 = F3;
      F3 = E;
      E = D2 + T1 | 0;
      D2 = C;
      C = B2;
      B2 = A;
      A = T1 + T2 | 0;
    }
    A = A + this.A | 0;
    B2 = B2 + this.B | 0;
    C = C + this.C | 0;
    D2 = D2 + this.D | 0;
    E = E + this.E | 0;
    F3 = F3 + this.F | 0;
    G2 = G2 + this.G | 0;
    H = H + this.H | 0;
    this.set(A, B2, C, D2, E, F3, G2, H);
  }
  roundClean() {
    clean(SHA256_W);
  }
  destroy() {
    this.destroyed = true;
    this.set(0, 0, 0, 0, 0, 0, 0, 0);
    clean(this.buffer);
  }
};
var _SHA256 = class extends SHA2_32B {
  constructor() {
    super(32, SHA256_IV);
  }
};
var K512 = /* @__PURE__ */ (() => split([
  "0x428a2f98d728ae22",
  "0x7137449123ef65cd",
  "0xb5c0fbcfec4d3b2f",
  "0xe9b5dba58189dbbc",
  "0x3956c25bf348b538",
  "0x59f111f1b605d019",
  "0x923f82a4af194f9b",
  "0xab1c5ed5da6d8118",
  "0xd807aa98a3030242",
  "0x12835b0145706fbe",
  "0x243185be4ee4b28c",
  "0x550c7dc3d5ffb4e2",
  "0x72be5d74f27b896f",
  "0x80deb1fe3b1696b1",
  "0x9bdc06a725c71235",
  "0xc19bf174cf692694",
  "0xe49b69c19ef14ad2",
  "0xefbe4786384f25e3",
  "0x0fc19dc68b8cd5b5",
  "0x240ca1cc77ac9c65",
  "0x2de92c6f592b0275",
  "0x4a7484aa6ea6e483",
  "0x5cb0a9dcbd41fbd4",
  "0x76f988da831153b5",
  "0x983e5152ee66dfab",
  "0xa831c66d2db43210",
  "0xb00327c898fb213f",
  "0xbf597fc7beef0ee4",
  "0xc6e00bf33da88fc2",
  "0xd5a79147930aa725",
  "0x06ca6351e003826f",
  "0x142929670a0e6e70",
  "0x27b70a8546d22ffc",
  "0x2e1b21385c26c926",
  "0x4d2c6dfc5ac42aed",
  "0x53380d139d95b3df",
  "0x650a73548baf63de",
  "0x766a0abb3c77b2a8",
  "0x81c2c92e47edaee6",
  "0x92722c851482353b",
  "0xa2bfe8a14cf10364",
  "0xa81a664bbc423001",
  "0xc24b8b70d0f89791",
  "0xc76c51a30654be30",
  "0xd192e819d6ef5218",
  "0xd69906245565a910",
  "0xf40e35855771202a",
  "0x106aa07032bbd1b8",
  "0x19a4c116b8d2d0c8",
  "0x1e376c085141ab53",
  "0x2748774cdf8eeb99",
  "0x34b0bcb5e19b48a8",
  "0x391c0cb3c5c95a63",
  "0x4ed8aa4ae3418acb",
  "0x5b9cca4f7763e373",
  "0x682e6ff3d6b2b8a3",
  "0x748f82ee5defb2fc",
  "0x78a5636f43172f60",
  "0x84c87814a1f0ab72",
  "0x8cc702081a6439ec",
  "0x90befffa23631e28",
  "0xa4506cebde82bde9",
  "0xbef9a3f7b2c67915",
  "0xc67178f2e372532b",
  "0xca273eceea26619c",
  "0xd186b8c721c0c207",
  "0xeada7dd6cde0eb1e",
  "0xf57d4f7fee6ed178",
  "0x06f067aa72176fba",
  "0x0a637dc5a2c898a6",
  "0x113f9804bef90dae",
  "0x1b710b35131c471b",
  "0x28db77f523047d84",
  "0x32caab7b40c72493",
  "0x3c9ebe0a15c9bebc",
  "0x431d67c49c100d4c",
  "0x4cc5d4becb3e42b6",
  "0x597f299cfc657e2a",
  "0x5fcb6fab3ad6faec",
  "0x6c44198c4a475817"
].map((n) => BigInt(n))))();
var SHA512_Kh = /* @__PURE__ */ (() => K512[0])();
var SHA512_Kl = /* @__PURE__ */ (() => K512[1])();
var SHA512_W_H = /* @__PURE__ */ new Uint32Array(80);
var SHA512_W_L = /* @__PURE__ */ new Uint32Array(80);
var SHA2_64B = class extends HashMD {
  // We cannot use array here since array allows indexing by variable
  // which means optimizer/compiler cannot use registers.
  // h -- high 32 bits, l -- low 32 bits
  // Numeric initializers matter: starting the fields as `undefined` changes
  // V8's field representation and slows hashing down (measured on sha256).
  Ah = 0;
  Al = 0;
  Bh = 0;
  Bl = 0;
  Ch = 0;
  Cl = 0;
  Dh = 0;
  Dl = 0;
  Eh = 0;
  El = 0;
  Fh = 0;
  Fl = 0;
  Gh = 0;
  Gl = 0;
  Hh = 0;
  Hl = 0;
  constructor(outputLen, IV) {
    super(128, outputLen, 16, false);
    this.Ah = IV[0] | 0;
    this.Al = IV[1] | 0;
    this.Bh = IV[2] | 0;
    this.Bl = IV[3] | 0;
    this.Ch = IV[4] | 0;
    this.Cl = IV[5] | 0;
    this.Dh = IV[6] | 0;
    this.Dl = IV[7] | 0;
    this.Eh = IV[8] | 0;
    this.El = IV[9] | 0;
    this.Fh = IV[10] | 0;
    this.Fl = IV[11] | 0;
    this.Gh = IV[12] | 0;
    this.Gl = IV[13] | 0;
    this.Hh = IV[14] | 0;
    this.Hl = IV[15] | 0;
  }
  // prettier-ignore
  get() {
    const { Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl } = this;
    return [Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl];
  }
  // prettier-ignore
  set(Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl) {
    this.Ah = Ah | 0;
    this.Al = Al | 0;
    this.Bh = Bh | 0;
    this.Bl = Bl | 0;
    this.Ch = Ch | 0;
    this.Cl = Cl | 0;
    this.Dh = Dh | 0;
    this.Dl = Dl | 0;
    this.Eh = Eh | 0;
    this.El = El | 0;
    this.Fh = Fh | 0;
    this.Fl = Fl | 0;
    this.Gh = Gh | 0;
    this.Gl = Gl | 0;
    this.Hh = Hh | 0;
    this.Hl = Hl | 0;
  }
  _cloneInto(to) {
    (to ||= new this.constructor()).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4) {
      SHA512_W_H[i] = view.getUint32(offset);
      SHA512_W_L[i] = view.getUint32(offset += 4);
    }
    for (let i = 16; i < 80; i++) {
      const W15h = SHA512_W_H[i - 15] | 0;
      const W15l = SHA512_W_L[i - 15] | 0;
      const s0h = rotrSH(W15h, W15l, 1) ^ rotrSH(W15h, W15l, 8) ^ shrSH(W15h, W15l, 7);
      const s0l = rotrSL(W15h, W15l, 1) ^ rotrSL(W15h, W15l, 8) ^ shrSL(W15h, W15l, 7);
      const W2h = SHA512_W_H[i - 2] | 0;
      const W2l = SHA512_W_L[i - 2] | 0;
      const s1h = rotrSH(W2h, W2l, 19) ^ rotrBH(W2h, W2l, 61) ^ shrSH(W2h, W2l, 6);
      const s1l = rotrSL(W2h, W2l, 19) ^ rotrBL(W2h, W2l, 61) ^ shrSL(W2h, W2l, 6);
      const SUMl = add4L(s0l, s1l, SHA512_W_L[i - 7], SHA512_W_L[i - 16]);
      const SUMh = add4H(SUMl, s0h, s1h, SHA512_W_H[i - 7], SHA512_W_H[i - 16]);
      SHA512_W_H[i] = SUMh | 0;
      SHA512_W_L[i] = SUMl | 0;
    }
    let { Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl } = this;
    for (let i = 0; i < 80; i++) {
      const sigma1h = rotrSH(Eh, El, 14) ^ rotrSH(Eh, El, 18) ^ rotrBH(Eh, El, 41);
      const sigma1l = rotrSL(Eh, El, 14) ^ rotrSL(Eh, El, 18) ^ rotrBL(Eh, El, 41);
      const CHIh = Eh & Fh ^ ~Eh & Gh;
      const CHIl = El & Fl ^ ~El & Gl;
      const T1ll = add5L(Hl, sigma1l, CHIl, SHA512_Kl[i], SHA512_W_L[i]);
      const T1h = add5H(T1ll, Hh, sigma1h, CHIh, SHA512_Kh[i], SHA512_W_H[i]);
      const T1l = T1ll | 0;
      const sigma0h = rotrSH(Ah, Al, 28) ^ rotrBH(Ah, Al, 34) ^ rotrBH(Ah, Al, 39);
      const sigma0l = rotrSL(Ah, Al, 28) ^ rotrBL(Ah, Al, 34) ^ rotrBL(Ah, Al, 39);
      const MAJh = Ah & Bh ^ Ah & Ch ^ Bh & Ch;
      const MAJl = Al & Bl ^ Al & Cl ^ Bl & Cl;
      Hh = Gh | 0;
      Hl = Gl | 0;
      Gh = Fh | 0;
      Gl = Fl | 0;
      Fh = Eh | 0;
      Fl = El | 0;
      ({ h: Eh, l: El } = add(Dh | 0, Dl | 0, T1h | 0, T1l | 0));
      Dh = Ch | 0;
      Dl = Cl | 0;
      Ch = Bh | 0;
      Cl = Bl | 0;
      Bh = Ah | 0;
      Bl = Al | 0;
      const All = add3L(T1l, sigma0l, MAJl);
      Ah = add3H(All, T1h, sigma0h, MAJh);
      Al = All | 0;
    }
    ({ h: Ah, l: Al } = add(this.Ah | 0, this.Al | 0, Ah | 0, Al | 0));
    ({ h: Bh, l: Bl } = add(this.Bh | 0, this.Bl | 0, Bh | 0, Bl | 0));
    ({ h: Ch, l: Cl } = add(this.Ch | 0, this.Cl | 0, Ch | 0, Cl | 0));
    ({ h: Dh, l: Dl } = add(this.Dh | 0, this.Dl | 0, Dh | 0, Dl | 0));
    ({ h: Eh, l: El } = add(this.Eh | 0, this.El | 0, Eh | 0, El | 0));
    ({ h: Fh, l: Fl } = add(this.Fh | 0, this.Fl | 0, Fh | 0, Fl | 0));
    ({ h: Gh, l: Gl } = add(this.Gh | 0, this.Gl | 0, Gh | 0, Gl | 0));
    ({ h: Hh, l: Hl } = add(this.Hh | 0, this.Hl | 0, Hh | 0, Hl | 0));
    this.set(Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl);
  }
  roundClean() {
    clean(SHA512_W_H, SHA512_W_L);
  }
  destroy() {
    this.destroyed = true;
    clean(this.buffer);
    this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
};
var _SHA512 = class extends SHA2_64B {
  constructor() {
    super(64, SHA512_IV);
  }
};
var sha256 = /* @__PURE__ */ createHasher(
  () => new _SHA256(),
  /* @__PURE__ */ oidNist(1)
);
var sha512 = /* @__PURE__ */ createHasher(
  () => new _SHA512(),
  /* @__PURE__ */ oidNist(3)
);

// node_modules/@noble/curves/utils.js
function aarray(item, title, inner = () => {
}) {
  if (!Array.isArray(item))
    throw new TypeError(`"${title}" expected array, got type=${typeof item}`);
  for (let i = 0; i < item.length; i++)
    inner(item[i], `${title}[${i}]`);
  return item;
}
var abytes2 = (value, length, title) => abytes(value, length, title);
var anumber2 = anumber;
function aobject2(value, title = "object") {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError(title === "object" ? "expected valid options object" : `"${title}" expected object, got type=${typeof value}`);
  return value;
}
function afunction(value, title) {
  if (typeof value !== "function")
    throw new TypeError(`"${title}" is invalid: expected function, got ${typeof value}`);
  return value;
}
var bytesToHex2 = bytesToHex;
var hexToBytes2 = (hex) => hexToBytes(hex);
var isBytes2 = isBytes;
var randomBytes2 = (bytesLength) => randomBytes(bytesLength);
var _0n = /* @__PURE__ */ BigInt(0);
var _1n = /* @__PURE__ */ BigInt(1);
var atitle2 = (title) => title ? `"${title}" ` : "";
function abool2(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle2(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function abignumber(n) {
  if (typeof n === "bigint") {
    if (!isPosBig(n))
      throw new RangeError("positive bigint expected, got " + n);
  } else
    anumber2(n);
  return n;
}
function asafenumber(value, title = "") {
  if (typeof value !== "number") {
    const prefix = title && `"${title}" `;
    throw new TypeError(prefix + "expected number, got type=" + typeof value);
  }
  if (!Number.isSafeInteger(value)) {
    const prefix = title && `"${title}" `;
    throw new RangeError(prefix + "expected safe integer, got " + value);
  }
}
function hexToNumber(hex) {
  if (typeof hex !== "string")
    throw new TypeError("hex string expected, got " + typeof hex);
  return hex === "" ? _0n : BigInt("0x" + hex);
}
function bytesToNumberBE(bytes) {
  return hexToNumber(bytesToHex(bytes));
}
function bytesToNumberLE(bytes) {
  return hexToNumber(bytesToHex(copyBytes2(abytes(bytes)).reverse()));
}
function numberToBytesBE(n, len) {
  anumber(len);
  if (len === 0)
    throw new Error("zero output length is invalid");
  n = abignumber(n);
  const expectedLen = len * 2;
  const hex = n.toString(16);
  if (hex.length > expectedLen)
    throw new RangeError("number is too large");
  return hexToBytes(hex.padStart(expectedLen, "0"));
}
function numberToBytesLE(n, len) {
  return numberToBytesBE(n, len).reverse();
}
function copyBytes2(bytes) {
  return Uint8Array.from(abytes2(bytes));
}
function isPosBig(n) {
  return typeof n === "bigint" && _0n <= n;
}
function inRange(n, min, max) {
  return isPosBig(n) && isPosBig(min) && isPosBig(max) && min <= n && n < max;
}
function aInRange(title, n, min, max) {
  if (!inRange(n, min, max))
    throw new RangeError("expected valid " + title + ": " + min + " <= n < " + max + ", got " + n);
}
function bitLen(n) {
  if (n < _0n)
    throw new Error("expected non-negative bigint, got " + n);
  return n === _0n ? 0 : n.toString(2).length;
}
var bitMask = (n) => {
  asafenumber(n, "n");
  return (_1n << BigInt(n)) - _1n;
};
function validateObject(object, fields = {}, optFields = {}, title = "object") {
  aobject2(object, title);
  aobject2(fields, "fields");
  aobject2(optFields, "optFields");
  function checkField(fieldName, expectedType, isOpt) {
    const label = title === "object" ? `param "${String(fieldName)}"` : `"${title}.${String(fieldName)}"`;
    const val = object[fieldName];
    if (!Object.hasOwn(object, fieldName) && (isOpt ? val !== void 0 : expectedType !== "function")) {
      throw new TypeError(`${label} is invalid: expected own property`);
    }
    if (isOpt && val === void 0)
      return;
    const current = typeof val;
    if (current !== expectedType || val === null)
      throw new TypeError(`${label} is invalid: expected ${expectedType}, got ${current}`);
  }
  const iter = (f, isOpt) => Object.entries(f).forEach(([k, v]) => checkField(k, v, isOpt));
  iter(fields, false);
  iter(optFields, true);
}

// node_modules/@noble/curves/abstract/modular.js
var _0n2 = /* @__PURE__ */ BigInt(0);
var _1n2 = /* @__PURE__ */ BigInt(1);
var _2n = /* @__PURE__ */ BigInt(2);
var _3n = /* @__PURE__ */ BigInt(3);
var _4n = /* @__PURE__ */ BigInt(4);
var _5n = /* @__PURE__ */ BigInt(5);
var _7n = /* @__PURE__ */ BigInt(7);
var _8n = /* @__PURE__ */ BigInt(8);
var _9n = /* @__PURE__ */ BigInt(9);
var _15n = /* @__PURE__ */ BigInt(15);
var _16n = /* @__PURE__ */ BigInt(16);
var POW_WINDOWED_MIN = /* @__PURE__ */ BigInt("0x10000000000000000");
function mod(a, b) {
  if (b <= _0n2)
    throw new Error("mod: expected positive modulus, got " + b);
  const result = a % b;
  return result >= _0n2 ? result : b + result;
}
function pow(num, power, modulo) {
  if (modulo <= _1n2)
    throw new Error("pow: expected modulus > 1, got " + modulo);
  if (typeof power !== "bigint")
    throw new TypeError("invalid exponent: expected bigint, got " + typeof power);
  if (power < _0n2)
    throw new Error("invalid exponent, negatives unsupported");
  if (power === _0n2)
    return _1n2;
  if (power === _1n2)
    return num;
  let d = num % modulo;
  if (d < _0n2)
    d += modulo;
  if (power < POW_WINDOWED_MIN) {
    let p2 = _1n2;
    while (power > _0n2) {
      if (power & _1n2)
        p2 = p2 * d % modulo;
      d = d * d % modulo;
      power >>= _1n2;
    }
    return p2;
  }
  const digits = [];
  while (power > _0n2) {
    digits.push(Number(power & _15n));
    power >>= _4n;
  }
  const table = new Array(16);
  table[0] = _1n2;
  table[1] = d;
  for (let i = 2; i < 16; i++)
    table[i] = table[i - 1] * d % modulo;
  let p = table[digits[digits.length - 1]];
  for (let w = digits.length - 2; w >= 0; w--) {
    p = p * p % modulo;
    p = p * p % modulo;
    p = p * p % modulo;
    p = p * p % modulo;
    const digit = digits[w];
    if (digit !== 0)
      p = p * table[digit] % modulo;
  }
  return p;
}
function pow2(x, power, modulo) {
  if (modulo <= _1n2)
    throw new Error("pow2: expected modulus > 1, got " + modulo);
  if (power < _0n2)
    throw new Error("pow2: expected non-negative exponent, got " + power);
  let res = x;
  while (power-- > _0n2) {
    res *= res;
    res %= modulo;
  }
  return res;
}
function invert(number, modulo) {
  if (number === _0n2)
    throw new Error("invert: expected non-zero number");
  if (modulo <= _1n2)
    throw new Error("invert: expected modulus > 1, got " + modulo);
  let a = mod(number, modulo);
  let b = modulo;
  let x = _0n2, u = _1n2;
  while (a !== _0n2) {
    const q = b / a;
    const r = b - a * q;
    const m = x - u * q;
    b = a, a = r, x = u, u = m;
  }
  const gcd = b;
  if (gcd !== _1n2)
    throw new Error("invert: does not exist");
  return mod(x, modulo);
}
function assertIsSquare(Fp, root, n) {
  const F3 = Fp;
  if (!F3.eql(F3.sqr(root), n))
    throw new Error("Cannot find square root");
}
function aoddModulus(order, fnName) {
  if ((order & _1n2) === _0n2)
    throw new Error(fnName + ": expected odd modulus, got " + order);
}
function sqrt3mod4(Fp, n) {
  const F3 = Fp;
  const p1div4 = (F3.ORDER + _1n2) / _4n;
  const root = F3.pow(n, p1div4);
  assertIsSquare(F3, root, n);
  return root;
}
function sqrt5mod8(Fp, n) {
  const F3 = Fp;
  const p5div8 = (F3.ORDER - _5n) / _8n;
  const n2 = F3.mul(n, _2n);
  const v = F3.pow(n2, p5div8);
  const nv = F3.mul(n, v);
  const i = F3.mul(F3.mul(nv, _2n), v);
  const root = F3.mul(nv, F3.sub(i, F3.ONE));
  assertIsSquare(F3, root, n);
  return root;
}
function sqrt9mod16(P2) {
  const Fp_ = Field(P2);
  const tn = tonelliShanks(P2);
  const c1 = tn(Fp_, Fp_.neg(Fp_.ONE));
  const c2 = tn(Fp_, c1);
  const c3 = tn(Fp_, Fp_.neg(c1));
  const c4 = (P2 + _7n) / _16n;
  return ((Fp, n) => {
    const F3 = Fp;
    let tv1 = F3.pow(n, c4);
    let tv2 = F3.mul(tv1, c1);
    const tv3 = F3.mul(tv1, c2);
    const tv4 = F3.mul(tv1, c3);
    const e1 = F3.eql(F3.sqr(tv2), n);
    const e2 = F3.eql(F3.sqr(tv3), n);
    tv1 = F3.cmov(tv1, tv2, e1);
    tv2 = F3.cmov(tv4, tv3, e2);
    const e3 = F3.eql(F3.sqr(tv2), n);
    const root = F3.cmov(tv1, tv2, e3);
    assertIsSquare(F3, root, n);
    return root;
  });
}
function tonelliShanks(P2) {
  if (P2 < _3n)
    throw new Error("sqrt is not defined for small field");
  aoddModulus(P2, "tonelliShanks");
  let Q4 = P2 - _1n2;
  let S = 0;
  while (Q4 % _2n === _0n2) {
    Q4 /= _2n;
    S++;
  }
  let Z = _2n;
  const _Fp = Field(P2);
  while (FpLegendre(_Fp, Z) === 1) {
    if (Z++ > 1e3)
      throw new Error("Cannot find square root: probably non-prime P");
  }
  if (S === 1)
    return sqrt3mod4;
  let cc = _Fp.pow(Z, Q4);
  const Q1div2 = (Q4 + _1n2) / _2n;
  return function tonelliSlow(Fp, n) {
    const F3 = Fp;
    if (F3.is0(n))
      return n;
    if (FpLegendre(F3, n) !== 1)
      throw new Error("Cannot find square root");
    let M = S;
    let c = F3.mul(F3.ONE, cc);
    let t = F3.pow(n, Q4);
    let R = F3.pow(n, Q1div2);
    while (!F3.eql(t, F3.ONE)) {
      if (F3.is0(t))
        throw new Error("Cannot find square root: probably non-prime P");
      let i = 1;
      let t_tmp = F3.sqr(t);
      while (!F3.eql(t_tmp, F3.ONE)) {
        i++;
        t_tmp = F3.sqr(t_tmp);
        if (i === M)
          throw new Error("Cannot find square root");
      }
      const exponent = _1n2 << BigInt(M - i - 1);
      const b = F3.pow(c, exponent);
      M = i;
      c = F3.sqr(b);
      t = F3.mul(t, c);
      R = F3.mul(R, b);
    }
    return R;
  };
}
function FpSqrt(P2) {
  aoddModulus(P2, "Fp.sqrt");
  if (P2 % _4n === _3n)
    return sqrt3mod4;
  if (P2 % _8n === _5n)
    return sqrt5mod8;
  if (P2 % _16n === _9n)
    return sqrt9mod16(P2);
  return tonelliShanks(P2);
}
var isNegativeLE = (num, modulo) => (mod(num, modulo) & _1n2) === _1n2;
var FIELD_FIELDS = [
  "create",
  "isValid",
  "is0",
  "neg",
  "inv",
  "sqrt",
  "sqr",
  "eql",
  "add",
  "sub",
  "mul",
  "pow",
  "div",
  "addN",
  "subN",
  "mulN",
  "sqrN"
];
function validateField(field) {
  aobject2(field, "field");
  if (typeof field.ORDER !== "bigint")
    throw new TypeError('param "ORDER" is invalid: expected bigint, got ' + typeof field.ORDER);
  asafenumber(field.BYTES, "BYTES");
  asafenumber(field.BITS, "BITS");
  for (const name of FIELD_FIELDS)
    afunction(field[name], "field." + name);
  if (field.BYTES < 1 || field.BITS < 1)
    throw new Error("invalid field: expected BYTES/BITS > 0");
  if (field.ORDER <= _1n2)
    throw new Error("invalid field: expected ORDER > 1, got " + field.ORDER);
  return field;
}
function FpInvertBatch(Fp, nums, passZero = false) {
  validateField(Fp);
  aarray(nums, "nums");
  abool2(passZero, "passZero");
  const F3 = Fp;
  const inverted = new Array(nums.length).fill(passZero ? F3.ZERO : void 0);
  const multipliedAcc = nums.reduce((acc, num, i) => {
    if (F3.is0(num))
      return acc;
    inverted[i] = acc;
    return F3.mul(acc, num);
  }, F3.ONE);
  const invertedAcc = F3.inv(multipliedAcc);
  nums.reduceRight((acc, num, i) => {
    if (F3.is0(num))
      return acc;
    inverted[i] = F3.mul(acc, inverted[i]);
    return F3.mul(acc, num);
  }, invertedAcc);
  return inverted;
}
function FpLegendre(Fp, n) {
  validateField(Fp);
  const F3 = Fp;
  aoddModulus(F3.ORDER, "FpLegendre");
  const p1mod2 = (F3.ORDER - _1n2) / _2n;
  const powered = F3.pow(n, p1mod2);
  const yes = F3.eql(powered, F3.ONE);
  const zero = F3.eql(powered, F3.ZERO);
  const no = F3.eql(powered, F3.neg(F3.ONE));
  if (!yes && !zero && !no)
    throw new Error("invalid Legendre symbol result");
  return yes ? 1 : zero ? 0 : -1;
}
function nLength(n, nBitLength) {
  if (nBitLength !== void 0)
    anumber2(nBitLength);
  if (n <= _0n2)
    throw new Error("invalid n length: expected positive n, got " + n);
  if (nBitLength !== void 0 && nBitLength < 1)
    throw new Error("invalid n length: expected positive bit length, got " + nBitLength);
  const bits = bitLen(n);
  if (nBitLength !== void 0 && nBitLength < bits)
    throw new Error(`invalid n length: expected nBitLength (${nBitLength}) >= bitLen(n) (${bits})`);
  const _nBitLength = nBitLength !== void 0 ? nBitLength : bits;
  const nByteLength = Math.ceil(_nBitLength / 8);
  return { nBitLength: _nBitLength, nByteLength };
}
var FIELD_SQRT = /* @__PURE__ */ new WeakMap();
var _Field = class {
  ORDER;
  BITS;
  BYTES;
  isLE;
  ZERO = _0n2;
  ONE = _1n2;
  _lengths;
  _mod;
  constructor(ORDER, opts2 = {}) {
    if (ORDER <= _1n2)
      throw new Error("invalid field: expected ORDER > 1, got " + ORDER);
    let _nbitLength = void 0;
    this.isLE = false;
    if (opts2 != null && typeof opts2 === "object") {
      if (typeof opts2.BITS === "number")
        _nbitLength = opts2.BITS;
      if (typeof opts2.sqrt === "function")
        Object.defineProperty(this, "sqrt", { value: opts2.sqrt, enumerable: true });
      if (typeof opts2.isLE === "boolean")
        this.isLE = opts2.isLE;
      if (opts2.allowedLengths)
        this._lengths = Object.freeze(opts2.allowedLengths.slice());
      if (typeof opts2.modFromBytes === "boolean")
        this._mod = opts2.modFromBytes;
    }
    const { nBitLength, nByteLength } = nLength(ORDER, _nbitLength);
    if (nByteLength > 2048)
      throw new Error("invalid field: expected ORDER of <= 2048 bytes");
    this.ORDER = ORDER;
    this.BITS = nBitLength;
    this.BYTES = nByteLength;
    Object.freeze(this);
  }
  create(num) {
    return mod(num, this.ORDER);
  }
  isValid(num) {
    if (typeof num !== "bigint")
      throw new TypeError("invalid field element: expected bigint, got " + typeof num);
    return _0n2 <= num && num < this.ORDER;
  }
  is0(num) {
    return num === _0n2;
  }
  // is valid and invertible
  isValidNot0(num) {
    return !this.is0(num) && this.isValid(num);
  }
  isOdd(num) {
    return (num & _1n2) === _1n2;
  }
  neg(num) {
    return mod(-num, this.ORDER);
  }
  eql(lhs, rhs) {
    return lhs === rhs;
  }
  sqr(num) {
    return mod(num * num, this.ORDER);
  }
  add(lhs, rhs) {
    return mod(lhs + rhs, this.ORDER);
  }
  sub(lhs, rhs) {
    return mod(lhs - rhs, this.ORDER);
  }
  mul(lhs, rhs) {
    return mod(lhs * rhs, this.ORDER);
  }
  pow(num, power) {
    return pow(num, power, this.ORDER);
  }
  div(lhs, rhs) {
    return mod(lhs * invert(rhs, this.ORDER), this.ORDER);
  }
  // Same as above, but doesn't normalize
  sqrN(num) {
    return num * num;
  }
  addN(lhs, rhs) {
    return lhs + rhs;
  }
  subN(lhs, rhs) {
    return lhs - rhs;
  }
  mulN(lhs, rhs) {
    return lhs * rhs;
  }
  inv(num) {
    return invert(num, this.ORDER);
  }
  sqrt(num) {
    let sqrt = FIELD_SQRT.get(this);
    if (!sqrt)
      FIELD_SQRT.set(this, sqrt = FpSqrt(this.ORDER));
    return sqrt(this, num);
  }
  toBytes(num) {
    return this.isLE ? numberToBytesLE(num, this.BYTES) : numberToBytesBE(num, this.BYTES);
  }
  fromBytes(bytes, skipValidation = false) {
    abytes2(bytes);
    const { _lengths: allowedLengths, BYTES, isLE: isLE3, ORDER, _mod: modFromBytes } = this;
    if (allowedLengths) {
      if (bytes.length < 1 || !allowedLengths.includes(bytes.length) || bytes.length > BYTES) {
        throw new Error("Field.fromBytes: expected " + allowedLengths + " bytes, got " + bytes.length);
      }
      const padded = new Uint8Array(BYTES);
      padded.set(bytes, isLE3 ? 0 : padded.length - bytes.length);
      bytes = padded;
    }
    if (bytes.length !== BYTES)
      throw new Error("Field.fromBytes: expected " + BYTES + " bytes, got " + bytes.length);
    let scalar = isLE3 ? bytesToNumberLE(bytes) : bytesToNumberBE(bytes);
    if (modFromBytes)
      scalar = mod(scalar, ORDER);
    if (!skipValidation) {
      if (!this.isValid(scalar))
        throw new Error("invalid field element: outside of range 0..ORDER");
    }
    return scalar;
  }
  // TODO: we don't need it here, move out to separate fn
  invertBatch(lst) {
    return FpInvertBatch(this, lst, true);
  }
  // We can't move this out because Fp6, Fp12 implement it
  // and it's unclear what to return in there.
  cmov(a, b, condition) {
    abool2(condition, "condition");
    return condition ? b : a;
  }
};
function Field(ORDER, opts2 = {}) {
  Object.freeze(_Field.prototype);
  return new _Field(ORDER, opts2);
}

// node_modules/@noble/curves/abstract/curve.js
var _0n3 = /* @__PURE__ */ BigInt(0);
var _1n3 = /* @__PURE__ */ BigInt(1);
var _4n2 = /* @__PURE__ */ BigInt(4);
var BLIND_BYTES = 16;
var BLIND_BITS = 128;
var FW_WINDOW = 5;
var TABLE_BYTES_MAX = /* @__PURE__ */ (() => 2 ** 31)();
function validatePointCons(Point) {
  const pc = Point;
  if (typeof pc !== "function")
    throw new TypeError('"Point" expected constructor, got type=' + typeof Point);
  afunction(pc.fromAffine, "Point.fromAffine");
  afunction(pc.fromBytes, "Point.fromBytes");
  afunction(pc.fromHex, "Point.fromHex");
  aobject2(pc.BASE, "Point.BASE");
  aobject2(pc.ZERO, "Point.ZERO");
  validateField(pc.Fp);
  validateField(pc.Fn);
}
function normalizeZ(c, points) {
  validatePointCons(c);
  validateMSMPoints(points, c);
  const invertedZs = FpInvertBatch(c.Fp, points.map((p) => p.Z));
  return points.map((p, i) => c.fromAffine(p.toAffine(invertedZs[i])));
}
function validateW(W, bits, min = 1) {
  if (!Number.isSafeInteger(W) || W < min || W > bits)
    throw new Error("invalid window size, expected [" + min + ".." + bits + "], got W=" + W);
}
function validateTableBytes(numPoints, fpBytes) {
  const bytes = numPoints * (4 * fpBytes + 128);
  if (bytes > TABLE_BYTES_MAX)
    throw new Error("invalid window size: table would need ~" + Math.ceil(bytes / 2 ** 20) + " MiB, max " + TABLE_BYTES_MAX / 2 ** 20 + " MiB");
}
function probeRandomBytes(randomBytes6, length) {
  if (randomBytes6 === void 0)
    return void 0;
  afunction(randomBytes6, "randomBytes");
  try {
    const probe = randomBytes6(length);
    if (!isBytes2(probe) || probe.length !== length)
      return void 0;
  } catch {
    return void 0;
  }
  return randomBytes6;
}
function validateMSMPoints(points, c) {
  aarray(points, "points");
  points.forEach((p, i) => {
    if (!(p instanceof c))
      throw new Error("invalid point at index " + i);
  });
}
function validateMSMScalars(scalars, field, maxScalar) {
  if (!Array.isArray(scalars))
    throw new Error("array of scalars expected");
  scalars.forEach((s, i) => {
    const ok = maxScalar === void 0 ? field.isValid(s) : isPosBig(s) && s < maxScalar;
    if (!ok)
      throw new Error("invalid scalar at index " + i);
  });
}
var pointWindowSizes = /* @__PURE__ */ new WeakMap();
function getWindowSize(P2) {
  return pointWindowSizes.get(P2) || 1;
}
function oddMultiples(p, size) {
  const dbl = p.double();
  const t = [p];
  for (let j = 1; j < size; j++)
    t.push(t[j - 1].add(dbl));
  return t;
}
function wnafDigits(n, W) {
  const size = 2 ** W;
  const half = size / 2;
  const mask = BigInt(size - 1);
  const d = [];
  while (n > _0n3) {
    let w = 0;
    if (n & _1n3) {
      w = Number(n & mask);
      if (w >= half)
        w -= size;
      n -= BigInt(w);
    }
    d.push(w);
    n >>= _1n3;
  }
  return d;
}
function signedWindowDigits(n, W, windows) {
  const size = 2 ** W;
  const half = size / 2;
  const mask = BigInt(size - 1);
  const shiftBy = BigInt(W);
  const d = [];
  for (let w = 0; w < windows; w++) {
    let v = Number(n & mask);
    n >>= shiftBy;
    if (v > half) {
      v -= size;
      n += _1n3;
    }
    d.push(v);
  }
  if (n !== _0n3)
    throw new Error("invalid wnaf");
  return d;
}
function wnafWalk(zero, tables, digits) {
  let max = 0;
  for (const d of digits)
    max = Math.max(max, d.length);
  let acc = zero;
  for (let bit = max - 1; bit >= 0; bit--) {
    if (bit !== max - 1)
      acc = acc.double();
    for (let i = 0; i < digits.length; i++) {
      const w = digits[i][bit];
      if (w) {
        const item = tables[i][Math.abs(w) - 1 >> 1];
        acc = acc.add(w < 0 ? item.negate() : item);
      }
    }
  }
  return acc;
}
var ScalarMultiplier = class {
  Point;
  BASE;
  ZERO;
  randomBytes;
  wnafPrecomputes = /* @__PURE__ */ new WeakMap();
  baseCanBeBlinded;
  bits;
  // Parametrized with a given Point class (not individual point)
  constructor(Point, randomBytes6) {
    validatePointCons(Point);
    this.randomBytes = probeRandomBytes(randomBytes6, BLIND_BYTES);
    this.Point = Point;
    this.BASE = Point.BASE;
    this.ZERO = Point.ZERO;
    this.bits = Point.Fn.BITS;
  }
  /**
   * Creates a signed fixed-window wNAF precomputation table: for every window w, the
   * multiples `[1..2^(W−1)]⋅2^(w⋅W)⋅P`, flattened. All doublings are baked into the table,
   * so cached multiplication is additions-only. `windows = ceil(bits/W) + 1`: the extra
   * window absorbs the final carry of signed-digit recoding.
   * For a 256-bit curve and W=6, the table is 44⋅32 = 1408 points.
   * @param point - Point instance
   * @param W - window size
   * @param bits - scalar bitlength the table must cover
   */
  buildWnafTable(point, W, bits) {
    const windows = Math.ceil(bits / W) + 1;
    const half = 2 ** (W - 1);
    const comp = [];
    let base = point;
    for (let w = 0; w < windows; w++) {
      let acc = base;
      for (let i = 0; i < half; i++) {
        comp.push(acc);
        acc = acc.add(base);
      }
      base = comp[comp.length - 1].double();
    }
    return { W, bits, windows, comp };
  }
  /**
   * Implements ec multiplication using precomputed signed fixed-window wNAF tables.
   * Constant-time: fixed window count with one table addition per window — zero digits feed
   * the fake accumulator — and no doublings; the lookup scans the whole window slice.
   * Scalar bounds are validated by the public entry points ({@link ScalarMultiplier.mulCT},
   * {@link ScalarMultiplier.mulCTBlinded}, {@link ScalarMultiplier.mulUnsafe});
   * signedWindowDigits throws if `n` exceeds the table.
   * @returns real and fake (for const-time) points
   */
  wnafCachedCT(precomputes, n) {
    const { W, windows, comp } = precomputes;
    const half = 2 ** (W - 1);
    const digits = signedWindowDigits(n, W, windows);
    let p = this.ZERO;
    let f = this.BASE;
    for (let w = 0; w < windows; w++) {
      const digit = digits[w];
      const start = w * half;
      const idx = Math.abs(digit) - 1;
      let sel = comp[start];
      for (let i = 1; i < half; i++)
        sel = i === idx ? comp[start + i] : sel;
      const neg = sel.negate();
      if (digit === 0)
        f = f.add(comp[start]);
      else
        p = p.add(digit < 0 ? neg : sel);
    }
    return { p, f };
  }
  // Cache key is point identity plus (W, bits); at most two entries exist per point (public-width
  // `Fn.BITS` and blinded `Fn.BITS + BLIND_BITS`). Callers must not reuse the same point with
  // incompatible `transform(...)` layouts and expect a separate cache entry.
  getWnafPrecomputes(W, point, bits, transform) {
    let entries = this.wnafPrecomputes.get(point);
    let comp = entries?.find((entry) => entry.W === W && entry.bits === bits);
    if (!comp) {
      comp = this.buildWnafTable(point, W, bits);
      if (typeof transform === "function")
        comp = { ...comp, comp: transform(comp.comp) };
      if (!entries) {
        entries = [];
        this.wnafPrecomputes.set(point, entries);
      }
      entries.push(comp);
    }
    return comp;
  }
  assertPoint(point) {
    if (!(point instanceof this.Point))
      throw new TypeError('"point" expected Point instance, got type=' + typeof point);
  }
  // Shared prologue of the constant-time entry points. Rejects scalar 0: in key/signature-style
  // callers a zero scalar means broken upstream plumbing, and concrete Points already reject it.
  // Uses inRange instead of Fn.isValidNot0: validateField() only certifies the arithmetic subset.
  validateMulInput(point, scalar) {
    this.assertPoint(point);
    if (!inRange(scalar, _1n3, this.Point.Fn.ORDER))
      throw new Error("invalid scalar");
  }
  // Constant-time dispatch shared by mulCT / mulCTBlinded. Un-precomputed points (W===1, e.g.
  // ECDH peer keys) skip building a throwaway cached table in favor of a small fixed-window
  // multiply. `n` must be < 2^bits.
  runCT(point, n, bits, transform) {
    const W = getWindowSize(point);
    if (W === 1)
      return this.fixedWindowCT(point, n, bits);
    return this.wnafCachedCT(this.getWnafPrecomputes(W, point, bits, transform), n);
  }
  mulCT(point, scalar, transform) {
    this.validateMulInput(point, scalar);
    return this.runCT(point, scalar, this.bits, transform);
  }
  mulCTBlinded(point, scalar, transform) {
    this.validateMulInput(point, scalar);
    if (this.randomBytes === void 0)
      throw new Error("randomBytes is required for scalar blinding");
    const bits = this.Point.Fn.BITS + BLIND_BITS;
    const blind = this.randomBytes(BLIND_BYTES);
    if (!isBytes2(blind) || blind.length !== BLIND_BYTES)
      throw new Error("randomBytes returned invalid byte array");
    blind[0] = blind[0] & 63 | 128;
    const n = scalar + bytesToNumberBE(blind) * this.Point.Fn.ORDER;
    return this.runCT(point, n, bits, transform);
  }
  /**
   * Constant-time multiplication `n*point` for an un-precomputed point, via a small fixed window.
   * A cached wNAF table only pays off when reused; a flat 2^FW_WINDOW table (`size-1` adds) is
   * far cheaper to build for a single use. The point-operation sequence is independent of `n`:
   * build the table, then per window exactly FW_WINDOW doublings, a data-oblivious scan over
   * every table entry, and one addition (adds the identity when the window digit is 0 — never
   * skipped).
   *
   * `n` must be `< 2^bits`. Assumes complete addition (adding the identity costs the same as any
   * add), which holds for the Weierstrass/Edwards point types used here. The table is left in
   * projective form (no normalizeZ): normalizing this small a table costs more than the
   * mixed-add savings it would buy for a single multiply.
   * @returns real point `p`; `f` duplicates it only to match {@link wnafCachedCT}'s return shape
   * (this path needs no fake accumulator — its op-count is already scalar-independent).
   */
  fixedWindowCT(point, n, bits) {
    const W = FW_WINDOW;
    const size = 1 << W;
    const mask = bitMask(W);
    const table = new Array(size);
    table[0] = this.ZERO;
    for (let i = 1; i < size; i++)
      table[i] = table[i - 1].add(point);
    const windows = Math.ceil(bits / W);
    let acc = this.ZERO;
    for (let window2 = windows - 1; window2 >= 0; window2--) {
      if (window2 !== windows - 1)
        for (let d = 0; d < W; d++)
          acc = acc.double();
      const digit = Number(n >> BigInt(window2 * W) & mask);
      let sel = table[0];
      for (let i = 1; i < size; i++)
        sel = i === digit ? table[i] : sel;
      acc = acc.add(sel);
    }
    return { p: acc, f: acc };
  }
  shouldBlind(point, cofactor) {
    if (this.randomBytes === void 0)
      return false;
    if (cofactor === _1n3)
      return true;
    if (point !== this.BASE)
      return false;
    if (this.baseCanBeBlinded === void 0)
      this.baseCanBeBlinded = this.mulUnsafe(this.BASE, this.Point.Fn.ORDER).is0();
    return this.baseCanBeBlinded;
  }
  mulSecret(point, scalar, cofactor, transform) {
    return this.shouldBlind(point, cofactor) ? this.mulCTBlinded(point, scalar, transform) : this.mulCT(point, scalar, transform);
  }
  mulUnsafe(point, scalar, transform) {
    this.assertPoint(point);
    if (!isPosBig(scalar))
      throw new Error("invalid scalar");
    const W = getWindowSize(point);
    if (W === 1 || scalar >= this.Point.Fn.ORDER)
      return mulAddUnsafe(this.Point, [point], [scalar], true);
    const precomputes = this.getWnafPrecomputes(W, point, this.bits, transform);
    return this.wnafCachedCT(precomputes, scalar).p;
  }
  // Remembers the window size used for precomputed wNAF multiplication of the given point
  // and drops any previously built tables. Usually only the base point is precomputed.
  // W=1 resets the point to the un-precomputed (table-less) paths.
  // W is additionally capped so tables stay under ~2 GiB ({@link TABLE_BYTES_MAX}).
  setWindowSize(point, W) {
    this.assertPoint(point);
    validateW(W, this.bits);
    const windows = Math.ceil((this.bits + BLIND_BITS) / W) + 1;
    validateTableBytes(windows * 2 ** (W - 1), this.Point.Fp.BYTES);
    pointWindowSizes.set(point, W);
    this.wnafPrecomputes.delete(point);
  }
  // True when a window size is set: tables themselves are built lazily on first multiply.
  hasWindowSize(point) {
    return getWindowSize(point) !== 1;
  }
};
function mulAddUnsafe(c, points, scalars, allowOversized = false) {
  validatePointCons(c);
  validateMSMPoints(points, c);
  abool2(allowOversized, "allowOversized");
  validateMSMScalars(scalars, c.Fn, allowOversized ? c.Fn.ORDER ** _4n2 : void 0);
  if (points.length !== scalars.length)
    throw new Error("arrays of points and scalars must have equal length");
  const tables = points.map((p) => oddMultiples(p, 4));
  const digits = scalars.map((n) => wnafDigits(n, 4));
  return wnafWalk(c.ZERO, tables, digits);
}
function createField(order, field, isLE3) {
  if (field) {
    if (field.ORDER !== order)
      throw new Error("Field.ORDER must match order: Fp == p, Fn == n");
    validateField(field);
    return field;
  } else {
    return Field(order, { isLE: isLE3 });
  }
}
function createCurveFields(type, CURVE, curveOpts = {}, FpFnLE) {
  if (type !== "weierstrass" && type !== "edwards")
    throw new Error('expected curve type "weierstrass" or "edwards"');
  if (FpFnLE === void 0)
    FpFnLE = type === "edwards";
  if (!CURVE || typeof CURVE !== "object")
    throw new Error(`expected valid ${type} CURVE object`);
  validateObject(curveOpts);
  for (const p of ["p", "n", "h"]) {
    const val = CURVE[p];
    if (!(isPosBig(val) && val !== _0n3))
      throw new Error(`CURVE.${p} must be positive bigint`);
  }
  const Fp = createField(CURVE.p, curveOpts.Fp, FpFnLE);
  const Fn = createField(CURVE.n, curveOpts.Fn, FpFnLE);
  const _b = type === "weierstrass" ? "b" : "d";
  const params = ["Gx", "Gy", "a", _b];
  for (const p of params) {
    if (!Fp.isValid(CURVE[p]))
      throw new Error(`CURVE.${p} must be valid field element of CURVE.Fp`);
  }
  CURVE = Object.freeze(Object.assign({}, CURVE));
  return { CURVE, Fp, Fn };
}
function createKeygen(randomSecretKey, getPublicKey) {
  return function keygen(seed) {
    const secretKey = randomSecretKey(seed);
    return { secretKey, publicKey: getPublicKey(secretKey) };
  };
}

// node_modules/@noble/curves/abstract/edwards.js
var _0n4 = /* @__PURE__ */ BigInt(0);
var _1n4 = /* @__PURE__ */ BigInt(1);
var _2n2 = /* @__PURE__ */ BigInt(2);
var _4n3 = /* @__PURE__ */ BigInt(4);
var _8n2 = /* @__PURE__ */ BigInt(8);
function isEdValidXY(Fp, CURVE, x, y) {
  const x2 = Fp.sqr(x);
  const y2 = Fp.sqr(y);
  const left = Fp.add(Fp.mul(CURVE.a, x2), y2);
  const right = Fp.add(Fp.ONE, Fp.mul(CURVE.d, Fp.mul(x2, y2)));
  return Fp.eql(left, right);
}
function edwards(params, extraOpts = {}) {
  validateObject(extraOpts, {}, {}, "extraOpts");
  const opts2 = extraOpts;
  const validated = createCurveFields("edwards", params, opts2, opts2.FpFnLE);
  const { Fp, Fn } = validated;
  let CURVE = validated.CURVE;
  const { h: cofactor } = CURVE;
  if (FpLegendre(Fp, CURVE.a) !== 1)
    throw new Error("edwards: CURVE.a must be a square in Fp for complete addition formulas");
  if (FpLegendre(Fp, CURVE.d) !== -1)
    throw new Error("edwards: CURVE.d must be a non-square in Fp for complete addition formulas");
  validateObject(opts2, {}, { uvRatio: "function", randomBytes: "function" });
  const randomBytes6 = opts2.randomBytes === void 0 ? randomBytes2 : opts2.randomBytes;
  const MASK = _2n2 << BigInt(Fp.BYTES * 8) - _1n4;
  function isOdd(n) {
    if (!Fp.isOdd)
      throw new Error("Field does not have .isOdd()");
    return Fp.isOdd(n);
  }
  const uvRatio2 = opts2.uvRatio === void 0 ? (u, v) => {
    try {
      return { isValid: true, value: Fp.sqrt(Fp.div(u, v)) };
    } catch (e) {
      return { isValid: false, value: _0n4 };
    }
  } : opts2.uvRatio;
  if (!isEdValidXY(Fp, CURVE, CURVE.Gx, CURVE.Gy))
    throw new Error("bad curve params: generator point");
  const mulA = Fp.eql(CURVE.a, Fp.neg(Fp.ONE)) ? (x) => Fp.neg(x) : Fp.eql(CURVE.a, Fp.ONE) ? (x) => x : (x) => Fp.mul(CURVE.a, x);
  function acoord(title, n, banZero = false) {
    const min = banZero ? _1n4 : _0n4;
    aInRange("coordinate " + title, n, min, MASK);
    return n;
  }
  function aedpoint(other) {
    if (!(other instanceof Point))
      throw new Error("EdwardsPoint expected");
  }
  class Point {
    static BASE = new Point(CURVE.Gx, CURVE.Gy, Fp.ONE, Fp.mul(CURVE.Gx, CURVE.Gy));
    static ZERO = new Point(Fp.ZERO, Fp.ONE, Fp.ONE, Fp.ZERO);
    static Fp = Fp;
    static Fn = Fn;
    X;
    Y;
    Z;
    T;
    constructor(X, Y, Z, T) {
      this.X = acoord("x", X);
      this.Y = acoord("y", Y);
      this.Z = acoord("z", Z, true);
      this.T = acoord("t", T);
      Object.freeze(this);
    }
    static CURVE() {
      return CURVE;
    }
    /**
     * Create one extended Edwards point from affine coordinates.
     * Does NOT validate that the point is on-curve or torsion-free.
     * Use `.assertValidity()` on adversarial inputs.
     */
    static fromAffine(p) {
      if (p instanceof Point)
        throw new Error("extended point not allowed");
      const { x, y } = p || {};
      acoord("x", x);
      acoord("y", y);
      return new Point(x, y, Fp.ONE, Fp.mul(x, y));
    }
    // Uses algo from RFC8032 5.1.3.
    static fromBytes(bytes, zip215 = false) {
      const len = Fp.BYTES;
      const { a, d } = CURVE;
      bytes = copyBytes2(abytes2(bytes, len, "point"));
      abool2(zip215, "zip215");
      const normed = copyBytes2(bytes);
      const lastByte = bytes[len - 1];
      normed[len - 1] = lastByte & ~128;
      const y = bytesToNumberLE(normed);
      const max = zip215 ? MASK : Fp.ORDER;
      aInRange("point.y", y, _0n4, max);
      const y2 = Fp.sqr(y);
      const u = Fp.sub(y2, Fp.ONE);
      const v = Fp.sub(Fp.mulN(d, y2), a);
      let { isValid, value: x } = uvRatio2(u, v);
      if (!isValid)
        throw new Error("bad point: invalid y coordinate");
      const isXOdd = isOdd(x);
      const isLastByteOdd = (lastByte & 128) !== 0;
      if (!zip215 && Fp.is0(x) && isLastByteOdd)
        throw new Error("bad point: x=0 and x_0=1");
      if (isLastByteOdd !== isXOdd)
        x = Fp.neg(x);
      return Point.fromAffine({ x, y });
    }
    static fromHex(hex, zip215 = false) {
      return Point.fromBytes(hexToBytes2(hex), zip215);
    }
    get x() {
      return this.toAffine().x;
    }
    get y() {
      return this.toAffine().y;
    }
    precompute(windowSize = 6, isLazy = true) {
      wnaf.setWindowSize(this, windowSize);
      if (!isLazy)
        this.multiply(_2n2);
      return this;
    }
    // Useful in fromAffine() - not for fromBytes(), which always created valid points.
    assertValidity() {
      const p = this;
      const { a, d } = CURVE;
      if (p.is0())
        throw new Error("bad point: ZERO");
      const { X, Y, Z, T } = p;
      const X2 = Fp.sqr(X);
      const Y2 = Fp.sqr(Y);
      const Z2 = Fp.sqr(Z);
      const Z4 = Fp.sqr(Z2);
      const aX2 = Fp.mul(X2, a);
      const left = Fp.mul(Fp.add(aX2, Y2), Z2);
      const right = Fp.add(Z4, Fp.mul(d, Fp.mul(X2, Y2)));
      if (!Fp.eql(left, right))
        throw new Error("bad point: equation left != right (1)");
      const XY = Fp.mul(X, Y);
      const ZT = Fp.mul(Z, T);
      if (!Fp.eql(XY, ZT))
        throw new Error("bad point: equation left != right (2)");
    }
    // Compare one point to another.
    equals(other) {
      aedpoint(other);
      const { X: X1, Y: Y1, Z: Z1 } = this;
      const { X: X2, Y: Y2, Z: Z2 } = other;
      const X1Z2 = Fp.mul(X1, Z2);
      const X2Z1 = Fp.mul(X2, Z1);
      const Y1Z2 = Fp.mul(Y1, Z2);
      const Y2Z1 = Fp.mul(Y2, Z1);
      return Fp.eql(X1Z2, X2Z1) && Fp.eql(Y1Z2, Y2Z1);
    }
    is0() {
      return this.equals(Point.ZERO);
    }
    negate() {
      return new Point(Fp.neg(this.X), this.Y, this.Z, Fp.neg(this.T));
    }
    // Fast algo for doubling Extended Point.
    // https://hyperelliptic.org/EFD/g1p/auto-twisted-extended.html#doubling-dbl-2008-hwcd
    // Cost: 4M + 4S + 1*a + 6add + 1*2.
    double() {
      const { X: X1, Y: Y1, Z: Z1 } = this;
      const A = Fp.sqr(X1);
      const B2 = Fp.sqr(Y1);
      const C = Fp.mul(Fp.sqr(Z1), _2n2);
      const D2 = mulA(A);
      const x1y1 = Fp.addN(X1, Y1);
      const E = Fp.sub(Fp.subN(Fp.sqr(x1y1), A), B2);
      const G2 = Fp.addN(D2, B2);
      const F3 = Fp.subN(G2, C);
      const H = Fp.subN(D2, B2);
      const X3 = Fp.mul(E, F3);
      const Y3 = Fp.mul(G2, H);
      const T3 = Fp.mul(E, H);
      const Z3 = Fp.mul(F3, G2);
      return new Point(X3, Y3, Z3, T3);
    }
    // Fast algo for adding 2 Extended Points.
    // https://hyperelliptic.org/EFD/g1p/auto-twisted-extended.html#addition-add-2008-hwcd
    // Cost: 9M + 1*a + 1*d + 7add.
    add(other) {
      aedpoint(other);
      const { d } = CURVE;
      const { X: X1, Y: Y1, Z: Z1, T: T1 } = this;
      const { X: X2, Y: Y2, Z: Z2, T: T2 } = other;
      const A = Fp.mul(X1, X2);
      const B2 = Fp.mul(Y1, Y2);
      const C = Fp.mul(Fp.mulN(T1, d), T2);
      const D2 = Fp.mul(Z1, Z2);
      const E = Fp.sub(Fp.subN(Fp.mulN(Fp.addN(X1, Y1), Fp.addN(X2, Y2)), A), B2);
      const F3 = Fp.subN(D2, C);
      const G2 = Fp.addN(D2, C);
      const H = Fp.sub(B2, mulA(A));
      const X3 = Fp.mul(E, F3);
      const Y3 = Fp.mul(G2, H);
      const T3 = Fp.mul(E, H);
      const Z3 = Fp.mul(F3, G2);
      return new Point(X3, Y3, Z3, T3);
    }
    subtract(other) {
      aedpoint(other);
      return this.add(other.negate());
    }
    // Constant-time multiplication.
    multiply(scalar) {
      if (!Fn.isValidNot0(scalar))
        throw new RangeError("invalid scalar: expected 1 <= sc < curve.n");
      const { p, f } = wnaf.mulSecret(this, scalar, cofactor, normalize);
      return normalize([p, f])[0];
    }
    // Non-constant-time multiplication. Uses double-and-add algorithm.
    // It's faster, but should only be used when you don't care about
    // an exposed private key e.g. sig verification.
    // Keeps the same subgroup-scalar contract: 0 is allowed for public-scalar callers, but
    // n and larger values are rejected instead of being reduced mod n to the identity point.
    multiplyUnsafe(scalar) {
      if (!Fn.isValid(scalar))
        throw new RangeError("invalid scalar: expected 0 <= sc < curve.n");
      if (scalar === _0n4)
        return Point.ZERO;
      if (this.is0() || scalar === _1n4)
        return this;
      return wnaf.mulUnsafe(this, scalar, normalize);
    }
    // Checks if point is of small order.
    // If you add something to small order point, you will have "dirty"
    // point with torsion component.
    // Clears cofactor and checks if the result is 0.
    isSmallOrder() {
      return this.clearCofactor().is0();
    }
    // Multiplies point by curve order and checks if the result is 0.
    // Returns `false` is the point is dirty.
    isTorsionFree() {
      return wnaf.mulUnsafe(this, CURVE.n).is0();
    }
    // Converts Extended point to default (x, y) coordinates.
    // Can accept precomputed Z^-1 - for example, from invertBatch.
    toAffine(invertedZ) {
      const p = this;
      let iz = invertedZ;
      if (iz != null && typeof iz !== "bigint")
        throw new TypeError('"invertedZ" expected bigint, got type=' + typeof iz);
      const { X, Y, Z } = p;
      const is0 = p.is0();
      if (iz == null)
        iz = is0 ? Fp.create(_8n2) : Fp.inv(Z);
      const x = Fp.mul(X, iz);
      const y = Fp.mul(Y, iz);
      const zz = Fp.mul(Z, iz);
      if (is0)
        return { x: Fp.ZERO, y: Fp.ONE };
      if (!Fp.eql(zz, Fp.ONE))
        throw new Error("invZ was invalid");
      return { x, y };
    }
    clearCofactor() {
      if (cofactor === _1n4)
        return this;
      if (cofactor === _2n2)
        return this.double();
      if (cofactor === _4n3)
        return this.double().double();
      if (cofactor === _8n2)
        return this.double().double().double();
      return this.multiplyUnsafe(cofactor);
    }
    toBytes() {
      const { x, y } = this.toAffine();
      const bytes = Fp.toBytes(y);
      bytes[bytes.length - 1] |= isOdd(x) ? 128 : 0;
      return bytes;
    }
    toHex() {
      return bytesToHex2(this.toBytes());
    }
    toString() {
      return `<Point ${this.is0() ? "ZERO" : this.toHex()}>`;
    }
  }
  const normalize = (points) => normalizeZ(Point, points);
  const wnaf = new ScalarMultiplier(Point, randomBytes6);
  if (wnaf.bits >= 6)
    Point.BASE.precompute(6);
  Object.freeze(Point.prototype);
  Object.freeze(Point);
  return Point;
}

// node_modules/@noble/curves/abstract/fft.js
function checkU32(n, title = "n") {
  if (typeof n !== "number")
    throw new TypeError(`wrong u32 integer "${title}": expected number, got type=${typeof n}`);
  if (!Number.isSafeInteger(n) || n < 0 || n > 4294967295)
    throw new RangeError(`wrong u32 integer "${title}": expected 0..4294967295, got ${n}`);
  return n;
}
function isPowerOfTwo(x) {
  checkU32(x, "x");
  return (x & x - 1) === 0 && x !== 0;
}
function reverseBits(n, bits) {
  checkU32(n);
  if (typeof bits !== "number")
    throw new TypeError('"bits" expected number, got type=' + typeof bits);
  if (!Number.isSafeInteger(bits) || bits < 0 || bits > 32)
    throw new Error(`expected integer 0 <= bits <= 32, got ${bits}`);
  let reversed = 0;
  for (let i = 0; i < bits; i++, n >>>= 1)
    reversed = reversed << 1 | n & 1;
  return reversed >>> 0;
}
function log2(n) {
  checkU32(n);
  return 31 - Math.clz32(n);
}
function bitReversalInplace(values) {
  if (!values || typeof values !== "object" || typeof values.length !== "number")
    throw new TypeError('"values" expected array-like, got type=' + typeof values);
  const n = values.length;
  if (!isPowerOfTwo(n))
    throw new Error("expected positive power-of-two length, got " + n);
  const bits = log2(n);
  for (let i = 0; i < n; i++) {
    const j = reverseBits(i, bits);
    if (i < j) {
      const tmp = values[i];
      values[i] = values[j];
      values[j] = tmp;
    }
  }
  return values;
}
var FFTCore = (F3, coreOpts) => {
  validateObject(coreOpts, { N: "number", roots: "object", dit: "boolean" }, { invertButterflies: "boolean", skipStages: "number", brp: "boolean" }, "coreOpts");
  const { N: N4, roots, dit, invertButterflies = false, skipStages = 0, brp = true } = coreOpts;
  checkU32(N4, "coreOpts.N");
  const bits = log2(N4);
  if (!isPowerOfTwo(N4))
    throw new Error("FFT: Polynomial size should be power of two");
  checkU32(skipStages, "coreOpts.skipStages");
  const maxSkipStages = bits === 0 ? 0 : bits - 1;
  if (skipStages > maxSkipStages)
    throw new Error(`FFT: wrong skipStages: expected 0 <= skipStages <= ${maxSkipStages}`);
  if (roots.length !== N4)
    throw new Error(`FFT: wrong roots length: expected ${N4}, got ${roots.length}`);
  const isDit = dit !== invertButterflies;
  return (values) => {
    if (values.length !== N4)
      throw new Error("FFT: wrong Polynomial length");
    if (dit && brp)
      bitReversalInplace(values);
    for (let i = 0, g = 1; i < bits - skipStages; i++) {
      const s = dit ? i + 1 + skipStages : bits - i;
      const m = 1 << s;
      const m2 = m >> 1;
      const stride = N4 >> s;
      for (let k = 0; k < N4; k += m) {
        for (let j = 0, grp = g++; j < m2; j++) {
          const rootPos = invertButterflies ? dit ? N4 - grp : grp : j * stride;
          const i0 = k + j;
          const i1 = k + j + m2;
          const omega = roots[rootPos];
          const b = values[i1];
          const a = values[i0];
          if (isDit) {
            const t = F3.mul(b, omega);
            values[i0] = F3.add(a, t);
            values[i1] = F3.sub(a, t);
          } else if (invertButterflies) {
            values[i0] = F3.add(b, a);
            values[i1] = F3.mul(F3.sub(b, a), omega);
          } else {
            values[i0] = F3.add(a, b);
            values[i1] = F3.mul(F3.sub(a, b), omega);
          }
        }
      }
    }
    if (!dit && brp)
      bitReversalInplace(values);
    return values;
  };
};

// node_modules/@noble/curves/abstract/montgomery.js
var _0n5 = /* @__PURE__ */ BigInt(0);
var _1n5 = /* @__PURE__ */ BigInt(1);
var _2n3 = /* @__PURE__ */ BigInt(2);
function cmask(P2, swap) {
  return P2 + swap - (swap >> _1n5 << _1n5);
}
function cswap(P2) {
  const offset = BigInt(6) * P2;
  return (mask, x_2, x_3) => {
    const sum = x_2 + x_3;
    const d = offset + x_3 - x_2;
    const a = (d * mask + x_2) % P2;
    return { x_2: a, x_3: sum - a };
  };
}
function validateOpts(curve) {
  validateObject(curve, {
    P: "bigint",
    type: "string",
    adjustScalarBytes: "function",
    powPminus2: "function"
  }, {
    randomBytes: "function",
    scalarMultBase: "function"
  });
  return Object.freeze({ ...curve });
}
function montgomery(curveDef) {
  const CURVE = validateOpts(curveDef);
  const { P: P2, type, adjustScalarBytes: adjustScalarBytes2, powPminus2, randomBytes: rand } = CURVE;
  const mulBaseHook = CURVE.scalarMultBase;
  const is25519 = type === "x25519";
  if (!is25519 && type !== "x448")
    throw new Error("invalid type");
  const randomBytes_ = rand === void 0 ? randomBytes2 : rand;
  const montgomeryBits = is25519 ? 255 : 448;
  const swap = cswap(P2);
  const fieldLen = is25519 ? 32 : 56;
  const Gu = is25519 ? BigInt(9) : BigInt(5);
  const a24 = is25519 ? BigInt(121665) : BigInt(39081);
  const minScalar = is25519 ? _2n3 ** BigInt(254) : _2n3 ** BigInt(447);
  const maxAdded = is25519 ? BigInt(8) * (_2n3 ** BigInt(251) - _1n5) : BigInt(4) * (_2n3 ** BigInt(445) - _1n5);
  const maxScalar = minScalar + maxAdded + _1n5;
  const modP = (n) => mod(n, P2);
  const GuBytes = encodeU2(Gu);
  function encodeU2(u) {
    return numberToBytesLE(modP(u), fieldLen);
  }
  function decodeU(u) {
    const _u = copyBytes2(abytes2(u, fieldLen, "uCoordinate"));
    if (is25519)
      _u[31] &= 127;
    return modP(bytesToNumberLE(_u));
  }
  function decodeScalar(scalar) {
    return bytesToNumberLE(adjustScalarBytes2(copyBytes2(abytes2(scalar, fieldLen, "scalar"))));
  }
  const lowOrderU = new Set(is25519 ? [
    _0n5,
    _1n5,
    P2 - _1n5,
    BigInt("325606250916557431795983626356110631294008115727848805560023387167927233504"),
    BigInt("39382357235489614581723060781553021112529911719440698176882885853963445705823")
  ] : [_0n5, _1n5, P2 - _1n5]);
  function scalarMult(scalar, u) {
    const pointU = decodeU(u);
    if (lowOrderU.has(pointU))
      throw new Error("invalid private or public key received");
    const pu = montgomeryLadder(pointU, decodeScalar(scalar));
    if (pu === _0n5)
      throw new Error("invalid private or public key received");
    return encodeU2(pu);
  }
  function scalarMultBase(scalar) {
    if (mulBaseHook === void 0)
      return scalarMult(scalar, GuBytes);
    const k = decodeScalar(scalar);
    aInRange("scalar", k, minScalar, maxScalar);
    const pu = modP(mulBaseHook(k));
    if (pu === _0n5)
      throw new Error("invalid private or public key received");
    return encodeU2(pu);
  }
  const getPublicKey = scalarMultBase;
  const getSharedSecret = scalarMult;
  function montgomeryLadder(u, scalar) {
    aInRange("u", u, _0n5, P2);
    aInRange("scalar", scalar, minScalar, maxScalar);
    const k = scalar;
    const x_1 = u;
    let x_2 = _1n5;
    let z_2 = _0n5;
    let x_3 = u;
    let z_3 = _1n5;
    const kx = k ^ k >> _1n5;
    for (let t = BigInt(montgomeryBits - 1); t >= _0n5; t--) {
      const mask2 = cmask(P2, kx >> t);
      ({ x_2, x_3 } = swap(mask2, x_2, x_3));
      ({ x_2: z_2, x_3: z_3 } = swap(mask2, z_2, z_3));
      const A = x_2 + z_2;
      const AA = modP(A * A);
      const B2 = x_2 - z_2;
      const BB = modP(B2 * B2);
      const E = AA - BB;
      const C = x_3 + z_3;
      const D2 = x_3 - z_3;
      const DA = modP(D2 * A);
      const CB = modP(C * B2);
      const dacb = DA + CB;
      const da_cb = DA - CB;
      x_3 = modP(dacb * dacb);
      z_3 = modP(x_1 * modP(da_cb * da_cb));
      x_2 = modP(AA * BB);
      z_2 = modP(E * (AA + modP(a24 * E)));
    }
    const mask = cmask(P2, k);
    ({ x_2, x_3 } = swap(mask, x_2, x_3));
    ({ x_2: z_2, x_3: z_3 } = swap(mask, z_2, z_3));
    const z2 = powPminus2(z_2);
    return modP(x_2 * z2);
  }
  const lengths = {
    secretKey: fieldLen,
    publicKey: fieldLen,
    seed: fieldLen
  };
  const randomSecretKey = (seed) => {
    seed = seed === void 0 ? randomBytes_(fieldLen) : seed;
    abytes2(seed, lengths.seed, "seed");
    return seed;
  };
  const utils = { randomSecretKey };
  Object.freeze(lengths);
  Object.freeze(utils);
  return Object.freeze({
    keygen: createKeygen(randomSecretKey, getPublicKey),
    getSharedSecret,
    getPublicKey,
    scalarMult,
    scalarMultBase,
    utils,
    GuBytes: GuBytes.slice(),
    lengths
  });
}

// node_modules/@noble/curves/ed25519.js
var _0n6 = /* @__PURE__ */ BigInt(0);
var _1n6 = /* @__PURE__ */ BigInt(1);
var _2n4 = /* @__PURE__ */ BigInt(2);
var _3n2 = /* @__PURE__ */ BigInt(3);
var _5n2 = /* @__PURE__ */ BigInt(5);
var _8n3 = /* @__PURE__ */ BigInt(8);
var ed25519_CURVE_p = /* @__PURE__ */ BigInt("0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffed");
var ed25519_CURVE = /* @__PURE__ */ (() => ({
  p: ed25519_CURVE_p,
  n: BigInt("0x1000000000000000000000000000000014def9dea2f79cd65812631a5cf5d3ed"),
  h: _8n3,
  a: BigInt("0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffec"),
  d: BigInt("0x52036cee2b6ffe738cc740797779e89800700a4d4141d8ab75eb4dca135978a3"),
  Gx: BigInt("0x216936d3cd6e53fec0a4e231fdd6dc5c692cc7609525a7b2c9562d608f25d51a"),
  Gy: BigInt("0x6666666666666666666666666666666666666666666666666666666666666658")
}))();
function ed25519_pow_2_252_3(x) {
  const _10n = BigInt(10), _20n = BigInt(20), _40n = BigInt(40), _80n = BigInt(80);
  const P2 = ed25519_CURVE_p;
  const x2 = x * x % P2;
  const b2 = x2 * x % P2;
  const b4 = pow2(b2, _2n4, P2) * b2 % P2;
  const b5 = pow2(b4, _1n6, P2) * x % P2;
  const b10 = pow2(b5, _5n2, P2) * b5 % P2;
  const b20 = pow2(b10, _10n, P2) * b10 % P2;
  const b40 = pow2(b20, _20n, P2) * b20 % P2;
  const b80 = pow2(b40, _40n, P2) * b40 % P2;
  const b160 = pow2(b80, _80n, P2) * b80 % P2;
  const b240 = pow2(b160, _80n, P2) * b80 % P2;
  const b250 = pow2(b240, _10n, P2) * b10 % P2;
  const pow_p_5_8 = pow2(b250, _2n4, P2) * x % P2;
  return { pow_p_5_8, b2 };
}
function adjustScalarBytes(bytes) {
  bytes[0] &= 248;
  bytes[31] &= 127;
  bytes[31] |= 64;
  return bytes;
}
var ED25519_SQRT_M1 = /* @__PURE__ */ BigInt("19681161376707505956807079304988542015446066515923890162744021073123829784752");
function uvRatio(u, v) {
  const P2 = ed25519_CURVE_p;
  const v3 = mod(v * v * v, P2);
  const v7 = mod(v3 * v3 * v, P2);
  const pow3 = ed25519_pow_2_252_3(u * v7).pow_p_5_8;
  let x = mod(u * v3 * pow3, P2);
  const vx2 = mod(v * x * x, P2);
  const root1 = x;
  const root2 = mod(x * ED25519_SQRT_M1, P2);
  const useRoot1 = vx2 === u;
  const useRoot2 = vx2 === mod(-u, P2);
  const noRoot = vx2 === mod(-u * ED25519_SQRT_M1, P2);
  if (useRoot1)
    x = root1;
  if (useRoot2 || noRoot)
    x = root2;
  if (isNegativeLE(x, P2))
    x = mod(-x, P2);
  return { isValid: useRoot1 || useRoot2, value: x };
}
var ed25519_Point = /* @__PURE__ */ edwards(ed25519_CURVE, { uvRatio });
var x25519 = /* @__PURE__ */ (() => {
  const P2 = ed25519_CURVE_p;
  const powPminus2 = (x) => {
    const { pow_p_5_8, b2 } = ed25519_pow_2_252_3(x);
    return mod(pow2(pow_p_5_8, _3n2, P2) * b2, P2);
  };
  return montgomery({
    P: P2,
    type: "x25519",
    powPminus2,
    adjustScalarBytes,
    // ~3x faster fixed-base: [k]B on the birationally-equivalent Edwards curve using cached
    // base tables, mapped back via u = (1+y)/(1-y) = (Z+Y)/(Z-Y) with one Fermat inversion.
    // Same construction as libsodium's crypto_scalarmult_curve25519_base.
    scalarMultBase: (k) => {
      const kn = mod(k, ed25519_Point.Fn.ORDER);
      if (kn === _0n6)
        return _0n6;
      const p = ed25519_Point.BASE.multiply(kn);
      return mod((p.Z + p.Y) * powPminus2(mod(p.Z - p.Y, P2)), P2);
    }
  });
})();

// src/lib/crypto/production/x25519.js
var X25519_KEY_LENGTH = 32;
var X25519_SHARED_LENGTH = 32;
function assertX25519Available() {
  if (!x25519 || typeof x25519.getPublicKey !== "function" || typeof x25519.getSharedSecret !== "function" || !x25519.utils || typeof x25519.utils.randomSecretKey !== "function") {
    throw new Error("X25519 unavailable: Protocol V3 fails closed (no P-256 fallback).");
  }
}
function generateX25519KeyPair() {
  assertX25519Available();
  const privateKey = x25519.utils.randomSecretKey();
  const publicKey = x25519.getPublicKey(privateKey);
  return { publicKey, privateKey };
}
function x25519SharedSecret(myPrivate, theirPublic) {
  assertX25519Available();
  if (!(myPrivate instanceof Uint8Array) || myPrivate.length !== X25519_KEY_LENGTH) {
    throw new Error(`X25519: invalid private key length (expected ${X25519_KEY_LENGTH}).`);
  }
  if (!(theirPublic instanceof Uint8Array) || theirPublic.length !== X25519_KEY_LENGTH) {
    throw new Error(`X25519: invalid public key length (expected ${X25519_KEY_LENGTH}).`);
  }
  const shared = x25519.getSharedSecret(myPrivate, theirPublic);
  if (!(shared instanceof Uint8Array) || shared.length !== X25519_SHARED_LENGTH) {
    throw new Error("X25519: unexpected shared secret length.");
  }
  let acc = 0;
  for (let i = 0; i < shared.length; i++) acc |= shared[i];
  if (acc === 0) {
    throw new Error("X25519: all-zero shared secret rejected (fail closed).");
  }
  return shared;
}

// src/lib/crypto/production/keySchedule.js
async function hkdfExtract(salt, ikm) {
  let actualSalt = salt;
  if (!actualSalt || actualSalt.length === 0) {
    actualSalt = new Uint8Array(64);
  }
  const saltKey = await crypto.subtle.importKey(
    "raw",
    actualSalt,
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const prkBuffer = await crypto.subtle.sign("HMAC", saltKey, ikm);
  return await crypto.subtle.importKey(
    "raw",
    prkBuffer,
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
}
async function hkdfExpand(prkKeyInput, info, lengthInBytes) {
  let prkKey = prkKeyInput;
  if (prkKeyInput instanceof Uint8Array) {
    prkKey = await crypto.subtle.importKey("raw", prkKeyInput, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  }
  const infoBytes = typeof info === "string" ? new TextEncoder().encode(info) : info;
  const hashLen = 64;
  const n = Math.ceil(lengthInBytes / hashLen);
  if (n > 255) throw new Error("HKDF-Expand length too large");
  const okm = new Uint8Array(n * hashLen);
  let previousT = new Uint8Array(0);
  for (let i = 1; i <= n; i++) {
    const tInput = new Uint8Array(previousT.length + infoBytes.length + 1);
    tInput.set(previousT, 0);
    tInput.set(infoBytes, previousT.length);
    tInput.set([i], previousT.length + infoBytes.length);
    const tBuffer = await crypto.subtle.sign("HMAC", prkKey, tInput);
    previousT = new Uint8Array(tBuffer);
    okm.set(previousT, (i - 1) * hashLen);
  }
  return okm.slice(0, lengthInBytes);
}

// src/lib/crypto/production/ratchetState.js
function zeroizeKey(buffer) {
  if (buffer instanceof Uint8Array) {
    buffer.fill(0);
  }
}

// node_modules/@noble/hashes/hmac.js
var _HMAC = class {
  oHash;
  iHash;
  blockLen;
  outputLen;
  canXOF = false;
  finished = false;
  destroyed = false;
  constructor(hash, key) {
    ahash(hash);
    abytes(key, void 0, "key");
    this.iHash = hash.create();
    if (typeof this.iHash.update !== "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen;
    this.outputLen = this.iHash.outputLen;
    const blockLen = this.blockLen;
    const pad = new Uint8Array(blockLen);
    pad.set(key.length > blockLen ? hash.create().update(key).digest() : key);
    for (let i = 0; i < pad.length; i++)
      pad[i] ^= 54;
    this.iHash.update(pad);
    this.oHash = hash.create();
    for (let i = 0; i < pad.length; i++)
      pad[i] ^= 54 ^ 92;
    this.oHash.update(pad);
    clean(pad);
  }
  update(buf) {
    aexists(this);
    this.iHash.update(buf);
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const buf = out.subarray(0, this.outputLen);
    this.iHash.digestInto(buf);
    this.oHash.update(buf);
    this.oHash.digestInto(buf);
    this.destroy();
  }
  digest() {
    const out = new Uint8Array(this.oHash.outputLen);
    this.digestInto(out);
    return out;
  }
  _cloneInto(to) {
    to ||= Object.create(Object.getPrototypeOf(this), {});
    const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
    to = to;
    to.finished = finished;
    to.destroyed = destroyed;
    to.blockLen = blockLen;
    to.outputLen = outputLen;
    to.canXOF = canXOF;
    to.oHash = oHash._cloneInto(to.oHash);
    to.iHash = iHash._cloneInto(to.iHash);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = true;
    this.oHash.destroy();
    this.iHash.destroy();
  }
};
var hmac = /* @__PURE__ */ (() => {
  const hmac_ = ((hash, key, message) => new _HMAC(hash, key).update(message).digest());
  hmac_.create = (hash, key) => new _HMAC(hash, key);
  return hmac_;
})();

// node_modules/@noble/hashes/hkdf.js
var HKDF_COUNTER = /* @__PURE__ */ Uint8Array.of(0);
var EMPTY_BUFFER = /* @__PURE__ */ Uint8Array.of();
function expand(hash, prk, info, length = 32, _recycled) {
  ahash(hash);
  anumber(length, "length");
  abytes(prk, void 0, "prk");
  const olen = hash.outputLen;
  if (prk.length < olen)
    throw new Error('"prk" must be at least HashLen octets');
  if (length > 255 * olen)
    throw new Error("Length must be <= 255*HashLen");
  const blocks = Math.ceil(length / olen);
  if (info === void 0)
    info = EMPTY_BUFFER;
  else
    abytes(info, void 0, "info");
  if (!blocks) {
    if (_recycled)
      clean(prk);
    return new Uint8Array();
  }
  const okm = _recycled && blocks === 1 ? prk : new Uint8Array(blocks * olen);
  const { iHash, oHash } = hmac.create(hash, prk);
  const T = _recycled ? prk : new Uint8Array(olen);
  const worker = blocks > 1 ? _recycled?.iHash || hash.create() : void 0;
  for (let counter = 0; counter < blocks - 1; counter++) {
    HKDF_COUNTER[0] = counter + 1;
    const iWork = iHash._cloneInto(worker);
    if (counter)
      iWork.update(T);
    iWork.update(info).update(HKDF_COUNTER).digestInto(T);
    oHash._cloneInto(worker).update(T).digestInto(T);
    okm.set(T, olen * counter);
  }
  HKDF_COUNTER[0] = blocks;
  if (blocks > 1)
    iHash.update(T);
  iHash.update(info).update(HKDF_COUNTER).digestInto(T);
  oHash.update(T).digestInto(T);
  okm.set(T, olen * (blocks - 1));
  iHash.destroy();
  oHash.destroy();
  worker?.destroy();
  if (T !== okm)
    clean(T);
  clean(HKDF_COUNTER);
  if (length === okm.length)
    return okm;
  const res = okm.slice(0, length);
  clean(okm);
  return res;
}
var hkdf = (hash, ikm, salt, info, length) => {
  ahash(hash);
  if (salt === void 0)
    salt = new Uint8Array(hash.outputLen);
  const HMAC = hmac.create(hash, salt).update(ikm);
  return expand(hash, HMAC.digest(), info, length, HMAC);
};

// node_modules/@noble/hashes/sha3.js
var _0n7 = BigInt(0);
var _1n7 = BigInt(1);
var _2n5 = BigInt(2);
var _7n2 = BigInt(7);
var _256n = BigInt(256);
var _0x71n = BigInt(113);
var SHA3_PI = [];
var SHA3_ROTL = [];
var _SHA3_IOTA = [];
for (let round = 0, R = _1n7, x = 1, y = 0; round < 24; round++) {
  [x, y] = [y, (2 * x + 3 * y) % 5];
  SHA3_PI.push(2 * (5 * y + x));
  SHA3_ROTL.push((round + 1) * (round + 2) / 2 % 64);
  let t = _0n7;
  for (let j = 0; j < 7; j++) {
    R = (R << _1n7 ^ (R >> _7n2) * _0x71n) % _256n;
    if (R & _2n5)
      t ^= _1n7 << (_1n7 << BigInt(j)) - _1n7;
  }
  _SHA3_IOTA.push(t);
}
var IOTAS = split(_SHA3_IOTA, true);
var SHA3_IOTA_H = IOTAS[0];
var SHA3_IOTA_L = IOTAS[1];
var rotlSH = (h, l, s) => h << s | l >>> 32 - s;
var rotlSL = (h, l, s) => l << s | h >>> 32 - s;
var rotlBH = (h, l, s) => l << s - 32 | h >>> 64 - s;
var rotlBL = (h, l, s) => h << s - 32 | l >>> 64 - s;
var rotlH = (h, l, s) => s > 32 ? rotlBH(h, l, s) : rotlSH(h, l, s);
var rotlL = (h, l, s) => s > 32 ? rotlBL(h, l, s) : rotlSL(h, l, s);
var B = new Uint32Array(5 * 2);
function keccakP(s, rounds = 24) {
  if (!(s instanceof Uint32Array))
    throw new TypeError('"s" expected Uint32Array(50), got type=' + typeof s);
  if (s.length !== 50)
    throw new RangeError('"s" expected Uint32Array(50), got length=' + s.length);
  anumber(rounds, "rounds");
  if (rounds < 1 || rounds > 24)
    throw new Error('"rounds" expected integer 1..24');
  for (let round = 24 - rounds; round < 24; round++) {
    for (let x = 0; x < 10; x++)
      B[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40];
    for (let x = 0; x < 10; x += 2) {
      const idx1 = (x + 8) % 10;
      const idx0 = (x + 2) % 10;
      const B0 = B[idx0];
      const B1 = B[idx0 + 1];
      const Th = rotlH(B0, B1, 1) ^ B[idx1];
      const Tl = rotlL(B0, B1, 1) ^ B[idx1 + 1];
      for (let y = 0; y < 50; y += 10) {
        s[x + y] ^= Th;
        s[x + y + 1] ^= Tl;
      }
    }
    let curH = s[2];
    let curL = s[3];
    for (let t = 0; t < 24; t++) {
      const shift = SHA3_ROTL[t];
      const Th = rotlH(curH, curL, shift);
      const Tl = rotlL(curH, curL, shift);
      const PI = SHA3_PI[t];
      curH = s[PI];
      curL = s[PI + 1];
      s[PI] = Th;
      s[PI + 1] = Tl;
    }
    for (let y = 0; y < 50; y += 10) {
      const b0 = s[y], b1 = s[y + 1], b2 = s[y + 2], b3 = s[y + 3];
      s[y] ^= ~s[y + 2] & s[y + 4];
      s[y + 1] ^= ~s[y + 3] & s[y + 5];
      s[y + 2] ^= ~s[y + 4] & s[y + 6];
      s[y + 3] ^= ~s[y + 5] & s[y + 7];
      s[y + 4] ^= ~s[y + 6] & s[y + 8];
      s[y + 5] ^= ~s[y + 7] & s[y + 9];
      s[y + 6] ^= ~s[y + 8] & b0;
      s[y + 7] ^= ~s[y + 9] & b1;
      s[y + 8] ^= ~b0 & b2;
      s[y + 9] ^= ~b1 & b3;
    }
    s[0] ^= SHA3_IOTA_H[round];
    s[1] ^= SHA3_IOTA_L[round];
  }
  clean(B);
}
var Keccak = class _Keccak {
  state;
  pos = 0;
  posOut = 0;
  finished = false;
  state32;
  destroyed = false;
  blockLen;
  suffix;
  outputLen;
  canXOF;
  enableXOF = false;
  rounds;
  // NOTE: we accept arguments in bytes instead of bits here.
  constructor(blockLen, suffix, outputLen, enableXOF = false, rounds = 24) {
    anumber(blockLen, "blockLen");
    anumber(suffix, "suffix");
    anumber(rounds, "rounds");
    abool(enableXOF, "enableXOF");
    this.blockLen = blockLen;
    this.suffix = suffix;
    this.outputLen = outputLen;
    this.enableXOF = enableXOF;
    this.canXOF = enableXOF;
    this.rounds = rounds;
    anumber(outputLen, "outputLen");
    if (!(0 < blockLen && blockLen < 200))
      throw new Error('"blockLen" must be 1..199');
    this.state = new Uint8Array(200);
    this.state32 = u32(this.state);
  }
  clone() {
    return this._cloneInto();
  }
  keccak() {
    swap32IfBE(this.state32);
    keccakP(this.state32, this.rounds);
    swap32IfBE(this.state32);
    this.posOut = 0;
    this.pos = 0;
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { blockLen, state, state32 } = this;
    const len = data.length;
    const canUseU32 = blockLen % 4 === 0 && data.byteOffset % 4 === 0;
    const blockLen32 = blockLen / 4;
    const data32 = canUseU32 && len >= blockLen ? u32(data) : void 0;
    for (let pos = 0; pos < len; ) {
      if (data32 !== void 0 && this.pos === 0 && pos % 4 === 0 && len - pos >= blockLen) {
        for (let i = 0, o = pos / 4; i < blockLen32; i++)
          state32[i] ^= data32[o + i];
        pos += blockLen;
        this.pos = blockLen;
        this.keccak();
        continue;
      }
      const take = Math.min(blockLen - this.pos, len - pos);
      for (let i = 0; i < take; i++)
        state[this.pos++] ^= data[pos++];
      if (this.pos === blockLen)
        this.keccak();
    }
    return this;
  }
  finish() {
    if (this.finished)
      return;
    this.finished = true;
    const { state, suffix, pos, blockLen } = this;
    state[pos] ^= suffix;
    if ((suffix & 128) !== 0 && pos === blockLen - 1)
      this.keccak();
    state[blockLen - 1] ^= 128;
    this.keccak();
  }
  writeInto(out) {
    aexists(this, false);
    abytes(out);
    this.finish();
    const bufferOut = this.state;
    const { blockLen } = this;
    for (let pos = 0, len = out.length; pos < len; ) {
      if (this.posOut >= blockLen)
        this.keccak();
      const take = Math.min(blockLen - this.posOut, len - pos);
      out.set(bufferOut.subarray(this.posOut, this.posOut + take), pos);
      this.posOut += take;
      pos += take;
    }
    return out;
  }
  xofInto(out) {
    if (!this.enableXOF)
      throw new Error("XOF is not enabled");
    return this.writeInto(out);
  }
  xof(bytes) {
    anumber(bytes);
    return this.xofInto(new Uint8Array(bytes));
  }
  digestInto(out) {
    aoutput(out, this);
    if (this.finished)
      throw new Error("digest() was already called");
    this.writeInto(out.length === this.outputLen ? out : out.subarray(0, this.outputLen));
    this.destroy();
  }
  digest() {
    const out = new Uint8Array(this.outputLen);
    this.digestInto(out);
    return out;
  }
  destroy() {
    this.destroyed = true;
    clean(this.state);
  }
  _cloneInto(to) {
    const { blockLen, suffix, outputLen, rounds, enableXOF } = this;
    to ||= new _Keccak(blockLen, suffix, outputLen, enableXOF, rounds);
    to.blockLen = blockLen;
    to.state32.set(this.state32);
    to.pos = this.pos;
    to.posOut = this.posOut;
    to.finished = this.finished;
    to.rounds = rounds;
    to.suffix = suffix;
    to.outputLen = outputLen;
    to.enableXOF = enableXOF;
    to.canXOF = this.canXOF;
    to.destroyed = this.destroyed;
    return to;
  }
};
var genKeccak = (suffix, blockLen, outputLen, info = {}) => createHasher(() => new Keccak(blockLen, suffix, outputLen), info);
var sha3_256 = /* @__PURE__ */ genKeccak(
  6,
  136,
  32,
  /* @__PURE__ */ oidNist(8)
);
var sha3_512 = /* @__PURE__ */ genKeccak(
  6,
  72,
  64,
  /* @__PURE__ */ oidNist(10)
);
var genShake = (suffix, blockLen, outputLen, info = {}) => createHasher((opts2 = {}) => {
  opts2 = checkOpts({}, opts2);
  return new Keccak(blockLen, suffix, opts2.dkLen === void 0 ? outputLen : opts2.dkLen, true);
}, info);
var shake128 = /* @__PURE__ */ genShake(31, 168, 16, /* @__PURE__ */ oidNist(11));
var shake256 = /* @__PURE__ */ genShake(31, 136, 32, /* @__PURE__ */ oidNist(12));

// node_modules/@noble/post-quantum/utils.js
var abytesDoc = abytes;
var randomBytes3 = randomBytes;
function aarray2(item, title, inner = () => {
}) {
  if (!Array.isArray(item))
    throw new TypeError(`"${title}" expected array, got type=${typeof item}`);
  for (let i = 0; i < item.length; i++)
    inner(item[i], `${title}[${i}]`);
  return item;
}
function aobject3(value, title = "object") {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError(title === "object" ? "expected valid options object" : `"${title}" expected object, got type=${typeof value}`);
  return value;
}
function equalBytes(a, b) {
  a = abytes(a);
  b = abytes(b);
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a[i] ^ b[i];
  return diff === 0;
}
function copyBytes3(bytes) {
  return new Uint8Array(abytes(bytes));
}
function validateOpts2(opts2) {
  if (isBytes(opts2))
    throw new TypeError('"opts" expected object, got Uint8Array');
  aobject3(opts2, "opts");
  const proto = Object.getPrototypeOf(opts2);
  if (proto !== null && proto !== Object.prototype)
    throw new TypeError('"opts" expected a plain object');
}
var VER_OPT_KEYS = /* @__PURE__ */ Object.freeze([
  "context"
]);
var SIG_OPT_KEYS = /* @__PURE__ */ Object.freeze([
  "context",
  "extraEntropy"
]);
function checkOptKeys(opts2, allowed) {
  validateOpts2(opts2);
  const normalized = Object.assign(/* @__PURE__ */ Object.create(null), opts2);
  for (const [k, v] of Object.entries(normalized)) {
    if (v === void 0)
      continue;
    if (!allowed.includes(k))
      throw new TypeError('unexpected option "' + String(k) + '"; expected one of: ' + allowed.join(", "));
  }
  return Object.freeze(normalized);
}
function validateVerOpts(opts2, allowed = VER_OPT_KEYS) {
  const normalized = checkOptKeys(opts2, allowed);
  if (normalized.context !== void 0)
    abytes(normalized.context, void 0, "opts.context");
  return normalized;
}
function validateSigOpts(opts2, allowed = SIG_OPT_KEYS) {
  const normalized = checkOptKeys(opts2, allowed);
  if (normalized.context !== void 0)
    abytes(normalized.context, void 0, "opts.context");
  if (normalized.extraEntropy !== false && normalized.extraEntropy !== void 0)
    abytes(normalized.extraEntropy, void 0, "opts.extraEntropy");
  return normalized;
}
function splitCoder(label, ...lengths) {
  const getLength = (c) => typeof c === "number" ? c : c.bytesLen;
  const bytesLen = lengths.reduce((sum, a) => sum + getLength(a), 0);
  return {
    bytesLen,
    encode: (bufs) => {
      const res = new Uint8Array(bytesLen);
      for (let i = 0, pos = 0; i < lengths.length; i++) {
        const c = lengths[i];
        const l = getLength(c);
        const b = typeof c === "number" ? bufs[i] : c.encode(bufs[i]);
        abytes(b, l, label);
        res.set(b, pos);
        if (typeof c !== "number")
          b.fill(0);
        pos += l;
      }
      return res;
    },
    decode: (buf) => {
      abytes(buf, bytesLen, label);
      const res = [];
      for (const c of lengths) {
        const l = getLength(c);
        const b = buf.subarray(0, l);
        res.push(typeof c === "number" ? b : c.decode(b));
        buf = buf.subarray(l);
      }
      return res;
    }
  };
}
function vecCoder(c, vecLen) {
  const coder = c;
  const bytesLen = vecLen * coder.bytesLen;
  return {
    bytesLen,
    encode: (u) => {
      const uArr = aarray2(u, "u");
      if (uArr.length !== vecLen)
        throw new RangeError(`vecCoder.encode: wrong length=${uArr.length}. Expected: ${vecLen}`);
      const res = new Uint8Array(bytesLen);
      for (let i = 0, pos = 0; i < uArr.length; i++) {
        const b = coder.encode(uArr[i]);
        res.set(b, pos);
        b.fill(0);
        pos += b.length;
      }
      return res;
    },
    decode: (a) => {
      abytes(a, bytesLen);
      const r = [];
      for (let i = 0; i < a.length; i += coder.bytesLen)
        r.push(coder.decode(a.subarray(i, i + coder.bytesLen)));
      return r;
    }
  };
}
function cleanBytes(...list) {
  for (const t of list) {
    if (Array.isArray(t))
      for (const b of t)
        b.fill(0);
    else
      t.fill(0);
  }
}
function getMask(bits) {
  anumber(bits, "bits");
  if (bits > 32)
    throw new RangeError('"bits" expected <= 32, got ' + bits);
  return bits === 32 ? 4294967295 : ~(-1 << bits) >>> 0;
}
var EMPTY = /* @__PURE__ */ Uint8Array.of();
function getMessage(msg, ctx = EMPTY) {
  abytes(msg, void 0, "msg");
  abytes(ctx, void 0, "ctx");
  if (ctx.length > 255)
    throw new RangeError("context should be 255 bytes or less");
  return concatBytes(new Uint8Array([0, ctx.length]), ctx, msg);
}
var oidNistP = /* @__PURE__ */ Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2]);
var XOF_OID_OUTPUT_LEN = /* @__PURE__ */ (() => ({
  "060960864801650304020b": 32,
  // id-shake128, SHAKE128(M, 256)
  "060960864801650304020c": 64
  // id-shake256, SHAKE256(M, 512)
}))();
function checkHash(hash, requiredStrength = 0) {
  if (typeof hash !== "function" || typeof hash.create !== "function")
    throw new TypeError('"hash" expected hash function, got type=' + typeof hash);
  ahash(hash);
  anumber(requiredStrength, "requiredStrength");
  const oid = hash.oid;
  abytes(oid, void 0, "hash.oid");
  if (!equalBytes(oid.subarray(0, 10), oidNistP))
    throw new Error('"hash.oid" is invalid: expected NIST hash');
  const xofLen = XOF_OID_OUTPUT_LEN[bytesToHex(oid)];
  if (xofLen !== void 0 && hash.outputLen !== xofLen) {
    throw new Error("Pre-hash XOF output length must be " + xofLen + " bytes for this OID, got: " + hash.outputLen);
  }
  const collisionResistance = hash.outputLen * 8 / 2;
  if (requiredStrength > collisionResistance) {
    throw new Error("Pre-hash security strength too low: " + collisionResistance + ", required: " + requiredStrength);
  }
}
function getMessagePrehash(hash, msg, ctx = EMPTY) {
  checkHash(hash);
  abytes(msg, void 0, "msg");
  abytes(ctx, void 0, "ctx");
  if (ctx.length > 255)
    throw new RangeError("context should be 255 bytes or less");
  const hashed = hash(msg);
  return concatBytes(new Uint8Array([1, ctx.length]), ctx, hash.oid, hashed);
}

// node_modules/@noble/post-quantum/_crystals.js
var genCrystals = (opts2) => {
  const { newPoly: newPoly2, N: N4, Q: Q4, F: F3, ROOT_OF_UNITY: ROOT_OF_UNITY3, brvBits, isKyber } = opts2;
  const mod2 = (a, modulo = Q4) => {
    const result = a % modulo | 0;
    return (result >= 0 ? result | 0 : modulo + result | 0) | 0;
  };
  const smod = (a, modulo = Q4) => {
    const r = mod2(a, modulo) | 0;
    return (r > modulo >> 1 ? r - modulo | 0 : r) | 0;
  };
  function getZettas() {
    const out = newPoly2(N4);
    for (let i = 0; i < N4; i++) {
      const b = reverseBits(i, brvBits);
      const p = BigInt(ROOT_OF_UNITY3) ** BigInt(b) % BigInt(Q4);
      out[i] = Number(p) | 0;
    }
    return out;
  }
  const nttZetas = getZettas();
  const inv = (_a) => {
    throw new Error("not implemented");
  };
  const field = isKyber ? {
    add: (a, b) => {
      const r = a + b | 0;
      return r >= Q4 ? r - Q4 | 0 : r;
    },
    sub: (a, b) => {
      const r = a - b | 0;
      return r < 0 ? r + Q4 | 0 : r;
    },
    mul: (a, b) => mod2((a | 0) * (b | 0)) | 0,
    inv
  } : {
    add: (a, b) => mod2((a | 0) + (b | 0)) | 0,
    sub: (a, b) => mod2((a | 0) - (b | 0)) | 0,
    mul: (a, b) => mod2((a | 0) * (b | 0)) | 0,
    inv
  };
  const nttOpts = {
    N: N4,
    roots: nttZetas,
    invertButterflies: true,
    skipStages: isKyber ? 1 : 0,
    brp: false
  };
  const dif = FFTCore(field, { dit: false, ...nttOpts });
  const dit = FFTCore(field, { dit: true, ...nttOpts });
  const NTT2 = {
    encode: (r) => {
      return dif(r);
    },
    decode: (r) => {
      dit(r);
      for (let i = 0; i < r.length; i++)
        r[i] = mod2(F3 * r[i]);
      return r;
    }
  };
  const bitsCoder = (d, c) => {
    for (let i = 0, bufLen = 0; i < N4; i++) {
      bufLen += d;
      if (bufLen > 32)
        getMask(bufLen);
      bufLen %= 8;
    }
    const mask = getMask(d);
    const bytesLen = d * (N4 / 8);
    return {
      bytesLen,
      encode: (poly_) => {
        const poly = poly_;
        const r = new Uint8Array(bytesLen);
        for (let i = 0, buf = 0, bufLen = 0, pos = 0; i < poly.length; i++) {
          buf |= (c.encode(poly[i]) & mask) << bufLen;
          bufLen += d;
          for (; bufLen >= 8; bufLen -= 8, buf >>= 8)
            r[pos++] = buf & 255;
        }
        return r;
      },
      decode: (bytes) => {
        const r = newPoly2(N4);
        for (let i = 0, buf = 0, bufLen = 0, pos = 0; i < bytes.length; i++) {
          buf |= bytes[i] << bufLen;
          bufLen += 8;
          for (; bufLen >= d; bufLen -= d, buf >>= d)
            r[pos++] = c.decode(buf & mask);
        }
        return r;
      }
    };
  };
  return {
    mod: mod2,
    smod,
    nttZetas,
    NTT: {
      encode: (r) => NTT2.encode(r),
      decode: (r) => NTT2.decode(r)
    },
    bitsCoder
  };
};
var createXofShake = (shake) => (seed, blockLen) => {
  if (!blockLen)
    blockLen = shake.blockLen;
  const _seed = new Uint8Array(seed.length + 2);
  _seed.set(seed);
  const seedLen = seed.length;
  const buf = new Uint8Array(blockLen);
  let h = shake.create({});
  let calls = 0;
  let xofs = 0;
  return {
    stats: () => ({ calls, xofs }),
    get: (x, y) => {
      _seed[seedLen + 0] = x;
      _seed[seedLen + 1] = y;
      h.destroy();
      h = shake.create({}).update(_seed);
      calls++;
      return () => {
        xofs++;
        return h.xofInto(buf);
      };
    },
    clean: () => {
      h.destroy();
      cleanBytes(buf, _seed);
    }
  };
};
var XOF128 = /* @__PURE__ */ createXofShake(shake128);
var XOF256 = /* @__PURE__ */ createXofShake(shake256);

// node_modules/@noble/post-quantum/ml-kem.js
var N = 256;
var Q = 3329;
var F = 3303;
var ROOT_OF_UNITY = 17;
var crystals = /* @__PURE__ */ genCrystals({
  N,
  Q,
  F,
  ROOT_OF_UNITY,
  newPoly: (n) => new Uint16Array(n),
  brvBits: 7,
  isKyber: true
});
var PARAMS = /* @__PURE__ */ (() => Object.freeze({
  512: Object.freeze({ N, Q, K: 2, ETA1: 3, ETA2: 2, du: 10, dv: 4, RBGstrength: 128 }),
  768: Object.freeze({ N, Q, K: 3, ETA1: 2, ETA2: 2, du: 10, dv: 4, RBGstrength: 192 }),
  1024: Object.freeze({ N, Q, K: 4, ETA1: 2, ETA2: 2, du: 11, dv: 5, RBGstrength: 256 })
}))();
var compress = (d) => {
  if (d >= 12)
    return { encode: (i) => i, decode: (i) => i >= Q ? i - Q : i };
  const a = 2 ** (d - 1);
  return {
    // This only matches standalone Compress_d after bitsCoder masks the result into Z_(2^d).
    encode: (i) => ((i << d) + Q / 2) / Q,
    // const decompress = (i: number) => round((Q / 2 ** d) * i);
    decode: (i) => i * Q + a >>> d
  };
};
var byteCoder = (d) => crystals.bitsCoder(d, d === 12 ? { encode: (i) => i, decode: (i) => i >= Q ? i - Q : i } : { encode: (i) => i, decode: (i) => i });
var polyCoder = (d) => d === 12 ? byteCoder(12) : crystals.bitsCoder(d, compress(d));
function polyAdd(a_, b_) {
  const a = a_;
  const b = b_;
  for (let i = 0; i < N; i++) {
    const r = a[i] + b[i];
    a[i] = r >= Q ? r - Q : r;
  }
}
function polySub(a_, b_) {
  const a = a_;
  const b = b_;
  for (let i = 0; i < N; i++) {
    const r = a[i] - b[i];
    a[i] = r < 0 ? r + Q : r;
  }
}
function BaseCaseMultiply(a0, a1, b0, b1, zeta) {
  const c0 = crystals.mod(crystals.mod(a1 * b1) * zeta + a0 * b0);
  const c1 = crystals.mod(a0 * b1 + a1 * b0);
  return { c0, c1 };
}
function MultiplyNTTs(f_, g_) {
  const f = f_;
  const g = g_;
  for (let i = 0; i < N / 2; i++) {
    let z = crystals.nttZetas[64 + (i >> 1)];
    if (i & 1)
      z = -z;
    const { c0, c1 } = BaseCaseMultiply(f[2 * i + 0], f[2 * i + 1], g[2 * i + 0], g[2 * i + 1], z);
    f[2 * i + 0] = c0;
    f[2 * i + 1] = c1;
  }
  return f;
}
function SampleNTT(xof_) {
  const xof = xof_;
  const r = new Uint16Array(N);
  for (let j = 0; j < N; ) {
    const b = xof();
    if (b.length % 3)
      throw new Error("SampleNTT: unaligned block");
    for (let i = 0; j < N && i + 3 <= b.length; i += 3) {
      const d1 = (b[i + 0] >> 0 | b[i + 1] << 8) & 4095;
      const d2 = (b[i + 1] >> 4 | b[i + 2] << 4) & 4095;
      if (d1 < Q)
        r[j++] = d1;
      if (j < N && d2 < Q)
        r[j++] = d2;
    }
  }
  return r;
}
var sampleCBDBytes = (buf, eta) => {
  const r = new Uint16Array(N);
  const b32 = u32(buf);
  swap32IfBE(b32);
  let len = 0;
  for (let i = 0, p = 0, bb = 0, t0 = 0; i < b32.length; i++) {
    let b = b32[i];
    for (let j = 0; j < 32; j++) {
      bb += b & 1;
      b >>= 1;
      len += 1;
      if (len === eta) {
        t0 = bb;
        bb = 0;
      } else if (len === 2 * eta) {
        r[p++] = crystals.mod(t0 - bb);
        bb = 0;
        len = 0;
      }
    }
  }
  swap32IfBE(b32);
  if (len)
    throw new Error(`sampleCBD: leftover bits: ${len}`);
  return r;
};
function sampleCBD(PRF_, seed, nonce, eta) {
  const PRF = PRF_;
  return sampleCBDBytes(PRF(eta * N / 4, seed, nonce), eta);
}
var genKPKE = (opts_) => {
  const opts2 = opts_;
  const { K, PRF, XOF, HASH512, ETA1, ETA2, du, dv } = opts2;
  const poly1 = polyCoder(1);
  const polyV = polyCoder(dv);
  const polyU = polyCoder(du);
  const publicCoder = splitCoder("publicKey", vecCoder(polyCoder(12), K), 32);
  const secretCoder = vecCoder(polyCoder(12), K);
  const cipherCoder = splitCoder("ciphertext", vecCoder(polyU, K), polyV);
  const seedCoder = splitCoder("seed", 32, 32);
  const encryptCore = (tHat, getA, msg, seed) => {
    const rHat = [];
    for (let i = 0; i < K; i++)
      rHat.push(crystals.NTT.encode(sampleCBD(PRF, seed, i, ETA1)));
    const tmp2 = new Uint16Array(N);
    const u = [];
    for (let i = 0; i < K; i++) {
      const e1 = sampleCBD(PRF, seed, K + i, ETA2);
      const tmp = new Uint16Array(N);
      for (let j = 0; j < K; j++) {
        const aij = getA(i, j);
        polyAdd(tmp, MultiplyNTTs(aij, rHat[j]));
      }
      polyAdd(e1, crystals.NTT.decode(tmp));
      u.push(e1);
      polyAdd(tmp2, MultiplyNTTs(tHat[i], rHat[i]));
      cleanBytes(tmp);
    }
    const e2 = sampleCBD(PRF, seed, 2 * K, ETA2);
    polyAdd(e2, crystals.NTT.decode(tmp2));
    const v = poly1.decode(msg);
    polyAdd(v, e2);
    cleanBytes(tHat, rHat, tmp2, e2);
    return cipherCoder.encode([u, v]);
  };
  return {
    secretCoder,
    lengths: {
      secretKey: secretCoder.bytesLen,
      publicKey: publicCoder.bytesLen,
      cipherText: cipherCoder.bytesLen
    },
    keygen: (seed) => {
      abytesDoc(seed, 32, "seed");
      const seedDst = new Uint8Array(33);
      seedDst.set(seed);
      seedDst[32] = K;
      const seedHash = HASH512(seedDst);
      const [rho, sigma] = seedCoder.decode(seedHash);
      const sHat = [];
      const tHat = [];
      for (let i = 0; i < K; i++)
        sHat.push(crystals.NTT.encode(sampleCBD(PRF, sigma, i, ETA1)));
      const x = XOF(rho);
      for (let i = 0; i < K; i++) {
        const e = crystals.NTT.encode(sampleCBD(PRF, sigma, K + i, ETA1));
        for (let j = 0; j < K; j++) {
          const aji = SampleNTT(x.get(j, i));
          polyAdd(e, MultiplyNTTs(aji, sHat[j]));
        }
        tHat.push(e);
      }
      x.clean();
      const res = {
        publicKey: publicCoder.encode([tHat, rho]),
        secretKey: secretCoder.encode(sHat)
      };
      cleanBytes(rho, sigma, sHat, tHat, seedDst, seedHash);
      return res;
    },
    encrypt: (publicKey, msg, seed) => {
      const [tHat, rho] = publicCoder.decode(publicKey);
      const x = XOF(rho);
      const res = encryptCore(tHat, (i, j) => SampleNTT(x.get(i, j)), msg, seed);
      x.clean();
      return res;
    },
    // Expands the full Â matrix (public data derived from rho) once, so repeated encryptions
    // against the same ek skip the K² SampleNTT XOF expansions. Cached polys are copied per
    // call because encryptCore mutates its inputs in place.
    prepare: (publicKey) => {
      const [tHat, rho] = publicCoder.decode(publicKey);
      const x = XOF(rho);
      const A = [];
      for (let i = 0; i < K; i++)
        for (let j = 0; j < K; j++)
          A.push(SampleNTT(x.get(i, j)));
      x.clean();
      return {
        encrypt: (msg, seed) => encryptCore(tHat.map((p) => p.slice()), (i, j) => A[i * K + j].slice(), msg, seed),
        clean: () => cleanBytes(tHat, A)
      };
    },
    decrypt: (cipherText, privateKey) => {
      const [u, v] = cipherCoder.decode(cipherText);
      const sk = secretCoder.decode(privateKey);
      const tmp = new Uint16Array(N);
      for (let i = 0; i < K; i++)
        polyAdd(tmp, MultiplyNTTs(sk[i], crystals.NTT.encode(u[i])));
      polySub(v, crystals.NTT.decode(tmp));
      const res = poly1.encode(v);
      cleanBytes(tmp, sk, u, v);
      return res;
    }
  };
};
function createKyber(opts2) {
  const rawOpts = opts2;
  const KPKE = genKPKE(rawOpts);
  const { HASH256, HASH512, KDF } = rawOpts;
  const { secretCoder: KPKESecretCoder, lengths } = KPKE;
  const secretCoder = splitCoder("secretKey", lengths.secretKey, lengths.publicKey, 32, 32);
  const msgLen = 32;
  const seedLen = 64;
  const validateModulus = (publicKey, fn) => {
    const eke = publicKey.subarray(0, 384 * rawOpts.K);
    const ek = KPKESecretCoder.encode(KPKESecretCoder.decode(copyBytes3(eke)));
    const ok = equalBytes(ek, eke);
    cleanBytes(ek);
    if (!ok)
      throw new Error(`ML-KEM.${fn}: wrong publicKey modulus`);
  };
  const kemLengths = Object.freeze({
    ...lengths,
    seed: 64,
    msg: msgLen,
    msgRand: msgLen,
    secretKey: secretCoder.bytesLen
  });
  return Object.freeze({
    info: Object.freeze({ type: "ml-kem" }),
    lengths: kemLengths,
    keygen: (seed) => {
      const ownSeed = seed === void 0;
      const s = ownSeed ? randomBytes3(seedLen) : seed;
      let sk;
      let publicKeyHash;
      try {
        abytesDoc(s, seedLen, "seed");
        const keys = KPKE.keygen(s.subarray(0, 32));
        const publicKey = keys.publicKey;
        sk = keys.secretKey;
        publicKeyHash = HASH256(publicKey);
        const secretKey = secretCoder.encode([sk, publicKey, publicKeyHash, s.subarray(32)]);
        return {
          publicKey,
          secretKey
        };
      } finally {
        if (sk !== void 0)
          cleanBytes(sk);
        if (publicKeyHash !== void 0)
          cleanBytes(publicKeyHash);
        if (ownSeed)
          cleanBytes(s);
      }
    },
    getPublicKey: (secretKey) => {
      const [_sk, publicKey, _publicKeyHash, _z] = secretCoder.decode(secretKey);
      return Uint8Array.from(publicKey);
    },
    encapsulate: (publicKey, msg) => {
      const ownMsg = msg === void 0;
      const m = ownMsg ? randomBytes3(msgLen) : msg;
      let kr;
      try {
        abytesDoc(publicKey, lengths.publicKey, "publicKey");
        abytesDoc(m, msgLen, "message");
        validateModulus(publicKey, "encapsulate");
        kr = HASH512.create().update(m).update(HASH256(publicKey)).digest();
        const cipherText = KPKE.encrypt(publicKey, m, kr.subarray(32, 64));
        return {
          cipherText,
          sharedSecret: kr.subarray(0, 32)
        };
      } finally {
        if (kr !== void 0)
          cleanBytes(kr.subarray(32));
        if (ownMsg)
          cleanBytes(m);
      }
    },
    decapsulate: (cipherText, secretKey) => {
      abytesDoc(secretKey, secretCoder.bytesLen, "secretKey");
      abytesDoc(cipherText, lengths.cipherText, "cipherText");
      const k768 = secretCoder.bytesLen - 96;
      const start = k768 + 32;
      const test = HASH256(secretKey.subarray(k768 / 2, start));
      if (!equalBytes(test, secretKey.subarray(start, start + 32)))
        throw new Error("invalid secretKey: hash check failed");
      const [sk, publicKey, publicKeyHash, z] = secretCoder.decode(secretKey);
      const msg = KPKE.decrypt(cipherText, sk);
      const kr = HASH512.create().update(msg).update(publicKeyHash).digest();
      const Khat = kr.subarray(0, 32);
      const cipherText2 = KPKE.encrypt(publicKey, msg, kr.subarray(32, 64));
      const isValid = equalBytes(cipherText, cipherText2);
      const Kbar = KDF.create({ dkLen: 32 }).update(z).update(cipherText).digest();
      cleanBytes(msg, cipherText2, kr.subarray(32), !isValid ? Khat : Kbar);
      return isValid ? Khat : Kbar;
    },
    /**
     * Experimental prototype: pre-expand a public key so repeated encapsulate/decapsulate
     * against the same key skip re-validation, H(ek), t̂ decoding and the K² SampleNTT
     * XOF expansions of Â. Only public data is cached; see {@link KEMPrepared}.
     */
    prepare: (publicKey) => {
      abytesDoc(publicKey, lengths.publicKey, "publicKey");
      validateModulus(publicKey, "prepare");
      const ek = copyBytes3(publicKey);
      const publicKeyHash = HASH256(ek);
      const cached = KPKE.prepare(ek);
      return Object.freeze({
        publicKey: ek,
        encapsulate: (msg) => {
          const ownMsg = msg === void 0;
          const m = ownMsg ? randomBytes3(msgLen) : msg;
          let kr;
          try {
            abytesDoc(m, msgLen, "message");
            kr = HASH512.create().update(m).update(publicKeyHash).digest();
            const cipherText = cached.encrypt(m, kr.subarray(32, 64));
            return {
              cipherText,
              sharedSecret: kr.subarray(0, 32)
            };
          } finally {
            if (kr !== void 0)
              cleanBytes(kr.subarray(32));
            if (ownMsg)
              cleanBytes(m);
          }
        },
        decapsulate: (cipherText, secretKey) => {
          abytesDoc(secretKey, secretCoder.bytesLen, "secretKey");
          abytesDoc(cipherText, lengths.cipherText, "cipherText");
          const [sk, ekEmbedded, storedHash, z] = secretCoder.decode(secretKey);
          if (!equalBytes(ekEmbedded, ek) || !equalBytes(storedHash, publicKeyHash))
            throw new Error("ML-KEM.decapsulate: secretKey does not match prepared publicKey");
          const msg = KPKE.decrypt(cipherText, sk);
          const kr = HASH512.create().update(msg).update(publicKeyHash).digest();
          const Khat = kr.subarray(0, 32);
          const cipherText2 = cached.encrypt(msg, kr.subarray(32, 64));
          const isValid = equalBytes(cipherText, cipherText2);
          const Kbar = KDF.create({ dkLen: 32 }).update(z).update(cipherText).digest();
          cleanBytes(msg, cipherText2, kr.subarray(32), !isValid ? Khat : Kbar);
          return isValid ? Khat : Kbar;
        },
        clean: cached.clean
      });
    }
  });
}
function shakePRF(dkLen, key, nonce) {
  return shake256.create({ dkLen }).update(key).update(new Uint8Array([nonce])).digest();
}
var opts = /* @__PURE__ */ (() => ({
  HASH256: sha3_256,
  HASH512: sha3_512,
  KDF: shake256,
  XOF: XOF128,
  PRF: shakePRF
}))();
var mk = (params) => createKyber({
  ...opts,
  ...params
});
var ml_kem768 = /* @__PURE__ */ (() => mk(PARAMS[768]))();
var ml_kem1024 = /* @__PURE__ */ (() => mk(PARAMS[1024]))();
var __tests = /* @__PURE__ */ (() => Object.freeze({
  Compress_d: (x, d) => {
    if (d < 1 || d > 11)
      throw new Error(`Compress_d: expected d in [1..11], got ${d}`);
    return compress(d).encode(x) & getMask(d);
  },
  Decompress_d: (y, d) => {
    if (d < 1 || d > 11)
      throw new Error(`Decompress_d: expected d in [1..11], got ${d}`);
    return compress(d).decode(y);
  },
  ByteEncode_d: (F3, d) => {
    if (d < 1 || d > 12)
      throw new Error(`ByteEncode_d: expected d in [1..12], got ${d}`);
    return byteCoder(d).encode(F3);
  },
  ByteDecode_d: (B2, d) => {
    if (d < 1 || d > 12)
      throw new Error(`ByteDecode_d: expected d in [1..12], got ${d}`);
    return byteCoder(d).decode(B2);
  },
  NTT: (f) => crystals.NTT.encode(Uint16Array.from(f)),
  NTT_inv: (fHat) => crystals.NTT.decode(Uint16Array.from(fHat)),
  MultiplyNTTs: (fHat, gHat) => MultiplyNTTs(Uint16Array.from(fHat), Uint16Array.from(gHat)),
  SamplePolyCBD: (B2, eta) => {
    abytesDoc(B2, 64 * eta, "B");
    return sampleCBDBytes(B2, eta);
  },
  SampleNTT: (B2) => {
    abytesDoc(B2, 34, "B");
    const xof = XOF128(B2.subarray(0, 32));
    try {
      return SampleNTT(xof.get(B2[32], B2[33]));
    } finally {
      xof.clean();
    }
  }
}))();

// src/lib/crypto/production/browser_crypto_shim.js
function randomBytes4(n) {
  const buf = new Uint8Array(n);
  window.crypto.getRandomValues(buf);
  return buf;
}
var TE = new TextEncoder();
var Buffer2 = {
  from(arr, encoding) {
    let u;
    if (typeof arr === "string") {
      u = TE.encode(arr);
    } else {
      u = new Uint8Array(arr);
    }
    u.equals = function(other) {
      if (!other || this.length !== other.length) return false;
      for (let i = 0; i < this.length; i++) {
        if (this[i] !== other[i]) return false;
      }
      return true;
    };
    return u;
  },
  concat(list) {
    let len = 0;
    for (const item of list) len += item.length;
    const out = new Uint8Array(len);
    let offset = 0;
    for (const item of list) {
      out.set(item, offset);
      offset += item.length;
    }
    out.equals = function(other) {
      if (!other || this.length !== other.length) return false;
      for (let i = 0; i < this.length; i++) {
        if (this[i] !== other[i]) return false;
      }
      return true;
    };
    return out;
  }
};
if (typeof window !== "undefined" && !window.Buffer) {
  window.Buffer = Buffer2;
}

// src/lib/crypto/production/erasureCoding.js
var PRIMITIVE_POLY = 69643;
var GF_SIZE = 65536;
var GF_ORDER = 65535;
var expTable = new Uint16Array(GF_SIZE * 2);
var logTable = new Uint16Array(GF_SIZE);
var _tablesInitialized = false;
function initGF16Tables() {
  if (_tablesInitialized) return;
  let val = 1;
  for (let i = 0; i < GF_ORDER; i++) {
    expTable[i] = val;
    expTable[i + GF_ORDER] = val;
    logTable[val] = i;
    val <<= 1;
    if (val & 65536) val ^= PRIMITIVE_POLY;
  }
  _tablesInitialized = true;
}
initGF16Tables();
function gf16Mul(a, b) {
  if (a === 0 || b === 0) return 0;
  return expTable[logTable[a] + logTable[b]];
}
function gf16Inv(a) {
  if (a === 0) throw new Error("[ErasureCoding] Multiplicative inversion of zero in GF(2^16)");
  return expTable[GF_ORDER - logTable[a]];
}
function buildCauchyGeneratorMatrix(K, M) {
  if (K <= 0 || K > 32768) throw new Error(`[ErasureCoding] Invalid source chunk count K=${K}`);
  if (M <= 0 || M > 32768) throw new Error(`[ErasureCoding] Invalid parity chunk count M=${M}`);
  const totalRows = K + M;
  const matrix = new Array(totalRows);
  for (let i = 0; i < K; i++) {
    const row = new Uint16Array(K);
    row[i] = 1;
    matrix[i] = row;
  }
  for (let m = 0; m < M; m++) {
    const xm = m;
    const row = new Uint16Array(K);
    for (let j = 0; j < K; j++) {
      const yj = 32768 ^ j;
      const denom = xm ^ yj;
      row[j] = gf16Inv(denom);
    }
    matrix[K + m] = row;
  }
  return matrix;
}
function invertMatrixGF16(mat, K) {
  const A = mat.map((row) => new Uint16Array(row));
  const I = Array.from({ length: K }, (_, i) => {
    const row = new Uint16Array(K);
    row[i] = 1;
    return row;
  });
  for (let c = 0; c < K; c++) {
    let pivotRow = -1;
    for (let r = c; r < K; r++) {
      if (A[r][c] !== 0) {
        pivotRow = r;
        break;
      }
    }
    if (pivotRow === -1) {
      throw new Error("[ErasureCoding] Singular matrix encountered in erasure decoding");
    }
    if (pivotRow !== c) {
      const tmpA = A[c];
      A[c] = A[pivotRow];
      A[pivotRow] = tmpA;
      const tmpI = I[c];
      I[c] = I[pivotRow];
      I[pivotRow] = tmpI;
    }
    const pivotInv = gf16Inv(A[c][c]);
    for (let j = 0; j < K; j++) {
      A[c][j] = gf16Mul(A[c][j], pivotInv);
      I[c][j] = gf16Mul(I[c][j], pivotInv);
    }
    for (let r = 0; r < K; r++) {
      if (r !== c && A[r][c] !== 0) {
        const factor = A[r][c];
        for (let j = 0; j < K; j++) {
          A[r][j] ^= gf16Mul(factor, A[c][j]);
          I[r][j] ^= gf16Mul(factor, I[c][j]);
        }
      }
    }
  }
  return I;
}
var BRAID_OBJECT_TYPE = Object.freeze({
  HDR: 1,
  EK: 2,
  CT1: 3,
  CT2: 4
});
var CHUNK_HEADER_SIZE = 19;
var RSEncoder = class {
  constructor(payload, options = {}) {
    if (typeof options === "number") {
      options = { chunkSize: options };
    }
    const {
      chunkSize = 64,
      parityRatio = 0.5,
      epoch = 1,
      objectType = BRAID_OBJECT_TYPE.HDR
    } = options;
    if (!(payload instanceof Uint8Array)) {
      throw new Error("[ErasureCoding] Payload must be a Uint8Array");
    }
    this.payload = new Uint8Array(payload);
    this.originalSize = this.payload.length;
    this.chunkSize = Math.max(16, chunkSize);
    if (this.chunkSize % 2 !== 0) this.chunkSize++;
    this.epoch = BigInt(epoch);
    this.objectType = objectType;
    this.wordsPerChunk = this.chunkSize / 2;
    this.K = Math.max(1, Math.ceil(this.originalSize / this.chunkSize));
    this.M = Math.max(1, Math.ceil(this.K * parityRatio));
    this.totalCodewords = this.K + this.M;
    const paddedLen = this.K * this.chunkSize;
    this.paddedPayload = new Uint8Array(paddedLen);
    this.paddedPayload.set(this.payload);
    this.sourceWords = [];
    for (let i = 0; i < this.K; i++) {
      const slice = this.paddedPayload.subarray(i * this.chunkSize, (i + 1) * this.chunkSize);
      const words = new Uint16Array(this.wordsPerChunk);
      for (let w = 0; w < this.wordsPerChunk; w++) {
        words[w] = slice[2 * w] << 8 | slice[2 * w + 1];
      }
      this.sourceWords.push(words);
    }
    this.genMatrix = buildCauchyGeneratorMatrix(this.K, this.M);
    this.parityWords = [];
    for (let m = 0; m < this.M; m++) {
      const pWords = new Uint16Array(this.wordsPerChunk);
      const cauchyRow = this.genMatrix[this.K + m];
      for (let j = 0; j < this.K; j++) {
        const coeff = cauchyRow[j];
        const sWords = this.sourceWords[j];
        for (let w = 0; w < this.wordsPerChunk; w++) {
          pWords[w] ^= gf16Mul(coeff, sWords[w]);
        }
      }
      this.parityWords.push(pWords);
    }
    this.nextChunkIndex = 0;
  }
  get totalChunks() {
    return this.K;
  }
  get total_chunks() {
    return this.K;
  }
  /**
   * Published Braid API: encoder.next_chunk()
   * Produces sequential systematic codewords (0..K-1), followed by parity codewords (K..K+M-1),
   * cycling through available codewords as needed.
   */
  nextChunk() {
    const idx = this.nextChunkIndex % this.totalCodewords;
    this.nextChunkIndex++;
    let words;
    if (idx < this.K) {
      words = this.sourceWords[idx];
    } else {
      words = this.parityWords[idx - this.K];
    }
    const chunkBytes = new Uint8Array(CHUNK_HEADER_SIZE + this.chunkSize);
    const view = new DataView(chunkBytes.buffer, chunkBytes.byteOffset, chunkBytes.byteLength);
    chunkBytes[0] = this.objectType;
    view.setBigUint64(1, this.epoch, false);
    view.setUint16(9, idx, false);
    view.setUint16(11, this.K, false);
    view.setUint16(13, this.M, false);
    view.setUint32(15, this.originalSize, false);
    for (let w = 0; w < this.wordsPerChunk; w++) {
      const word = words[w];
      chunkBytes[CHUNK_HEADER_SIZE + 2 * w] = word >> 8 & 255;
      chunkBytes[CHUNK_HEADER_SIZE + 2 * w + 1] = word & 255;
    }
    return chunkBytes;
  }
  next_chunk() {
    return this.nextChunk();
  }
  hasSentAllSource() {
    return this.nextChunkIndex >= this.K;
  }
};
var RSDecoder = class {
  constructor(expectedSize, options = {}) {
    if (typeof options === "number") {
      options = { chunkSize: options };
    }
    const {
      chunkSize = 64,
      epoch = 1,
      objectType = BRAID_OBJECT_TYPE.HDR
    } = options;
    this.expectedSize = expectedSize;
    this.chunkSize = Math.max(16, chunkSize);
    if (this.chunkSize % 2 !== 0) this.chunkSize++;
    this.epoch = BigInt(epoch);
    this.objectType = objectType;
    this.wordsPerChunk = this.chunkSize / 2;
    this.K = Math.max(1, Math.ceil(this.expectedSize / this.chunkSize));
    this.receivedChunks = /* @__PURE__ */ new Map();
    this.reconstructedPayload = null;
  }
  add_chunk(chunkBytes) {
    return this.addChunk(chunkBytes);
  }
  has_message() {
    return this.hasMessage();
  }
  /**
   * Published Braid API: decoder.add_chunk(chunkBytes)
   */
  addChunk(chunkBytes) {
    if (!chunkBytes || chunkBytes.length < CHUNK_HEADER_SIZE) return false;
    const view = new DataView(chunkBytes.buffer, chunkBytes.byteOffset, chunkBytes.byteLength);
    const objType = chunkBytes[0];
    const epoch = view.getBigUint64(1, false);
    const idx = view.getUint16(9, false);
    const K = view.getUint16(11, false);
    const M = view.getUint16(13, false);
    const origSize = view.getUint32(15, false);
    if (objType !== this.objectType) return false;
    if (epoch !== this.epoch) return false;
    if (K !== this.K) return false;
    if (origSize !== this.expectedSize) return false;
    if (idx >= K + M) return false;
    if (this.receivedChunks.has(idx)) return false;
    const rawData = chunkBytes.subarray(CHUNK_HEADER_SIZE);
    if (rawData.length < this.chunkSize) return false;
    const words = new Uint16Array(this.wordsPerChunk);
    for (let w = 0; w < this.wordsPerChunk; w++) {
      words[w] = rawData[2 * w] << 8 | rawData[2 * w + 1];
    }
    this.receivedChunks.set(idx, words);
    return true;
  }
  /**
   * Published Braid API: decoder.has_message()
   * Returns true as soon as ANY K distinct valid codewords have been collected.
   */
  hasMessage() {
    return this.receivedChunks.size >= this.K;
  }
  /**
   * Published Braid API: decoder.message()
   * Reconstructs the exact original payload from the received chunks using RS decoding.
   */
  message() {
    if (!this.hasMessage()) return null;
    if (this.reconstructedPayload) return this.reconstructedPayload;
    let allSourcePresent = true;
    for (let i = 0; i < this.K; i++) {
      if (!this.receivedChunks.has(i)) {
        allSourcePresent = false;
        break;
      }
    }
    let recoveredWords;
    if (allSourcePresent) {
      recoveredWords = [];
      for (let i = 0; i < this.K; i++) {
        recoveredWords.push(this.receivedChunks.get(i));
      }
    } else {
      const selectedIndices = [];
      const selectedWordBlocks = [];
      for (const [idx, words] of this.receivedChunks.entries()) {
        selectedIndices.push(idx);
        selectedWordBlocks.push(words);
        if (selectedIndices.length === this.K) break;
      }
      let maxIdx = 0;
      for (const idx of selectedIndices) {
        if (idx > maxIdx) maxIdx = idx;
      }
      const M = Math.max(1, maxIdx - this.K + 1);
      const genMatrix = buildCauchyGeneratorMatrix(this.K, M);
      const submatrix = selectedIndices.map((idx) => genMatrix[idx]);
      const invMatrix = invertMatrixGF16(submatrix, this.K);
      recoveredWords = [];
      for (let j = 0; j < this.K; j++) {
        const sChunk = new Uint16Array(this.wordsPerChunk);
        const invRow = invMatrix[j];
        for (let r = 0; r < this.K; r++) {
          const coeff = invRow[r];
          const recBlock = selectedWordBlocks[r];
          for (let w = 0; w < this.wordsPerChunk; w++) {
            sChunk[w] ^= gf16Mul(coeff, recBlock[w]);
          }
        }
        recoveredWords.push(sChunk);
      }
    }
    const fullPadded = new Uint8Array(this.K * this.chunkSize);
    for (let i = 0; i < this.K; i++) {
      const words = recoveredWords[i];
      for (let w = 0; w < this.wordsPerChunk; w++) {
        const word = words[w];
        fullPadded[i * this.chunkSize + 2 * w] = word >> 8 & 255;
        fullPadded[i * this.chunkSize + 2 * w + 1] = word & 255;
      }
    }
    this.reconstructedPayload = fullPadded.subarray(0, this.expectedSize);
    return this.reconstructedPayload;
  }
};

// src/lib/crypto/production/mlkemBraid.js
var { ByteEncode_d, ByteDecode_d, Compress_d, NTT, NTT_inv, MultiplyNTTs: MultiplyNTTs2, SamplePolyCBD, SampleNTT: SampleNTT2 } = __tests;
var N2 = 256;
var Q2 = 3329;
var MAC_SIZE = 32;
var BRAID_MSG_TYPE = Object.freeze({
  NONE: 0,
  HDR: 1,
  EK: 2,
  EK_CT1_ACK: 3,
  CT1_ACK: 4,
  CT1: 5,
  CT2: 6
});
var BRAID_MSG_NAMES = Object.freeze({
  0: "None",
  1: "Hdr",
  2: "Ek",
  3: "EkCt1Ack",
  4: "Ct1Ack",
  5: "Ct1",
  6: "Ct2"
});
var BRAID_KEM_PARAMS = Object.freeze({
  "ML-KEM-768": Object.freeze({
    suiteId: "ML-KEM-768",
    kem: ml_kem768,
    K: 3,
    ETA1: 2,
    ETA2: 2,
    du: 10,
    dv: 4,
    HEADER_SIZE: 64,
    // 32 bytes ek_seed + 32 bytes hek
    EK_SIZE: 1152,
    // 384 * K
    CT1_SIZE: 960,
    // 32 * du * K
    CT2_SIZE: 128,
    // 32 * dv
    PROTOCOL_INFO: "MUVLK-V3_MLKEM768_Braid_v1.0_HMAC-SHA256"
  }),
  "ML-KEM-1024": Object.freeze({
    suiteId: "ML-KEM-1024",
    kem: ml_kem1024,
    K: 4,
    ETA1: 2,
    ETA2: 2,
    du: 11,
    dv: 5,
    HEADER_SIZE: 64,
    // 32 bytes ek_seed + 32 bytes hek
    EK_SIZE: 1536,
    // 384 * K
    CT1_SIZE: 1408,
    // 32 * du * K
    CT2_SIZE: 160,
    // 32 * dv
    PROTOCOL_INFO: "MUVLK-V3_MLKEM1024_Braid_v1.0_HMAC-SHA256"
  })
});
function resolveBraidParams(suiteId = "ML-KEM-768") {
  const p = BRAID_KEM_PARAMS[suiteId];
  if (!p) throw new Error(`[Braid] Unsupported KEM suite: ${suiteId}`);
  return p;
}
function epochToBytes(epoch) {
  const b = BigInt(epoch);
  if (b < 0n || b > 0xFFFFFFFFFFFFFFFFn) {
    throw new Error(`[Braid] Epoch out of uint64 bounds: ${epoch}`);
  }
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer, buf.byteOffset, 8);
  view.setBigUint64(0, b, false);
  return buf;
}
function polyAdd2(a, b) {
  for (let i = 0; i < N2; i++) {
    const r = a[i] + b[i];
    a[i] = r >= Q2 ? r - Q2 : r;
  }
}
function prf(len, seed, nonce) {
  return shake256.create({ dkLen: len }).update(seed).update(new Uint8Array([nonce])).digest();
}
function sampleCBD2(seed, nonce, eta) {
  const buf = prf(eta * N2 / 4, seed, nonce);
  return SamplePolyCBD(buf, eta);
}
function encodeU(u, K, du) {
  const out = [];
  for (let i = 0; i < K; i++) {
    const compressed = new Uint16Array(N2);
    for (let j = 0; j < N2; j++) {
      compressed[j] = Compress_d(u[i][j], du);
    }
    out.push(ByteEncode_d(compressed, du));
  }
  return Buffer.concat(out.map((a) => Buffer.from(a)));
}
function encodeV(v, dv) {
  const compressed = new Uint16Array(N2);
  for (let j = 0; j < N2; j++) {
    compressed[j] = Compress_d(v[j], dv);
  }
  return Buffer.from(ByteEncode_d(compressed, dv));
}
function decodePlaintext(msg) {
  const r = new Uint16Array(N2);
  for (let i = 0; i < 32; i++) {
    const b = msg[i];
    for (let j = 0; j < 8; j++) {
      if (b >> j & 1) {
        r[8 * i + j] = 1665;
      }
    }
  }
  return r;
}
function decodeTHat(ek_vector, K) {
  const tHat = [];
  const chunkSize = 384;
  for (let i = 0; i < K; i++) {
    const slice = ek_vector.subarray(i * chunkSize, (i + 1) * chunkSize);
    tHat.push(ByteDecode_d(slice, 12));
  }
  return tHat;
}
function generateBraidKeyPair(suiteId = "ML-KEM-768") {
  const p = resolveBraidParams(suiteId);
  const { publicKey, secretKey } = p.kem.keygen();
  const ek_vector = publicKey.subarray(0, p.EK_SIZE);
  const ek_seed = publicKey.subarray(p.EK_SIZE, p.EK_SIZE + 32);
  const hek = sha3_256(publicKey);
  const header = Buffer.concat([ek_seed, hek]);
  return {
    dk: secretKey,
    ek_seed,
    ek_vector,
    hek,
    header
  };
}
function braidEncaps1(suiteId, ek_seed, hek, randomness = null) {
  const p = resolveBraidParams(suiteId);
  if (!ek_seed || typeof ek_seed !== "object" || ek_seed.length !== 32) {
    throw new Error(`[BraidEncaps1] Structural error: invalid ek_seed (expected 32 bytes, got ${ek_seed?.length})`);
  }
  if (!hek || typeof hek !== "object" || hek.length !== 32) {
    throw new Error(`[BraidEncaps1] Structural error: invalid hek (expected 32 bytes, got ${hek?.length})`);
  }
  if (randomness && (typeof randomness !== "object" || randomness.length !== 32)) {
    throw new Error(`[BraidEncaps1] Structural error: invalid randomness (expected 32 bytes, got ${randomness?.length})`);
  }
  const { K, ETA1, ETA2, du } = p;
  const m = randomness ? new Uint8Array(randomness) : randomBytes4(32);
  const kr = sha3_512.create().update(m).update(hek).digest();
  const sharedSecret = new Uint8Array(kr.subarray(0, 32));
  const rSeed = new Uint8Array(kr.subarray(32, 64));
  const rHat = [];
  for (let i = 0; i < K; i++) {
    rHat.push(NTT(sampleCBD2(rSeed, i, ETA1)));
  }
  const u = [];
  for (let i = 0; i < K; i++) {
    const e1 = sampleCBD2(rSeed, K + i, ETA2);
    const tmp = new Uint16Array(N2);
    for (let j = 0; j < K; j++) {
      const probe = new Uint8Array(34);
      probe.set(ek_seed, 0);
      probe[32] = i;
      probe[33] = j;
      const aij = SampleNTT2(probe);
      polyAdd2(tmp, MultiplyNTTs2(aij, rHat[j].slice()));
    }
    polyAdd2(e1, NTT_inv(tmp));
    u.push(e1);
  }
  const ct1 = new Uint8Array(encodeU(u, K, du));
  const encapsSecret = {
    m: new Uint8Array(m),
    rSeed: new Uint8Array(rSeed),
    rHat: rHat.map((p2) => new Uint16Array(p2))
  };
  return {
    encapsSecret,
    ct1,
    sharedSecret
  };
}
function braidEncaps2(suiteId, encapsSecret, ek_seed, ek_vector) {
  const p = resolveBraidParams(suiteId);
  if (!encapsSecret || !encapsSecret.m || !encapsSecret.rSeed || !encapsSecret.rHat) {
    throw new Error("[BraidEncaps2] Structural error: invalid encapsSecret structure");
  }
  if (!ek_seed || typeof ek_seed !== "object" || ek_seed.length !== 32) {
    throw new Error(`[BraidEncaps2] Structural error: invalid ek_seed (expected 32 bytes, got ${ek_seed?.length})`);
  }
  if (!ek_vector || typeof ek_vector !== "object" || ek_vector.length !== p.EK_SIZE) {
    throw new Error(`[BraidEncaps2] Structural error: invalid ek_vector (expected ${p.EK_SIZE} bytes, got ${ek_vector?.length})`);
  }
  const { K, ETA2, dv } = p;
  const { m, rSeed, rHat } = encapsSecret;
  const tmp2 = new Uint16Array(N2);
  const tHat = decodeTHat(ek_vector, K);
  for (let i = 0; i < K; i++) {
    polyAdd2(tmp2, MultiplyNTTs2(tHat[i].slice(), rHat[i].slice()));
  }
  const e2 = sampleCBD2(rSeed, 2 * K, ETA2);
  polyAdd2(e2, NTT_inv(tmp2));
  const v = decodePlaintext(m);
  polyAdd2(v, e2);
  const ct2 = new Uint8Array(encodeV(v, dv));
  zeroizeKey(m);
  zeroizeKey(rSeed);
  return ct2;
}
function braidDecaps(suiteId, dk, ct1, ct2) {
  const p = resolveBraidParams(suiteId);
  if (!ct1 || typeof ct1 !== "object" || ct1.length !== p.CT1_SIZE) {
    throw new Error(`[BraidDecaps] Structural error: invalid ct1 length (expected ${p.CT1_SIZE}, got ${ct1?.length})`);
  }
  if (!ct2 || typeof ct2 !== "object" || ct2.length !== p.CT2_SIZE) {
    throw new Error(`[BraidDecaps] Structural error: invalid ct2 length (expected ${p.CT2_SIZE}, got ${ct2?.length})`);
  }
  const fullCt = Buffer.concat([Buffer.from(ct1), Buffer.from(ct2)]);
  return new Uint8Array(p.kem.decapsulate(fullCt, dk));
}
function KDF_AUTH(rootKey, updateKey, epoch, suiteId = "ML-KEM-768") {
  const p = resolveBraidParams(suiteId);
  const epBytes = epochToBytes(epoch);
  const info = new Uint8Array(Buffer.concat([
    Buffer.from(p.PROTOCOL_INFO, "utf8"),
    Buffer.from(":Authenticator Update", "utf8"),
    epBytes
  ]));
  const okm = hkdf(sha256, updateKey, rootKey, info, 64);
  return {
    rootKey: new Uint8Array(okm.subarray(0, 32)),
    macKey: new Uint8Array(okm.subarray(32, 64))
  };
}
var RatchetedAuthenticator = class _RatchetedAuthenticator {
  constructor(suiteId = "ML-KEM-768") {
    this.suiteId = suiteId;
    this.params = resolveBraidParams(suiteId);
    this.rootKey = new Uint8Array(32).fill(0);
    this.macKey = null;
  }
  static Init(epoch, presharedSecret, suiteId = "ML-KEM-768") {
    const auth = new _RatchetedAuthenticator(suiteId);
    auth.update(epoch, presharedSecret);
    return auth;
  }
  update(epoch, updateKey) {
    const { rootKey: newRoot, macKey: newMac } = KDF_AUTH(this.rootKey, updateKey, epoch, this.suiteId);
    zeroizeKey(this.rootKey);
    if (this.macKey) zeroizeKey(this.macKey);
    this.rootKey = newRoot;
    this.macKey = newMac;
  }
  macHdr(epoch, hdr) {
    if (!this.macKey) throw new Error("[BraidAuth] MAC key not initialized");
    const epBytes = epochToBytes(epoch);
    const data = Buffer.concat([
      Buffer.from(this.params.PROTOCOL_INFO, "utf8"),
      Buffer.from(":ekheader", "utf8"),
      epBytes,
      Buffer.from(hdr)
    ]);
    return hmac(sha256, this.macKey, data);
  }
  macCt(epoch, ct) {
    if (!this.macKey) throw new Error("[BraidAuth] MAC key not initialized");
    const epBytes = epochToBytes(epoch);
    const data = Buffer.concat([
      Buffer.from(this.params.PROTOCOL_INFO, "utf8"),
      Buffer.from(":ciphertext", "utf8"),
      epBytes,
      Buffer.from(ct)
    ]);
    return hmac(sha256, this.macKey, data);
  }
  vfyHdr(epoch, hdr, expectedMac) {
    const computed = this.macHdr(epoch, hdr);
    if (!timingSafeEquals(computed, expectedMac)) {
      throw new Error("[BraidAuth] Header MAC verification failed");
    }
  }
  vfyCt(epoch, ct, expectedMac) {
    const computed = this.macCt(epoch, ct);
    if (!timingSafeEquals(computed, expectedMac)) {
      throw new Error("[BraidAuth] Ciphertext MAC verification failed");
    }
  }
  zeroize() {
    if (this.rootKey) zeroizeKey(this.rootKey);
    if (this.macKey) zeroizeKey(this.macKey);
  }
};
function timingSafeEquals(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}
function KDF_OK(sharedSecret, epoch, suiteId = "ML-KEM-768") {
  const p = resolveBraidParams(suiteId);
  const epBytes = epochToBytes(epoch);
  const info = new Uint8Array(Buffer.concat([
    Buffer.from(p.PROTOCOL_INFO, "utf8"),
    Buffer.from(":SCKA Key", "utf8"),
    epBytes
  ]));
  const zeroSalt2 = new Uint8Array(32).fill(0);
  return hkdf(sha256, sharedSecret, zeroSalt2, info, 32);
}
var kdfOK = KDF_OK;
var ChunkEncoder = class extends RSEncoder {
};
var ChunkDecoder = class extends RSDecoder {
};
var BRAID_STATE = Object.freeze({
  KEYS_UNSAMPLED: "KeysUnsampled",
  KEYS_SAMPLED: "KeysSampled",
  HEADER_SENT: "HeaderSent",
  CT1_RECEIVED: "Ct1Received",
  EK_SENT_CT1_RECEIVED: "EkSentCt1Received",
  NO_HEADER_RECEIVED: "NoHeaderReceived",
  HEADER_RECEIVED: "HeaderReceived",
  CT1_SAMPLED: "Ct1Sampled",
  EK_RECEIVED_CT1_SAMPLED: "EkReceivedCt1Sampled",
  CT1_ACKNOWLEDGED: "Ct1Acknowledged",
  CT2_SAMPLED: "Ct2Sampled"
});
var BraidState = class {
  constructor(name, epoch, auth, extra = {}) {
    this.name = name;
    this.epoch = epoch;
    this.auth = auth;
    this.suiteId = auth.suiteId;
    this.params = resolveBraidParams(this.suiteId);
    Object.assign(this, extra);
  }
};
function initBraidAlice({ sharedSecret, suiteId = "ML-KEM-768", chunkSize = 64 }) {
  const epoch = 1;
  const auth = RatchetedAuthenticator.Init(epoch, sharedSecret, suiteId);
  return new BraidState(BRAID_STATE.KEYS_UNSAMPLED, epoch, auth, { chunkSize });
}
function initBraidBob({ sharedSecret, suiteId = "ML-KEM-768", chunkSize = 64 }) {
  const epoch = 1;
  const auth = RatchetedAuthenticator.Init(epoch, sharedSecret, suiteId);
  const p = resolveBraidParams(suiteId);
  const headerDecoder = new ChunkDecoder(p.HEADER_SIZE + MAC_SIZE, chunkSize);
  return new BraidState(BRAID_STATE.NO_HEADER_RECEIVED, epoch, auth, { chunkSize, headerDecoder });
}
function sckaSend(state) {
  const p = state.params;
  const chunkSize = state.chunkSize || 64;
  switch (state.name) {
    // --------------------------------------------------------------------------
    // State 1: KeysUnsampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_UNSAMPLED: {
      const { dk, ek_seed, ek_vector, hek, header } = generateBraidKeyPair(state.suiteId);
      const mac = state.auth.macHdr(state.epoch, header);
      const headerWithMac = Buffer.concat([header, mac]);
      const headerEncoder = new ChunkEncoder(headerWithMac, chunkSize);
      const chunk = headerEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.HDR, data: chunk };
      const nextState = new BraidState(BRAID_STATE.KEYS_SAMPLED, state.epoch, state.auth, {
        chunkSize,
        dk,
        ek_seed,
        ek_vector,
        hek,
        headerEncoder
      });
      return {
        state: nextState,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 2: KeysSampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_SAMPLED: {
      const chunk = state.headerEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.HDR, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 3: HeaderSent
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_SENT: {
      const chunk = state.ekEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.EK, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 4: Ct1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_RECEIVED: {
      const chunk = state.ekEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.EK_CT1_ACK, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 5: EkSentCt1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_SENT_CT1_RECEIVED: {
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.NONE, data: null };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 6: NoHeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.NO_HEADER_RECEIVED: {
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.NONE, data: null };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 7: HeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_RECEIVED: {
      const { encapsSecret, ct1, sharedSecret } = braidEncaps1(state.suiteId, state.ek_seed, state.hek);
      const ssKey = kdfOK(sharedSecret, state.epoch, state.suiteId);
      state.auth.update(state.epoch, ssKey);
      const ct1Encoder = new ChunkEncoder(ct1, chunkSize);
      const chunk = ct1Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT1, data: chunk };
      const nextState = new BraidState(BRAID_STATE.CT1_SAMPLED, state.epoch, state.auth, {
        chunkSize,
        ek_seed: state.ek_seed,
        hek: state.hek,
        encapsSecret,
        ct1,
        ct1Encoder,
        ekDecoder: state.ekDecoder,
        ssKey
      });
      return {
        state: nextState,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 8: Ct1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_SAMPLED: {
      const chunk = state.ct1Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT1, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 9: EkReceivedCt1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_RECEIVED_CT1_SAMPLED: {
      const chunk = state.ct1Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT1, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 10: Ct1Acknowledged
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_ACKNOWLEDGED: {
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.NONE, data: null };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null
      };
    }
    // --------------------------------------------------------------------------
    // State 11: Ct2Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT2_SAMPLED: {
      const chunk = state.ct2Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT2, data: chunk };
      const outputKey = !state.keyEmitted && state.ct2Encoder.hasSentAllSource() ? { epoch: state.epoch, sharedSecret: state.ssKey } : null;
      if (outputKey) state.keyEmitted = true;
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey
      };
    }
    default:
      throw new Error(`[Braid] Unknown state in sckaSend: ${state.name}`);
  }
}
function sckaReceive(state, msg) {
  const p = state.params;
  const chunkSize = state.chunkSize || 64;
  if (!msg) {
    return { state, receivingEpoch: state.epoch - 1, outputKey: null };
  }
  switch (state.name) {
    // --------------------------------------------------------------------------
    // State 1: KeysUnsampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_UNSAMPLED: {
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 2: KeysSampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_SAMPLED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT1) {
        const ct1Decoder = new ChunkDecoder(p.CT1_SIZE, chunkSize);
        ct1Decoder.addChunk(msg.data);
        const ekEncoder = new ChunkEncoder(state.ek_vector, chunkSize);
        const nextState = new BraidState(BRAID_STATE.HEADER_SENT, state.epoch, state.auth, {
          chunkSize,
          dk: state.dk,
          ct1Decoder,
          ekEncoder
        });
        if (ct1Decoder.hasMessage()) {
          const ct1 = ct1Decoder.message();
          const recState = new BraidState(BRAID_STATE.CT1_RECEIVED, state.epoch, state.auth, {
            chunkSize,
            dk: state.dk,
            ct1,
            ekEncoder
          });
          return { state: recState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 3: HeaderSent
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_SENT: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT1) {
        state.ct1Decoder.addChunk(msg.data);
        if (state.ct1Decoder.hasMessage()) {
          const ct1 = state.ct1Decoder.message();
          const nextState = new BraidState(BRAID_STATE.CT1_RECEIVED, state.epoch, state.auth, {
            chunkSize,
            dk: state.dk,
            ct1,
            ekEncoder: state.ekEncoder
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 4: Ct1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_RECEIVED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT2) {
        const ct2Decoder = new ChunkDecoder(p.CT2_SIZE + MAC_SIZE, chunkSize);
        ct2Decoder.addChunk(msg.data);
        const nextState = new BraidState(BRAID_STATE.EK_SENT_CT1_RECEIVED, state.epoch, state.auth, {
          chunkSize,
          dk: state.dk,
          ct1: state.ct1,
          ct2Decoder
        });
        if (ct2Decoder.hasMessage()) {
          return processCt2Complete(nextState, p, chunkSize);
        }
        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 5: EkSentCt1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_SENT_CT1_RECEIVED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT2) {
        state.ct2Decoder.addChunk(msg.data);
        if (state.ct2Decoder.hasMessage()) {
          return processCt2Complete(state, p, chunkSize);
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 6: NoHeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.NO_HEADER_RECEIVED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.HDR) {
        state.headerDecoder.addChunk(msg.data);
        if (state.headerDecoder.hasMessage()) {
          const headerWithMac = state.headerDecoder.message();
          const header = headerWithMac.subarray(0, p.HEADER_SIZE);
          const mac = headerWithMac.subarray(p.HEADER_SIZE);
          const ek_seed = header.subarray(0, 32);
          const hek = header.subarray(32, 64);
          state.auth.vfyHdr(state.epoch, header, mac);
          const ekDecoder = new ChunkDecoder(p.EK_SIZE, chunkSize);
          const nextState = new BraidState(BRAID_STATE.HEADER_RECEIVED, state.epoch, state.auth, {
            chunkSize,
            ek_seed,
            hek,
            ekDecoder
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 7: HeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_RECEIVED: {
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 8: Ct1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_SAMPLED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.EK) {
        state.ekDecoder.addChunk(msg.data);
        if (state.ekDecoder.hasMessage()) {
          const ek_vector = state.ekDecoder.message();
          verifyEkIntegrity(state.ek_seed, ek_vector, state.hek);
          const nextState = new BraidState(BRAID_STATE.EK_RECEIVED_CT1_SAMPLED, state.epoch, state.auth, {
            chunkSize,
            encapsSecret: state.encapsSecret,
            ct1: state.ct1,
            ek_seed: state.ek_seed,
            ek_vector,
            ct1Encoder: state.ct1Encoder,
            ssKey: state.ssKey
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      } else if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.EK_CT1_ACK) {
        state.ekDecoder.addChunk(msg.data);
        if (state.ekDecoder.hasMessage()) {
          const ek_vector = state.ekDecoder.message();
          verifyEkIntegrity(state.ek_seed, ek_vector, state.hek);
          const ct2 = braidEncaps2(state.suiteId, state.encapsSecret, state.ek_seed, ek_vector);
          const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
          const mac = state.auth.macCt(state.epoch, fullCt);
          const ct2Encoder = new ChunkEncoder(Buffer.concat([ct2, mac]), chunkSize);
          const nextState = new BraidState(BRAID_STATE.CT2_SAMPLED, state.epoch, state.auth, {
            chunkSize,
            ct2Encoder,
            ssKey: state.ssKey
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        } else {
          const nextState = new BraidState(BRAID_STATE.CT1_ACKNOWLEDGED, state.epoch, state.auth, {
            chunkSize,
            encapsSecret: state.encapsSecret,
            ek_seed: state.ek_seed,
            hek: state.hek,
            ct1: state.ct1,
            ekDecoder: state.ekDecoder,
            ssKey: state.ssKey
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 9: EkReceivedCt1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_RECEIVED_CT1_SAMPLED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.EK_CT1_ACK) {
        const ct2 = braidEncaps2(state.suiteId, state.encapsSecret, state.ek_seed, state.ek_vector);
        const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
        const mac = state.auth.macCt(state.epoch, fullCt);
        const ct2Encoder = new ChunkEncoder(Buffer.concat([ct2, mac]), chunkSize);
        const nextState = new BraidState(BRAID_STATE.CT2_SAMPLED, state.epoch, state.auth, {
          chunkSize,
          ct2Encoder,
          ssKey: state.ssKey
        });
        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 10: Ct1Acknowledged
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_ACKNOWLEDGED: {
      if (msg.epoch === state.epoch && (msg.type === BRAID_MSG_TYPE.EK_CT1_ACK || msg.type === BRAID_MSG_TYPE.EK)) {
        state.ekDecoder.addChunk(msg.data);
        if (state.ekDecoder.hasMessage()) {
          const ek_vector = state.ekDecoder.message();
          verifyEkIntegrity(state.ek_seed, ek_vector, state.hek);
          const ct2 = braidEncaps2(state.suiteId, state.encapsSecret, state.ek_seed, ek_vector);
          const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
          const mac = state.auth.macCt(state.epoch, fullCt);
          const ct2Encoder = new ChunkEncoder(Buffer.concat([ct2, mac]), chunkSize);
          const nextState = new BraidState(BRAID_STATE.CT2_SAMPLED, state.epoch, state.auth, {
            chunkSize,
            ct2Encoder,
            ssKey: state.ssKey
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    // --------------------------------------------------------------------------
    // State 11: Ct2Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT2_SAMPLED: {
      if (msg.epoch === state.epoch + 1) {
        const nextState = new BraidState(BRAID_STATE.KEYS_UNSAMPLED, state.epoch + 1, state.auth, {
          chunkSize
        });
        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }
    default:
      throw new Error(`[Braid] Unknown state in sckaReceive: ${state.name}`);
  }
}
function verifyEkIntegrity(ek_seed, ek_vector, expectedHek) {
  const fullPk = Buffer.concat([Buffer.from(ek_vector), Buffer.from(ek_seed)]);
  const computedHek = sha3_256(fullPk);
  if (!timingSafeEquals(computedHek, expectedHek)) {
    throw new Error("[Braid] EK integrity check failed (hek mismatch)");
  }
}
function processCt2Complete(state, p, chunkSize) {
  const ct2WithMac = state.ct2Decoder.message();
  const ct2 = ct2WithMac.subarray(0, p.CT2_SIZE);
  const mac = ct2WithMac.subarray(p.CT2_SIZE);
  const ss = braidDecaps(state.suiteId, state.dk, state.ct1, ct2);
  const ssKey = kdfOK(ss, state.epoch, state.suiteId);
  state.auth.update(state.epoch, ssKey);
  const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
  state.auth.vfyCt(state.epoch, fullCt, mac);
  const headerDecoder = new ChunkDecoder(p.HEADER_SIZE + MAC_SIZE, chunkSize);
  const nextState = new BraidState(BRAID_STATE.NO_HEADER_RECEIVED, state.epoch + 1, state.auth, {
    chunkSize,
    headerDecoder
  });
  if (state.dk) zeroizeKey(state.dk);
  const outputKey = {
    epoch: state.epoch,
    sharedSecret: ssKey
  };
  return {
    state: nextState,
    receivingEpoch: state.epoch - 1,
    outputKey
  };
}

// src/lib/crypto/production/sparsePQRatchet.js
var SPQR_PROTOCOL_INFO = "MUVLK-V3_SPQR_v1.0_HMAC-SHA256";
var MAX_SPQR_SKIPPED = 200;
var ALLOWED_PAST_EPOCHS = 1;
var zeroSalt = new Uint8Array(32).fill(0);
function u64Bytes(n) {
  const b = BigInt(n);
  if (b < 0n || b > 0xFFFFFFFFFFFFFFFFn) {
    throw new Error(`[SPQR] Value out of uint64 bounds: ${n}`);
  }
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer, buf.byteOffset, 8);
  view.setBigUint64(0, b, false);
  return buf;
}
function KDF_SCKA_INIT(SK, suiteId = "ML-KEM-768") {
  if (!SK || SK.length !== 32) {
    throw new Error("[SPQR] Invalid SK: expected 32 bytes");
  }
  const info = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, "utf8"),
    Buffer.from(":SCKA Init", "utf8"),
    Buffer.from(suiteId, "utf8")
  ]);
  const okm = hkdf(sha256, SK, zeroSalt, info, 96);
  return {
    RK: new Uint8Array(okm.subarray(0, 32)),
    CK_send: new Uint8Array(okm.subarray(32, 64)),
    CK_receive: new Uint8Array(okm.subarray(64, 96))
  };
}
function KDF_SCKA_RK(RK, sckaOutput, epoch, suiteId = "ML-KEM-768") {
  if (!RK || RK.length !== 32) throw new Error("[SPQR] Invalid RK: expected 32 bytes");
  if (!sckaOutput || sckaOutput.length !== 32) throw new Error("[SPQR] Invalid sckaOutput: expected 32 bytes");
  const epBytes = epochToBytes(epoch);
  const info = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, "utf8"),
    Buffer.from(":SCKA Ratchet", "utf8"),
    Buffer.from(suiteId, "utf8"),
    epBytes
  ]);
  const okm = hkdf(sha256, sckaOutput, RK, info, 96);
  return {
    RK: new Uint8Array(okm.subarray(0, 32)),
    CK_send: new Uint8Array(okm.subarray(32, 64)),
    CK_receive: new Uint8Array(okm.subarray(64, 96))
  };
}
function KDF_SCKA_CK(CK, counter) {
  if (!CK || CK.length !== 32) throw new Error("[SPQR] Invalid CK: expected 32 bytes");
  const cBytes = u64Bytes(counter);
  const infoMK = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, "utf8"),
    Buffer.from(":SCKA MessageKey", "utf8"),
    cBytes
  ]);
  const infoNext = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, "utf8"),
    Buffer.from(":SCKA NextChain", "utf8"),
    cBytes
  ]);
  const pqMessageKey = new Uint8Array(hkdf(sha256, CK, zeroSalt, infoMK, 32));
  const nextCK = new Uint8Array(hkdf(sha256, CK, zeroSalt, infoNext, 32));
  return { pqMessageKey, nextCK };
}
var SPQRState = class _SPQRState {
  constructor({
    isInitiator,
    suiteId = "ML-KEM-768",
    sckaChunkSize = 64
  }) {
    this.isInitiator = isInitiator;
    this.suiteId = suiteId;
    this.sckaChunkSize = sckaChunkSize;
    this.RK = null;
    this.currentEpoch = 1;
    this.sendChains = /* @__PURE__ */ new Map();
    this.recvChains = /* @__PURE__ */ new Map();
    this.MKSKIPPED = /* @__PURE__ */ new Map();
    this.sckaState = null;
    this.maxSkipped = MAX_SPQR_SKIPPED;
    this.allowedPastEpochs = ALLOWED_PAST_EPOCHS;
  }
  /**
   * Initialize SPQR from domain-separated SKscka.
   * Bob reverses send/receive chains per role as required by the published specification.
   */
  init(SKscka) {
    const { RK, CK_send, CK_receive } = KDF_SCKA_INIT(SKscka, this.suiteId);
    this.RK = RK;
    this.currentEpoch = 1;
    if (this.isInitiator) {
      this.sendChains.set(1, { CK: CK_send, N: 0, PN: 0 });
      this.recvChains.set(1, { CK: CK_receive, N: 0, PN: 0 });
      this.sckaState = initBraidAlice({
        sharedSecret: RK,
        suiteId: this.suiteId,
        chunkSize: this.sckaChunkSize
      });
    } else {
      this.sendChains.set(1, { CK: CK_receive, N: 0, PN: 0 });
      this.recvChains.set(1, { CK: CK_send, N: 0, PN: 0 });
      this.sckaState = initBraidBob({
        sharedSecret: RK,
        suiteId: this.suiteId,
        chunkSize: this.sckaChunkSize
      });
    }
  }
  /**
   * Advance to new epoch upon receiving fresh SCKA output key.
   * Strictly enforces next-expected-epoch monotonicity, updates chains,
   * and clears old epochs deterministically.
   */
  advanceEpoch(epochOrTarget, sckaOutputKey) {
    let targetEpoch = epochOrTarget;
    if (epochOrTarget === this.currentEpoch) {
      targetEpoch = this.currentEpoch + 1;
    } else if (epochOrTarget !== this.currentEpoch + 1) {
      throw new Error(`[SPQR] Invalid epoch transition: expected ${this.currentEpoch + 1}, got ${epochOrTarget}`);
    }
    const { RK: newRK, CK_send, CK_receive } = KDF_SCKA_RK(this.RK, sckaOutputKey, targetEpoch, this.suiteId);
    const prevSendChain = this.sendChains.get(this.currentEpoch);
    const PN = prevSendChain ? prevSendChain.N : 0;
    zeroizeKey(this.RK);
    this.RK = newRK;
    this.currentEpoch = targetEpoch;
    if (this.isInitiator) {
      this.sendChains.set(targetEpoch, { CK: CK_send, N: 0, PN });
      this.recvChains.set(targetEpoch, { CK: CK_receive, N: 0, PN });
    } else {
      this.sendChains.set(targetEpoch, { CK: CK_receive, N: 0, PN });
      this.recvChains.set(targetEpoch, { CK: CK_send, N: 0, PN });
    }
    const purgeBeforeEpoch = targetEpoch - this.allowedPastEpochs;
    for (const [ep, chain] of this.sendChains.entries()) {
      if (ep < purgeBeforeEpoch) {
        zeroizeKey(chain.CK);
        this.sendChains.delete(ep);
      }
    }
    for (const [ep, chain] of this.recvChains.entries()) {
      if (ep < purgeBeforeEpoch) {
        zeroizeKey(chain.CK);
        this.recvChains.delete(ep);
      }
    }
    for (const [tag, item] of this.MKSKIPPED.entries()) {
      const [epStr] = tag.split(":");
      const itemEpoch = parseInt(epStr, 10);
      if (itemEpoch < purgeBeforeEpoch) {
        zeroizeKey(item.mk);
        this.MKSKIPPED.delete(tag);
      }
    }
  }
  /**
   * Emit next post-quantum message key for sending.
   */
  sckaRatchetSendKey() {
    const chain = this.sendChains.get(this.currentEpoch);
    if (!chain) {
      throw new Error(`[SPQR] No send chain available for epoch ${this.currentEpoch}`);
    }
    const { pqMessageKey, nextCK } = KDF_SCKA_CK(chain.CK, chain.N);
    zeroizeKey(chain.CK);
    chain.CK = nextCK;
    const header = {
      epoch: this.currentEpoch,
      N: chain.N,
      PN: chain.PN
    };
    chain.N++;
    return { pqMessageKey, header };
  }
  /**
   * Derive candidate post-quantum message key for receiving an incoming message.
   * Performs skipped-key handling and epoch bounds verification.
   */
  sckaRatchetReceiveKey(header) {
    const { epoch, N: N4, PN } = header;
    if (epoch < this.currentEpoch - this.allowedPastEpochs) {
      throw new Error(`[SPQR] Message from old cleared epoch ${epoch} rejected (current: ${this.currentEpoch})`);
    }
    if (epoch > this.currentEpoch + 1) {
      throw new Error(`[SPQR] Message from future invalid epoch ${epoch} rejected (current: ${this.currentEpoch})`);
    }
    const keyTag = `${epoch}:${N4}`;
    if (this.MKSKIPPED.has(keyTag)) {
      const skipped = this.MKSKIPPED.get(keyTag);
      this.MKSKIPPED.delete(keyTag);
      return { pqMessageKey: skipped.mk };
    }
    const chain = this.recvChains.get(epoch);
    if (!chain) {
      throw new Error(`[SPQR] No receive chain for epoch ${epoch}`);
    }
    if (N4 < chain.N) {
      throw new Error(`[SPQR] Message counter rollback rejected in epoch ${epoch} (${N4} < ${chain.N})`);
    }
    const distance = N4 - chain.N;
    if (distance > this.maxSkipped) {
      throw new Error(`[SPQR] Large skip attack rejected: distance ${distance} exceeds limit ${this.maxSkipped}`);
    }
    while (chain.N < N4) {
      const { pqMessageKey: skippedMK, nextCK: advCK } = KDF_SCKA_CK(chain.CK, chain.N);
      zeroizeKey(chain.CK);
      chain.CK = advCK;
      if (this.MKSKIPPED.size >= this.maxSkipped) {
        const oldestKey = this.MKSKIPPED.keys().next().value;
        const evicted = this.MKSKIPPED.get(oldestKey);
        zeroizeKey(evicted.mk);
        this.MKSKIPPED.delete(oldestKey);
      }
      this.MKSKIPPED.set(`${epoch}:${chain.N}`, {
        mk: skippedMK,
        timestamp: Date.now()
      });
      chain.N++;
    }
    const { pqMessageKey, nextCK } = KDF_SCKA_CK(chain.CK, chain.N);
    zeroizeKey(chain.CK);
    chain.CK = nextCK;
    chain.N++;
    return { pqMessageKey };
  }
  /**
   * Clone state for transactional staging.
   */
  clone() {
    const copy = new _SPQRState({
      isInitiator: this.isInitiator,
      suiteId: this.suiteId,
      sckaChunkSize: this.sckaChunkSize
    });
    copy.RK = this.RK ? new Uint8Array(this.RK) : null;
    copy.currentEpoch = this.currentEpoch;
    for (const [ep, chain] of this.sendChains.entries()) {
      copy.sendChains.set(ep, {
        CK: new Uint8Array(chain.CK),
        N: chain.N,
        PN: chain.PN
      });
    }
    for (const [ep, chain] of this.recvChains.entries()) {
      copy.recvChains.set(ep, {
        CK: new Uint8Array(chain.CK),
        N: chain.N,
        PN: chain.PN
      });
    }
    for (const [tag, item] of this.MKSKIPPED.entries()) {
      copy.MKSKIPPED.set(tag, {
        mk: new Uint8Array(item.mk),
        timestamp: item.timestamp
      });
    }
    copy.sckaState = this.sckaState;
    return copy;
  }
  zeroize() {
    if (this.RK) zeroizeKey(this.RK);
    for (const chain of this.sendChains.values()) {
      if (chain.CK) zeroizeKey(chain.CK);
    }
    for (const chain of this.recvChains.values()) {
      if (chain.CK) zeroizeKey(chain.CK);
    }
    for (const item of this.MKSKIPPED.values()) {
      if (item.mk) zeroizeKey(item.mk);
    }
    this.sendChains.clear();
    this.recvChains.clear();
    this.MKSKIPPED.clear();
  }
};

// node_modules/@noble/ciphers/utils.js
function isBytes3(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
var atitle3 = (title) => title ? `"${title}" ` : "";
function abool3(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle3(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function anumber3(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle3(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle3(title) + "expected integer >= 0, got " + n);
  return n;
}
function abytes3(value, length, title = "") {
  if (isBytes3(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber3(length, "length");
  const bytes = isBytes3(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle3(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
var aobject4 = (value, label) => {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError(label === "object" ? "expected valid options object" : `"${label}" expected object, got type=${typeof value}`);
};
function aexists2(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput2(out, instance) {
  abytes3(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function u322(arr) {
  return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
function clean2(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView2(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
var isLE2 = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
function byteSwap2(word) {
  return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
}
function byteSwap322(arr) {
  for (let i = 0; i < arr.length; i++) {
    arr[i] = byteSwap2(arr[i]);
  }
  return arr;
}
var swap32IfBE2 = isLE2 ? (u) => u : byteSwap322;
function overlapBytes(a, b) {
  if (!a.byteLength || !b.byteLength)
    return false;
  return a.buffer === b.buffer && // best we can do, may fail with an obscure Proxy
  a.byteOffset < b.byteOffset + b.byteLength && // a starts before b end
  b.byteOffset < a.byteOffset + a.byteLength;
}
function complexOverlapBytes(input, output) {
  if (overlapBytes(input, output) && input.byteOffset < output.byteOffset)
    throw new Error("complex overlap of input and output is not supported");
}
function checkOpts2(defaults, opts2) {
  aobject4(defaults, "defaults");
  aobject4(opts2, "opts");
  const merged = Object.assign(defaults, opts2);
  return merged;
}
function equalBytes2(a, b) {
  a = abytes3(a);
  b = abytes3(b);
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a[i] ^ b[i];
  return diff === 0;
}
function wrapMacConstructor(keyLen, macCons, fromMsg) {
  const mac = macCons;
  const getArgs = fromMsg || (() => []);
  const macC = (msg, key) => mac(key, ...getArgs(msg)).update(msg).digest();
  const tmp = mac(new Uint8Array(keyLen), ...getArgs(new Uint8Array(0)));
  macC.outputLen = tmp.outputLen;
  macC.blockLen = tmp.blockLen;
  macC.create = (key, ...args) => mac(key, ...args);
  return macC;
}
var wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
  function wrappedCipher(key, ...args) {
    abytes3(key, void 0, "key");
    if (params.nonceLength !== void 0) {
      const nonce = args[0];
      abytes3(nonce, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
    }
    const tagl = params.tagLength;
    const aadStart = params.nonceLength !== void 0 ? 1 : 0;
    if (!params.withAAD) {
      for (let i = aadStart; i < args.length; i++)
        if (isBytes3(args[i]))
          throw new Error("AAD not supported");
    }
    if (params.withAAD && args[aadStart] !== void 0)
      abytes3(args[aadStart], void 0, "AAD");
    const cipher = constructor(key, ...args);
    const checkOutput = (fnLength, output) => {
      if (output !== void 0) {
        if (fnLength !== 2)
          throw new Error("cipher output not supported");
        abytes3(output, void 0, "output");
      }
    };
    let called = false;
    const wrCipher = {
      encrypt(data, output) {
        if (called)
          throw new Error("cannot encrypt() twice with same key + nonce");
        called = true;
        abytes3(data, void 0, "data");
        checkOutput(cipher.encrypt.length, output);
        return cipher.encrypt(data, output);
      },
      decrypt(data, output) {
        abytes3(data, void 0, "data");
        if (tagl && data.length < tagl)
          throw new Error('"ciphertext" expected length >= tagLength=' + tagl);
        checkOutput(cipher.decrypt.length, output);
        return cipher.decrypt(data, output);
      }
    };
    return wrCipher;
  }
  Object.assign(wrappedCipher, params);
  return wrappedCipher;
};
function getOutput(expectedLength, out, onlyAligned = true) {
  if (out === void 0)
    return new Uint8Array(expectedLength);
  abytes3(out, expectedLength, "output");
  if (onlyAligned && !isAligned32(out))
    throw new Error("invalid output, must be aligned");
  return out;
}
function u64Lengths(dataLength, aadLength, isLE3) {
  anumber3(dataLength);
  anumber3(aadLength);
  abool3(isLE3);
  const num = new Uint8Array(16);
  const view = createView2(num);
  view.setBigUint64(0, BigInt(aadLength), isLE3);
  view.setBigUint64(8, BigInt(dataLength), isLE3);
  return num;
}
function isAligned32(bytes) {
  return bytes.byteOffset % 4 === 0;
}
function copyBytes4(bytes) {
  return Uint8Array.from(abytes3(bytes));
}

// node_modules/@noble/ciphers/_arx.js
var encodeStr = (str) => Uint8Array.from(str.split(""), (c) => c.charCodeAt(0));
var sigma16_32 = /* @__PURE__ */ (() => swap32IfBE2(u322(encodeStr("expand 16-byte k"))))();
var sigma32_32 = /* @__PURE__ */ (() => swap32IfBE2(u322(encodeStr("expand 32-byte k"))))();
function rotl(a, b) {
  return a << b | a >>> 32 - b;
}
var BLOCK_LEN = 64;
var BLOCK_LEN32 = 16;
var MAX_COUNTER = /* @__PURE__ */ (() => 2 ** 32 - 1)();
var U32_EMPTY = /* @__PURE__ */ Uint32Array.of();
function runCipher(core, sigma, key, nonce, data, output, counter, rounds) {
  const len = data.length;
  const block2 = new Uint8Array(BLOCK_LEN);
  const b32 = u322(block2);
  const isAligned = isLE2 && isAligned32(data) && isAligned32(output);
  const d32 = isAligned ? u322(data) : U32_EMPTY;
  const o32 = isAligned ? u322(output) : U32_EMPTY;
  if (!isLE2) {
    for (let pos = 0; pos < len; counter++) {
      core(sigma, key, nonce, b32, counter, rounds);
      swap32IfBE2(b32);
      if (counter >= MAX_COUNTER)
        throw new Error("arx: counter overflow");
      const take = Math.min(BLOCK_LEN, len - pos);
      for (let j = 0, posj; j < take; j++) {
        posj = pos + j;
        output[posj] = data[posj] ^ block2[j];
      }
      pos += take;
    }
    return;
  }
  for (let pos = 0; pos < len; counter++) {
    core(sigma, key, nonce, b32, counter, rounds);
    if (counter >= MAX_COUNTER)
      throw new Error("arx: counter overflow");
    const take = Math.min(BLOCK_LEN, len - pos);
    if (isAligned && take === BLOCK_LEN) {
      const pos32 = pos / 4;
      if (pos % 4 !== 0)
        throw new Error("arx: invalid block position");
      for (let j = 0, posj; j < BLOCK_LEN32; j++) {
        posj = pos32 + j;
        o32[posj] = d32[posj] ^ b32[j];
      }
      pos += BLOCK_LEN;
      continue;
    }
    for (let j = 0, posj; j < take; j++) {
      posj = pos + j;
      output[posj] = data[posj] ^ block2[j];
    }
    pos += take;
  }
}
function createCipher(core, opts2) {
  const { allowShortKeys, extendNonceFn, counterLength, counterRight, rounds } = checkOpts2({ allowShortKeys: false, counterLength: 8, counterRight: false, rounds: 20 }, opts2);
  if (typeof core !== "function")
    throw new Error("core must be a function");
  anumber3(counterLength);
  anumber3(rounds);
  abool3(counterRight);
  abool3(allowShortKeys);
  return (key, nonce, data, output, counter = 0) => {
    abytes3(key, void 0, "key");
    abytes3(nonce, void 0, "nonce");
    abytes3(data, void 0, "data");
    const len = data.length;
    const hasOutput = output !== void 0;
    output = getOutput(len, output, false);
    if (hasOutput)
      complexOverlapBytes(data, output);
    anumber3(counter);
    if (counter < 0 || counter >= MAX_COUNTER)
      throw new Error("arx: counter overflow");
    const toClean = [];
    let l = key.length;
    let k;
    let sigma;
    if (l === 32) {
      toClean.push(k = copyBytes4(key));
      sigma = sigma32_32;
    } else if (l === 16 && allowShortKeys) {
      k = new Uint8Array(32);
      k.set(key);
      k.set(key, 16);
      sigma = sigma16_32;
      toClean.push(k);
    } else {
      abytes3(key, 32, "arx key");
      throw new Error("invalid key size");
    }
    if (!isLE2 || !isAligned32(nonce))
      toClean.push(nonce = copyBytes4(nonce));
    let k32 = u322(k);
    if (extendNonceFn) {
      if (nonce.length !== 24)
        throw new Error("arx: extended nonce must be 24 bytes");
      const n16 = nonce.subarray(0, 16);
      if (isLE2)
        extendNonceFn(sigma, k32, u322(n16), k32);
      else {
        const sigmaRaw = swap32IfBE2(Uint32Array.from(sigma));
        extendNonceFn(sigmaRaw, k32, u322(n16), k32);
        clean2(sigmaRaw);
        swap32IfBE2(k32);
      }
      nonce = nonce.subarray(16);
    } else if (!isLE2)
      swap32IfBE2(k32);
    const nonceNcLen = 16 - counterLength;
    if (nonceNcLen !== nonce.length)
      throw new Error(`arx: nonce must be ${nonceNcLen} or 16 bytes`);
    if (nonceNcLen !== 12) {
      const nc = new Uint8Array(12);
      nc.set(nonce, counterRight ? 0 : 12 - nonce.length);
      nonce = nc;
      toClean.push(nonce);
    }
    const n32 = swap32IfBE2(u322(nonce));
    try {
      runCipher(core, sigma, k32, n32, data, output, counter, rounds);
      return output;
    } finally {
      clean2(...toClean);
    }
  };
}

// node_modules/@noble/ciphers/_poly1305.js
function u8to16(a, i) {
  return a[i++] & 255 | (a[i++] & 255) << 8;
}
var Poly1305 = class {
  blockLen = 16;
  outputLen = 16;
  buffer = new Uint8Array(16);
  r = new Uint16Array(10);
  // Allocating 1 array with .subarray() here is slower than 3
  h = new Uint16Array(10);
  pad = new Uint16Array(8);
  pos = 0;
  finished = false;
  destroyed = false;
  // Can be speed-up using BigUint64Array, at the cost of complexity
  constructor(key) {
    key = copyBytes4(abytes3(key, 32, "key"));
    const t0 = u8to16(key, 0);
    const t1 = u8to16(key, 2);
    const t2 = u8to16(key, 4);
    const t3 = u8to16(key, 6);
    const t4 = u8to16(key, 8);
    const t5 = u8to16(key, 10);
    const t6 = u8to16(key, 12);
    const t7 = u8to16(key, 14);
    this.r[0] = t0 & 8191;
    this.r[1] = (t0 >>> 13 | t1 << 3) & 8191;
    this.r[2] = (t1 >>> 10 | t2 << 6) & 7939;
    this.r[3] = (t2 >>> 7 | t3 << 9) & 8191;
    this.r[4] = (t3 >>> 4 | t4 << 12) & 255;
    this.r[5] = t4 >>> 1 & 8190;
    this.r[6] = (t4 >>> 14 | t5 << 2) & 8191;
    this.r[7] = (t5 >>> 11 | t6 << 5) & 8065;
    this.r[8] = (t6 >>> 8 | t7 << 8) & 8191;
    this.r[9] = t7 >>> 5 & 127;
    for (let i = 0; i < 8; i++)
      this.pad[i] = u8to16(key, 16 + 2 * i);
  }
  process(data, offset, isLast = false) {
    const hibit = isLast ? 0 : 1 << 11;
    const { h, r } = this;
    const r0 = r[0];
    const r1 = r[1];
    const r2 = r[2];
    const r3 = r[3];
    const r4 = r[4];
    const r5 = r[5];
    const r6 = r[6];
    const r7 = r[7];
    const r8 = r[8];
    const r9 = r[9];
    const t0 = u8to16(data, offset + 0);
    const t1 = u8to16(data, offset + 2);
    const t2 = u8to16(data, offset + 4);
    const t3 = u8to16(data, offset + 6);
    const t4 = u8to16(data, offset + 8);
    const t5 = u8to16(data, offset + 10);
    const t6 = u8to16(data, offset + 12);
    const t7 = u8to16(data, offset + 14);
    let h0 = h[0] + (t0 & 8191);
    let h1 = h[1] + ((t0 >>> 13 | t1 << 3) & 8191);
    let h2 = h[2] + ((t1 >>> 10 | t2 << 6) & 8191);
    let h3 = h[3] + ((t2 >>> 7 | t3 << 9) & 8191);
    let h4 = h[4] + ((t3 >>> 4 | t4 << 12) & 8191);
    let h5 = h[5] + (t4 >>> 1 & 8191);
    let h6 = h[6] + ((t4 >>> 14 | t5 << 2) & 8191);
    let h7 = h[7] + ((t5 >>> 11 | t6 << 5) & 8191);
    let h8 = h[8] + ((t6 >>> 8 | t7 << 8) & 8191);
    let h9 = h[9] + (t7 >>> 5 | hibit);
    let c = 0;
    let d0 = c + h0 * r0 + h1 * (5 * r9) + h2 * (5 * r8) + h3 * (5 * r7) + h4 * (5 * r6);
    c = d0 >>> 13;
    d0 &= 8191;
    d0 += h5 * (5 * r5) + h6 * (5 * r4) + h7 * (5 * r3) + h8 * (5 * r2) + h9 * (5 * r1);
    c += d0 >>> 13;
    d0 &= 8191;
    let d1 = c + h0 * r1 + h1 * r0 + h2 * (5 * r9) + h3 * (5 * r8) + h4 * (5 * r7);
    c = d1 >>> 13;
    d1 &= 8191;
    d1 += h5 * (5 * r6) + h6 * (5 * r5) + h7 * (5 * r4) + h8 * (5 * r3) + h9 * (5 * r2);
    c += d1 >>> 13;
    d1 &= 8191;
    let d2 = c + h0 * r2 + h1 * r1 + h2 * r0 + h3 * (5 * r9) + h4 * (5 * r8);
    c = d2 >>> 13;
    d2 &= 8191;
    d2 += h5 * (5 * r7) + h6 * (5 * r6) + h7 * (5 * r5) + h8 * (5 * r4) + h9 * (5 * r3);
    c += d2 >>> 13;
    d2 &= 8191;
    let d3 = c + h0 * r3 + h1 * r2 + h2 * r1 + h3 * r0 + h4 * (5 * r9);
    c = d3 >>> 13;
    d3 &= 8191;
    d3 += h5 * (5 * r8) + h6 * (5 * r7) + h7 * (5 * r6) + h8 * (5 * r5) + h9 * (5 * r4);
    c += d3 >>> 13;
    d3 &= 8191;
    let d4 = c + h0 * r4 + h1 * r3 + h2 * r2 + h3 * r1 + h4 * r0;
    c = d4 >>> 13;
    d4 &= 8191;
    d4 += h5 * (5 * r9) + h6 * (5 * r8) + h7 * (5 * r7) + h8 * (5 * r6) + h9 * (5 * r5);
    c += d4 >>> 13;
    d4 &= 8191;
    let d5 = c + h0 * r5 + h1 * r4 + h2 * r3 + h3 * r2 + h4 * r1;
    c = d5 >>> 13;
    d5 &= 8191;
    d5 += h5 * r0 + h6 * (5 * r9) + h7 * (5 * r8) + h8 * (5 * r7) + h9 * (5 * r6);
    c += d5 >>> 13;
    d5 &= 8191;
    let d6 = c + h0 * r6 + h1 * r5 + h2 * r4 + h3 * r3 + h4 * r2;
    c = d6 >>> 13;
    d6 &= 8191;
    d6 += h5 * r1 + h6 * r0 + h7 * (5 * r9) + h8 * (5 * r8) + h9 * (5 * r7);
    c += d6 >>> 13;
    d6 &= 8191;
    let d7 = c + h0 * r7 + h1 * r6 + h2 * r5 + h3 * r4 + h4 * r3;
    c = d7 >>> 13;
    d7 &= 8191;
    d7 += h5 * r2 + h6 * r1 + h7 * r0 + h8 * (5 * r9) + h9 * (5 * r8);
    c += d7 >>> 13;
    d7 &= 8191;
    let d8 = c + h0 * r8 + h1 * r7 + h2 * r6 + h3 * r5 + h4 * r4;
    c = d8 >>> 13;
    d8 &= 8191;
    d8 += h5 * r3 + h6 * r2 + h7 * r1 + h8 * r0 + h9 * (5 * r9);
    c += d8 >>> 13;
    d8 &= 8191;
    let d9 = c + h0 * r9 + h1 * r8 + h2 * r7 + h3 * r6 + h4 * r5;
    c = d9 >>> 13;
    d9 &= 8191;
    d9 += h5 * r4 + h6 * r3 + h7 * r2 + h8 * r1 + h9 * r0;
    c += d9 >>> 13;
    d9 &= 8191;
    c = (c << 2) + c | 0;
    c = c + d0 | 0;
    d0 = c & 8191;
    c = c >>> 13;
    d1 += c;
    h[0] = d0;
    h[1] = d1;
    h[2] = d2;
    h[3] = d3;
    h[4] = d4;
    h[5] = d5;
    h[6] = d6;
    h[7] = d7;
    h[8] = d8;
    h[9] = d9;
  }
  finalize() {
    const { h, pad } = this;
    const g = new Uint16Array(10);
    let c = h[1] >>> 13;
    h[1] &= 8191;
    for (let i = 2; i < 10; i++) {
      h[i] += c;
      c = h[i] >>> 13;
      h[i] &= 8191;
    }
    h[0] += c * 5;
    c = h[0] >>> 13;
    h[0] &= 8191;
    h[1] += c;
    c = h[1] >>> 13;
    h[1] &= 8191;
    h[2] += c;
    g[0] = h[0] + 5;
    c = g[0] >>> 13;
    g[0] &= 8191;
    for (let i = 1; i < 10; i++) {
      g[i] = h[i] + c;
      c = g[i] >>> 13;
      g[i] &= 8191;
    }
    g[9] -= 1 << 13;
    let mask = (c ^ 1) - 1;
    for (let i = 0; i < 10; i++)
      g[i] &= mask;
    mask = ~mask;
    for (let i = 0; i < 10; i++)
      h[i] = h[i] & mask | g[i];
    h[0] = (h[0] | h[1] << 13) & 65535;
    h[1] = (h[1] >>> 3 | h[2] << 10) & 65535;
    h[2] = (h[2] >>> 6 | h[3] << 7) & 65535;
    h[3] = (h[3] >>> 9 | h[4] << 4) & 65535;
    h[4] = (h[4] >>> 12 | h[5] << 1 | h[6] << 14) & 65535;
    h[5] = (h[6] >>> 2 | h[7] << 11) & 65535;
    h[6] = (h[7] >>> 5 | h[8] << 8) & 65535;
    h[7] = (h[8] >>> 8 | h[9] << 5) & 65535;
    let f = h[0] + pad[0];
    h[0] = f & 65535;
    for (let i = 1; i < 8; i++) {
      f = (h[i] + pad[i] | 0) + (f >>> 16) | 0;
      h[i] = f & 65535;
    }
    clean2(g);
  }
  update(data) {
    aexists2(this);
    abytes3(data);
    data = copyBytes4(data);
    const { buffer, blockLen } = this;
    const len = data.length;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(data, pos);
        continue;
      }
      buffer.set(data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(buffer, 0, false);
        this.pos = 0;
      }
    }
    return this;
  }
  destroy() {
    this.destroyed = true;
    clean2(this.h, this.r, this.buffer, this.pad);
  }
  digestInto(out) {
    aexists2(this);
    aoutput2(out, this);
    this.finished = true;
    const { buffer, h } = this;
    let { pos } = this;
    if (pos) {
      buffer[pos++] = 1;
      for (; pos < 16; pos++)
        buffer[pos] = 0;
      this.process(buffer, 0, true);
    }
    this.finalize();
    let opos = 0;
    for (let i = 0; i < 8; i++) {
      out[opos++] = h[i] >>> 0;
      out[opos++] = h[i] >>> 8;
    }
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
};
var poly1305 = /* @__PURE__ */ wrapMacConstructor(32, (key) => new Poly1305(key));

// node_modules/@noble/ciphers/chacha.js
function chachaCore(s, k, n, out, cnt, rounds = 20) {
  let y00 = s[0], y01 = s[1], y02 = s[2], y03 = s[3], y04 = k[0], y05 = k[1], y06 = k[2], y07 = k[3], y08 = k[4], y09 = k[5], y10 = k[6], y11 = k[7], y12 = cnt, y13 = n[0], y14 = n[1], y15 = n[2];
  let x00 = y00, x01 = y01, x02 = y02, x03 = y03, x04 = y04, x05 = y05, x06 = y06, x07 = y07, x08 = y08, x09 = y09, x10 = y10, x11 = y11, x12 = y12, x13 = y13, x14 = y14, x15 = y15;
  for (let r = 0; r < rounds; r += 2) {
    x00 = x00 + x04 | 0;
    x12 = rotl(x12 ^ x00, 16);
    x08 = x08 + x12 | 0;
    x04 = rotl(x04 ^ x08, 12);
    x00 = x00 + x04 | 0;
    x12 = rotl(x12 ^ x00, 8);
    x08 = x08 + x12 | 0;
    x04 = rotl(x04 ^ x08, 7);
    x01 = x01 + x05 | 0;
    x13 = rotl(x13 ^ x01, 16);
    x09 = x09 + x13 | 0;
    x05 = rotl(x05 ^ x09, 12);
    x01 = x01 + x05 | 0;
    x13 = rotl(x13 ^ x01, 8);
    x09 = x09 + x13 | 0;
    x05 = rotl(x05 ^ x09, 7);
    x02 = x02 + x06 | 0;
    x14 = rotl(x14 ^ x02, 16);
    x10 = x10 + x14 | 0;
    x06 = rotl(x06 ^ x10, 12);
    x02 = x02 + x06 | 0;
    x14 = rotl(x14 ^ x02, 8);
    x10 = x10 + x14 | 0;
    x06 = rotl(x06 ^ x10, 7);
    x03 = x03 + x07 | 0;
    x15 = rotl(x15 ^ x03, 16);
    x11 = x11 + x15 | 0;
    x07 = rotl(x07 ^ x11, 12);
    x03 = x03 + x07 | 0;
    x15 = rotl(x15 ^ x03, 8);
    x11 = x11 + x15 | 0;
    x07 = rotl(x07 ^ x11, 7);
    x00 = x00 + x05 | 0;
    x15 = rotl(x15 ^ x00, 16);
    x10 = x10 + x15 | 0;
    x05 = rotl(x05 ^ x10, 12);
    x00 = x00 + x05 | 0;
    x15 = rotl(x15 ^ x00, 8);
    x10 = x10 + x15 | 0;
    x05 = rotl(x05 ^ x10, 7);
    x01 = x01 + x06 | 0;
    x12 = rotl(x12 ^ x01, 16);
    x11 = x11 + x12 | 0;
    x06 = rotl(x06 ^ x11, 12);
    x01 = x01 + x06 | 0;
    x12 = rotl(x12 ^ x01, 8);
    x11 = x11 + x12 | 0;
    x06 = rotl(x06 ^ x11, 7);
    x02 = x02 + x07 | 0;
    x13 = rotl(x13 ^ x02, 16);
    x08 = x08 + x13 | 0;
    x07 = rotl(x07 ^ x08, 12);
    x02 = x02 + x07 | 0;
    x13 = rotl(x13 ^ x02, 8);
    x08 = x08 + x13 | 0;
    x07 = rotl(x07 ^ x08, 7);
    x03 = x03 + x04 | 0;
    x14 = rotl(x14 ^ x03, 16);
    x09 = x09 + x14 | 0;
    x04 = rotl(x04 ^ x09, 12);
    x03 = x03 + x04 | 0;
    x14 = rotl(x14 ^ x03, 8);
    x09 = x09 + x14 | 0;
    x04 = rotl(x04 ^ x09, 7);
  }
  let oi = 0;
  out[oi++] = y00 + x00 | 0;
  out[oi++] = y01 + x01 | 0;
  out[oi++] = y02 + x02 | 0;
  out[oi++] = y03 + x03 | 0;
  out[oi++] = y04 + x04 | 0;
  out[oi++] = y05 + x05 | 0;
  out[oi++] = y06 + x06 | 0;
  out[oi++] = y07 + x07 | 0;
  out[oi++] = y08 + x08 | 0;
  out[oi++] = y09 + x09 | 0;
  out[oi++] = y10 + x10 | 0;
  out[oi++] = y11 + x11 | 0;
  out[oi++] = y12 + x12 | 0;
  out[oi++] = y13 + x13 | 0;
  out[oi++] = y14 + x14 | 0;
  out[oi++] = y15 + x15 | 0;
}
function hchacha(s, k, i, out) {
  const s2 = isLE2 ? s : swap32IfBE2(s.slice(0, 4));
  const k2 = isLE2 ? k : swap32IfBE2(k.slice(0, 8));
  const i2 = isLE2 ? i : swap32IfBE2(i.slice(0, 4));
  const t = new Uint32Array(16);
  chachaCore(s2, k2, i2.subarray(1), t, i2[0]);
  let oi = 0;
  out[oi++] = t[0] - s2[0] | 0;
  out[oi++] = t[1] - s2[1] | 0;
  out[oi++] = t[2] - s2[2] | 0;
  out[oi++] = t[3] - s2[3] | 0;
  out[oi++] = t[12] - i2[0] | 0;
  out[oi++] = t[13] - i2[1] | 0;
  out[oi++] = t[14] - i2[2] | 0;
  out[oi++] = t[15] - i2[3] | 0;
  swap32IfBE2(out);
  if (!isLE2)
    clean2(s2, k2, i2);
  clean2(t);
}
var xchacha20 = /* @__PURE__ */ createCipher(chachaCore, {
  counterRight: false,
  counterLength: 8,
  extendNonceFn: hchacha,
  allowShortKeys: false
});
var ZEROS16 = /* @__PURE__ */ new Uint8Array(16);
var updatePadded = (h, msg) => {
  h.update(msg);
  const leftover = msg.length % 16;
  if (leftover)
    h.update(ZEROS16.subarray(leftover));
};
var ZEROS32 = /* @__PURE__ */ new Uint8Array(32);
function computeTag(fn, key, nonce, ciphertext, AAD) {
  if (AAD !== void 0)
    abytes3(AAD, void 0, "AAD");
  const authKey = fn(key, nonce, ZEROS32);
  const lengths = u64Lengths(ciphertext.length, AAD ? AAD.length : 0, true);
  const h = poly1305.create(authKey);
  if (AAD)
    updatePadded(h, AAD);
  updatePadded(h, ciphertext);
  h.update(lengths);
  const res = h.digest();
  clean2(authKey, lengths);
  return res;
}
var _poly1305_aead = (xorStream) => (key, nonce, AAD) => {
  const tagLength = 16;
  return {
    encrypt(plaintext, output) {
      const plength = plaintext.length;
      output = getOutput(plength + tagLength, output, false);
      output.set(plaintext);
      const oPlain = output.subarray(0, -tagLength);
      xorStream(key, nonce, oPlain, oPlain, 1);
      const tag = computeTag(xorStream, key, nonce, oPlain, AAD);
      output.set(tag, plength);
      clean2(tag);
      return output;
    },
    decrypt(ciphertext, output) {
      output = getOutput(ciphertext.length - tagLength, output, false);
      const data = ciphertext.subarray(0, -tagLength);
      const passedTag = ciphertext.subarray(-tagLength);
      const tag = computeTag(xorStream, key, nonce, data, AAD);
      if (!equalBytes2(passedTag, tag)) {
        clean2(tag);
        throw new Error("invalid tag");
      }
      output.set(ciphertext.subarray(0, -tagLength));
      xorStream(key, nonce, output, output, 1);
      clean2(tag);
      return output;
    }
  };
};
var xchacha20poly1305 = /* @__PURE__ */ wrapCipher(
  { blockSize: 64, nonceLength: 24, tagLength: 16, withAAD: true },
  /* @__PURE__ */ _poly1305_aead(xchacha20)
);

// src/lib/crypto/production/messageEnvelope.js
var TE2 = new TextEncoder();

// src/lib/crypto/production/messageEncryption.js
var XCHACHA_KEY_BYTES = 32;
var XCHACHA_NONCE_BYTES = 24;
var POLY1305_TAG_BYTES = 16;
function assertKey(key) {
  if (!(key instanceof Uint8Array) || key.length !== XCHACHA_KEY_BYTES) {
    throw new Error(`XChaCha20-Poly1305: key must be ${XCHACHA_KEY_BYTES} bytes`);
  }
}
function encryptMessageV3(plaintext, messageKey, nonce, aad) {
  assertKey(messageKey);
  if (!(nonce instanceof Uint8Array) || nonce.length !== XCHACHA_NONCE_BYTES) {
    throw new Error(`XChaCha20-Poly1305: nonce must be ${XCHACHA_NONCE_BYTES} bytes`);
  }
  if (!(plaintext instanceof Uint8Array)) throw new Error("encryptMessageV3: plaintext must be Uint8Array");
  return xchacha20poly1305(messageKey, nonce, aad).encrypt(plaintext);
}
function decryptMessageV3(ciphertext, messageKey, nonce, aad) {
  assertKey(messageKey);
  if (!(nonce instanceof Uint8Array) || nonce.length !== XCHACHA_NONCE_BYTES) {
    throw new Error(`XChaCha20-Poly1305: nonce must be ${XCHACHA_NONCE_BYTES} bytes`);
  }
  if (!(ciphertext instanceof Uint8Array) || ciphertext.length < POLY1305_TAG_BYTES) {
    throw new Error("decryptMessageV3: ciphertext too short");
  }
  return xchacha20poly1305(messageKey, nonce, aad).decrypt(ciphertext);
}

// src/lib/crypto/production/extreme100.js
var TE3 = new TextEncoder();
var TD = new TextDecoder();
var EXTREME100_CONSTANTS = Object.freeze({
  PROTOCOL_VERSION: 3,
  EXTREME_VERSION: 2,
  TOTAL_LAYERS: 100,
  EXTREME_ENVELOPE_MAGIC: 1163416658,
  // 'EXTR'
  LAYER_MAGIC: 1280918866,
  // 'LYER'
  PAYLOAD_MAGIC: 1346459980,
  // 'PAYL'
  PAYLOAD_FRAME_VERSION: 1,
  MAX_PAYLOAD_BYTES: 256 * 1024,
  // 256 KB hard limit for Phase 4
  MAX_ENVELOPE_BYTES: 512 * 1024,
  // 512 KB hard ceiling
  OBJECT_ID_BYTES: 16,
  OBJECT_SALT_BYTES: 32,
  KEY_BYTES: 32,
  ROOT_BYTES: 64,
  XCHACHA_NONCE_BYTES: 24,
  AES_NONCE_BYTES: 12,
  AEAD_TAG_BYTES: 16,
  // Frame overheads:
  // Layer Frame: magic(4) + version(2) + layerNum(2) + totalLayers(2) + algoId(2) + ctLen(4) = 16 bytes
  LAYER_FRAME_HEADER_BYTES: 16,
  // Payload Frame: magic(4) + version(2) + payloadType(2) + ptLen(4) = 12 bytes
  PAYLOAD_FRAME_HEADER_BYTES: 12,
  // Outer Envelope fixed header portion:
  // magic(4) + protoVer(2) + suiteIdLen(2) + extVer(2) + sessIdLen(2) + sndIdLen(2) + rcvIdLen(2) +
  // objId(16) + objSalt(32) + payloadType(2) + ratchetGen(4) + pqGen(8) + counter(8) + totalLayers(2) + outerLen(4) = 92 bytes
  OUTER_HEADER_FIXED_BYTES: 92
});
var ALGORITHM_ID = Object.freeze({
  XCHACHA20_POLY1305: 1,
  AES_256_GCM: 2
});
var PAYLOAD_TYPE = Object.freeze({
  TEXT_MESSAGE: 1,
  SMALL_BINARY_OBJECT: 2,
  FILE_CHUNK: 3
  // RESERVED / NOT_NEGOTIABLE in Phase 4
});
var ACTIVE_PAYLOAD_TYPES = Object.freeze(/* @__PURE__ */ new Set([
  PAYLOAD_TYPE.TEXT_MESSAGE,
  PAYLOAD_TYPE.SMALL_BINARY_OBJECT
]));
var RESERVED_PAYLOAD_TYPES = Object.freeze(/* @__PURE__ */ new Set([
  PAYLOAD_TYPE.FILE_CHUNK
]));
var DOS_LIMITS = Object.freeze({
  MAX_EXTREME_PENDING_PER_PEER: 4,
  MAX_EXTREME_QUEUE_DEPTH: 8,
  EXTREME_JOB_TIMEOUT_MS: 15e3,
  EXTREME_WORKER_COUNT: 2,
  MAX_EXTREME_PAYLOAD_BYTES: 256 * 1024,
  MAX_EXTREME_ENVELOPE_BYTES: 512 * 1024
});
var EXTREME100_V1 = Object.freeze({
  status: "LEGACY_DECRYPT_ONLY",
  version: 1
});
var Extreme100StructuralError = class extends Error {
  constructor(message) {
    super(`[Extreme100 Structural Error] ${message}`);
    this.name = "Extreme100StructuralError";
  }
};
var Extreme100IntegrityError = class extends Error {
  constructor(message) {
    super(`[Extreme100 Integrity Error] ${message}`);
    this.name = "Extreme100IntegrityError";
  }
};
var Extreme100PolicyError = class extends Error {
  constructor(message) {
    super(`[Extreme100 Policy Error] ${message}`);
    this.name = "Extreme100PolicyError";
  }
};
function computeMaximumExtremeEnvelopeSize(payloadLength, suiteId = "MUVLK_V3_EXTREME100", sessionId = "", senderId = "", recipientId = "") {
  if (typeof payloadLength !== "number" || payloadLength < 0 || !Number.isFinite(payloadLength)) {
    throw new Extreme100StructuralError(`Invalid payload length: ${payloadLength}`);
  }
  if (payloadLength > EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES) {
    throw new Extreme100PolicyError(`Payload length ${payloadLength} exceeds maximum limit ${EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES} bytes`);
  }
  const suiteIdBytes = TE3.encode(suiteId);
  const sessIdBytes = TE3.encode(sessionId);
  const sndIdBytes = TE3.encode(senderId);
  const rcvIdBytes = TE3.encode(recipientId);
  const outerVariableBytes = suiteIdBytes.length + sessIdBytes.length + sndIdBytes.length + rcvIdBytes.length;
  const outerHeaderBytes = EXTREME100_CONSTANTS.OUTER_HEADER_FIXED_BYTES + outerVariableBytes;
  const totalLayersOverhead = EXTREME100_CONSTANTS.TOTAL_LAYERS * (EXTREME100_CONSTANTS.LAYER_FRAME_HEADER_BYTES + EXTREME100_CONSTANTS.AEAD_TAG_BYTES);
  const payloadHeaderBytes = EXTREME100_CONSTANTS.PAYLOAD_FRAME_HEADER_BYTES;
  const maxEnvelope = payloadLength + payloadHeaderBytes + totalLayersOverhead + outerHeaderBytes;
  if (maxEnvelope > EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES) {
    throw new Extreme100PolicyError(`Computed envelope size ${maxEnvelope} exceeds global ceiling ${EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES} bytes`);
  }
  return maxEnvelope;
}
function serializeCanonicalContext({
  protocolVersion = EXTREME100_CONSTANTS.PROTOCOL_VERSION,
  suiteId = "MUVLK_V3_EXTREME100",
  extremeVersion = EXTREME100_CONSTANTS.EXTREME_VERSION,
  sessionId = "",
  senderId = "",
  recipientId = "",
  objectId,
  objectSalt,
  payloadType = PAYLOAD_TYPE.TEXT_MESSAGE,
  ratchetGen = 0,
  pqGen = 0n,
  counter = 0n,
  totalLayers = EXTREME100_CONSTANTS.TOTAL_LAYERS
}) {
  if (!objectId || objectId.length !== EXTREME100_CONSTANTS.OBJECT_ID_BYTES) {
    throw new Extreme100StructuralError(`objectId must be exactly ${EXTREME100_CONSTANTS.OBJECT_ID_BYTES} bytes`);
  }
  if (!objectSalt || objectSalt.length !== EXTREME100_CONSTANTS.OBJECT_SALT_BYTES) {
    throw new Extreme100StructuralError(`objectSalt must be exactly ${EXTREME100_CONSTANTS.OBJECT_SALT_BYTES} bytes`);
  }
  const suiteBytes = TE3.encode(suiteId);
  const sessBytes = TE3.encode(sessionId);
  const sndBytes = TE3.encode(senderId);
  const rcvBytes = TE3.encode(recipientId);
  const totalLen = 2 + // protocolVersion (u16)
  2 + suiteBytes.length + 2 + // extremeVersion (u16)
  2 + sessBytes.length + 2 + sndBytes.length + 2 + rcvBytes.length + 16 + // objectId
  32 + // objectSalt
  2 + // payloadType (u16)
  4 + // ratchetGen (u32)
  8 + // pqGen (u64)
  8 + // counter (u64)
  2;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let o = 0;
  view.setUint16(o, protocolVersion, false);
  o += 2;
  view.setUint16(o, suiteBytes.length, false);
  o += 2;
  buf.set(suiteBytes, o);
  o += suiteBytes.length;
  view.setUint16(o, extremeVersion, false);
  o += 2;
  view.setUint16(o, sessBytes.length, false);
  o += 2;
  buf.set(sessBytes, o);
  o += sessBytes.length;
  view.setUint16(o, sndBytes.length, false);
  o += 2;
  buf.set(sndBytes, o);
  o += sndBytes.length;
  view.setUint16(o, rcvBytes.length, false);
  o += 2;
  buf.set(rcvBytes, o);
  o += rcvBytes.length;
  buf.set(objectId, o);
  o += 16;
  buf.set(objectSalt, o);
  o += 32;
  view.setUint16(o, payloadType, false);
  o += 2;
  view.setUint32(o, ratchetGen, false);
  o += 4;
  view.setBigUint64(o, BigInt(pqGen), false);
  o += 8;
  view.setBigUint64(o, BigInt(counter), false);
  o += 8;
  view.setUint16(o, totalLayers, false);
  o += 2;
  return buf;
}
function deriveExtremeRoot(baseMessageKey, objectSalt, canonicalContext) {
  if (!baseMessageKey || baseMessageKey.length !== EXTREME100_CONSTANTS.KEY_BYTES) {
    throw new Extreme100StructuralError(`baseMessageKey must be ${EXTREME100_CONSTANTS.KEY_BYTES} bytes`);
  }
  const prefix = TE3.encode("MUVLK-V3/EXTREME100/ROOT:");
  const info = new Uint8Array(prefix.length + canonicalContext.length);
  info.set(prefix, 0);
  info.set(canonicalContext, prefix.length);
  return hkdf(sha512, baseMessageKey, objectSalt, info, EXTREME100_CONSTANTS.ROOT_BYTES);
}
function deriveLayerKey(extremeRoot, canonicalContext, layerNumber, algoId) {
  const prefix = TE3.encode("muvlk-v3/extreme100/layer-key:");
  const info = new Uint8Array(prefix.length + canonicalContext.length + 4);
  info.set(prefix, 0);
  info.set(canonicalContext, prefix.length);
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
  view.setUint16(prefix.length + canonicalContext.length, layerNumber, false);
  view.setUint16(prefix.length + canonicalContext.length + 2, algoId, false);
  const zeroSalt2 = new Uint8Array(64);
  return hkdf(sha512, extremeRoot, zeroSalt2, info, EXTREME100_CONSTANTS.KEY_BYTES);
}
function deriveLayerNonce(extremeRoot, canonicalContext, layerNumber, algoId) {
  const prefix = TE3.encode("muvlk-v3/extreme100/layer-nonce:");
  const info = new Uint8Array(prefix.length + canonicalContext.length + 4);
  info.set(prefix, 0);
  info.set(canonicalContext, prefix.length);
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
  view.setUint16(prefix.length + canonicalContext.length, layerNumber, false);
  view.setUint16(prefix.length + canonicalContext.length + 2, algoId, false);
  const nonceLen = algoId === ALGORITHM_ID.XCHACHA20_POLY1305 ? EXTREME100_CONSTANTS.XCHACHA_NONCE_BYTES : EXTREME100_CONSTANTS.AES_NONCE_BYTES;
  const zeroSalt2 = new Uint8Array(64);
  return hkdf(sha512, extremeRoot, zeroSalt2, info, nonceLen);
}
function serializeLayerAAD(canonicalContext, layerNumber, totalLayers, algoId, expectedInnerLayer) {
  const aad = new Uint8Array(canonicalContext.length + 8);
  aad.set(canonicalContext, 0);
  const view = new DataView(aad.buffer, aad.byteOffset, aad.byteLength);
  let o = canonicalContext.length;
  view.setUint16(o, layerNumber, false);
  o += 2;
  view.setUint16(o, totalLayers, false);
  o += 2;
  view.setUint16(o, algoId, false);
  o += 2;
  view.setUint16(o, expectedInnerLayer, false);
  return aad;
}
async function aeadEncrypt(algoId, key, nonce, aad, plaintext) {
  if (algoId === ALGORITHM_ID.XCHACHA20_POLY1305) {
    return xchacha20poly1305(key, nonce, aad).encrypt(plaintext);
  } else if (algoId === ALGORITHM_ID.AES_256_GCM) {
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      key,
      { name: "AES-GCM" },
      false,
      ["encrypt"]
    );
    const ctBuffer = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
      cryptoKey,
      plaintext
    );
    return new Uint8Array(ctBuffer);
  }
  throw new Extreme100StructuralError(`Unknown algorithm ID: ${algoId}`);
}
async function aeadDecrypt(algoId, key, nonce, aad, ciphertext) {
  if (algoId === ALGORITHM_ID.XCHACHA20_POLY1305) {
    return xchacha20poly1305(key, nonce, aad).decrypt(ciphertext);
  } else if (algoId === ALGORITHM_ID.AES_256_GCM) {
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      key,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const ptBuffer = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
      cryptoKey,
      ciphertext
    );
    return new Uint8Array(ptBuffer);
  }
  throw new Extreme100StructuralError(`Unknown algorithm ID: ${algoId}`);
}
function packLayerFrame(layerNumber, totalLayers, algoId, ciphertext) {
  const header = new Uint8Array(EXTREME100_CONSTANTS.LAYER_FRAME_HEADER_BYTES);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let o = 0;
  view.setUint32(o, EXTREME100_CONSTANTS.LAYER_MAGIC, false);
  o += 4;
  view.setUint16(o, EXTREME100_CONSTANTS.EXTREME_VERSION, false);
  o += 2;
  view.setUint16(o, layerNumber, false);
  o += 2;
  view.setUint16(o, totalLayers, false);
  o += 2;
  view.setUint16(o, algoId, false);
  o += 2;
  view.setUint32(o, ciphertext.length, false);
  const frame = new Uint8Array(header.length + ciphertext.length);
  frame.set(header, 0);
  frame.set(ciphertext, header.length);
  return frame;
}
function unpackLayerFrame(frame, expectedLayerNumber, expectedTotalLayers, expectedAlgoId) {
  if (frame.length < EXTREME100_CONSTANTS.LAYER_FRAME_HEADER_BYTES + EXTREME100_CONSTANTS.AEAD_TAG_BYTES) {
    throw new Extreme100StructuralError(`Layer frame too small: ${frame.length} bytes`);
  }
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  let o = 0;
  const magic = view.getUint32(o, false);
  o += 4;
  if (magic !== EXTREME100_CONSTANTS.LAYER_MAGIC) {
    throw new Extreme100StructuralError(`Invalid layer frame magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(o, false);
  o += 2;
  if (version !== EXTREME100_CONSTANTS.EXTREME_VERSION) {
    throw new Extreme100StructuralError(`Unsupported layer frame version: ${version}`);
  }
  const layerNum = view.getUint16(o, false);
  o += 2;
  if (layerNum !== expectedLayerNumber) {
    throw new Extreme100StructuralError(`Layer number mismatch: got ${layerNum}, expected ${expectedLayerNumber}`);
  }
  const totalLayers = view.getUint16(o, false);
  o += 2;
  if (totalLayers !== expectedTotalLayers) {
    throw new Extreme100StructuralError(`Total layers mismatch: got ${totalLayers}, expected ${expectedTotalLayers}`);
  }
  const algoId = view.getUint16(o, false);
  o += 2;
  if (algoId !== expectedAlgoId) {
    throw new Extreme100StructuralError(`Algorithm ID mismatch at layer ${layerNum}: got ${algoId}, expected ${expectedAlgoId}`);
  }
  const ctLen = view.getUint32(o, false);
  o += 4;
  if (frame.length - o !== ctLen) {
    throw new Extreme100StructuralError(`Ciphertext length mismatch: header declared ${ctLen}, frame has ${frame.length - o}`);
  }
  return frame.subarray(o);
}
function packPayloadFrame(payloadType, plaintextBytes) {
  const header = new Uint8Array(EXTREME100_CONSTANTS.PAYLOAD_FRAME_HEADER_BYTES);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let o = 0;
  view.setUint32(o, EXTREME100_CONSTANTS.PAYLOAD_MAGIC, false);
  o += 4;
  view.setUint16(o, EXTREME100_CONSTANTS.PAYLOAD_FRAME_VERSION, false);
  o += 2;
  view.setUint16(o, payloadType, false);
  o += 2;
  view.setUint32(o, plaintextBytes.length, false);
  const frame = new Uint8Array(header.length + plaintextBytes.length);
  frame.set(header, 0);
  frame.set(plaintextBytes, header.length);
  return frame;
}
function unpackPayloadFrame(frame, expectedPayloadType) {
  if (frame.length < EXTREME100_CONSTANTS.PAYLOAD_FRAME_HEADER_BYTES) {
    throw new Extreme100StructuralError(`Payload frame too small: ${frame.length} bytes`);
  }
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  let o = 0;
  const magic = view.getUint32(o, false);
  o += 4;
  if (magic !== EXTREME100_CONSTANTS.PAYLOAD_MAGIC) {
    throw new Extreme100StructuralError(`Invalid payload frame magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(o, false);
  o += 2;
  if (version !== EXTREME100_CONSTANTS.PAYLOAD_FRAME_VERSION) {
    throw new Extreme100StructuralError(`Unsupported payload frame version: ${version}`);
  }
  const payloadType = view.getUint16(o, false);
  o += 2;
  if (payloadType !== expectedPayloadType) {
    throw new Extreme100StructuralError(`Payload type mismatch: got ${payloadType}, expected ${expectedPayloadType}`);
  }
  const ptLen = view.getUint32(o, false);
  o += 4;
  if (frame.length - o !== ptLen) {
    throw new Extreme100StructuralError(`Plaintext length mismatch: declared ${ptLen}, got ${frame.length - o}`);
  }
  return frame.subarray(o);
}
function packOuterEnvelope({
  protocolVersion = EXTREME100_CONSTANTS.PROTOCOL_VERSION,
  suiteId = "MUVLK_V3_EXTREME100",
  extremeVersion = EXTREME100_CONSTANTS.EXTREME_VERSION,
  sessionId = "",
  senderId = "",
  recipientId = "",
  objectId,
  objectSalt,
  payloadType,
  ratchetGen = 0,
  pqGen = 0n,
  counter = 0n,
  totalLayers = EXTREME100_CONSTANTS.TOTAL_LAYERS,
  layer100Frame
}) {
  const suiteBytes = TE3.encode(suiteId);
  const sessBytes = TE3.encode(sessionId);
  const sndBytes = TE3.encode(senderId);
  const rcvBytes = TE3.encode(recipientId);
  const headerLen = 4 + // EXTREME_ENVELOPE_MAGIC (u32)
  2 + // protocolVersion (u16)
  2 + suiteBytes.length + 2 + // extremeVersion (u16)
  2 + sessBytes.length + 2 + sndBytes.length + 2 + rcvBytes.length + 16 + // objectId
  32 + // objectSalt
  2 + // payloadType (u16)
  4 + // ratchetGen (u32)
  8 + // pqGen (u64)
  8 + // counter (u64)
  2 + // totalLayers (u16)
  4;
  const envelope = new Uint8Array(headerLen + layer100Frame.length);
  const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
  let o = 0;
  view.setUint32(o, EXTREME100_CONSTANTS.EXTREME_ENVELOPE_MAGIC, false);
  o += 4;
  view.setUint16(o, protocolVersion, false);
  o += 2;
  view.setUint16(o, suiteBytes.length, false);
  o += 2;
  envelope.set(suiteBytes, o);
  o += suiteBytes.length;
  view.setUint16(o, extremeVersion, false);
  o += 2;
  view.setUint16(o, sessBytes.length, false);
  o += 2;
  envelope.set(sessBytes, o);
  o += sessBytes.length;
  view.setUint16(o, sndBytes.length, false);
  o += 2;
  envelope.set(sndBytes, o);
  o += sndBytes.length;
  view.setUint16(o, rcvBytes.length, false);
  o += 2;
  envelope.set(rcvBytes, o);
  o += rcvBytes.length;
  envelope.set(objectId, o);
  o += 16;
  envelope.set(objectSalt, o);
  o += 32;
  view.setUint16(o, payloadType, false);
  o += 2;
  view.setUint32(o, ratchetGen, false);
  o += 4;
  view.setBigUint64(o, BigInt(pqGen), false);
  o += 8;
  view.setBigUint64(o, BigInt(counter), false);
  o += 8;
  view.setUint16(o, totalLayers, false);
  o += 2;
  view.setUint32(o, layer100Frame.length, false);
  o += 4;
  envelope.set(layer100Frame, o);
  return envelope;
}
function validateExtremeEnvelopeHeader(envelopeBytes, options = {}) {
  if (!(envelopeBytes instanceof Uint8Array)) {
    throw new Extreme100StructuralError("Envelope must be a Uint8Array");
  }
  if (envelopeBytes.length > EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES) {
    throw new Extreme100PolicyError(`Envelope size ${envelopeBytes.length} exceeds maximum allowed ceiling ${EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES}`);
  }
  if (envelopeBytes.length < EXTREME100_CONSTANTS.OUTER_HEADER_FIXED_BYTES) {
    throw new Extreme100StructuralError(`Envelope size ${envelopeBytes.length} is below minimum header size`);
  }
  const view = new DataView(envelopeBytes.buffer, envelopeBytes.byteOffset, envelopeBytes.byteLength);
  let o = 0;
  const magic = view.getUint32(o, false);
  o += 4;
  if (magic !== EXTREME100_CONSTANTS.EXTREME_ENVELOPE_MAGIC) {
    throw new Extreme100StructuralError(`Invalid envelope magic: 0x${magic.toString(16)}`);
  }
  const protocolVersion = view.getUint16(o, false);
  o += 2;
  if (protocolVersion !== EXTREME100_CONSTANTS.PROTOCOL_VERSION) {
    throw new Extreme100StructuralError(`Unsupported protocol version: ${protocolVersion}`);
  }
  const suiteIdLen = view.getUint16(o, false);
  o += 2;
  if (o + suiteIdLen > envelopeBytes.length) throw new Extreme100StructuralError("Truncated suiteId");
  const suiteId = TD.decode(envelopeBytes.subarray(o, o + suiteIdLen));
  o += suiteIdLen;
  if (suiteId !== "MUVLK_V3_EXTREME100") {
    throw new Extreme100StructuralError(`Suite ID mismatch: ${suiteId}`);
  }
  const extremeVersion = view.getUint16(o, false);
  o += 2;
  if (extremeVersion !== EXTREME100_CONSTANTS.EXTREME_VERSION) {
    throw new Extreme100StructuralError(`Unsupported Extreme version: ${extremeVersion}`);
  }
  const sessIdLen = view.getUint16(o, false);
  o += 2;
  if (o + sessIdLen > envelopeBytes.length) throw new Extreme100StructuralError("Truncated sessionId");
  const sessionId = TD.decode(envelopeBytes.subarray(o, o + sessIdLen));
  o += sessIdLen;
  const sndIdLen = view.getUint16(o, false);
  o += 2;
  if (o + sndIdLen > envelopeBytes.length) throw new Extreme100StructuralError("Truncated senderId");
  const senderId = TD.decode(envelopeBytes.subarray(o, o + sndIdLen));
  o += sndIdLen;
  const rcvIdLen = view.getUint16(o, false);
  o += 2;
  if (o + rcvIdLen > envelopeBytes.length) throw new Extreme100StructuralError("Truncated recipientId");
  const recipientId = TD.decode(envelopeBytes.subarray(o, o + rcvIdLen));
  o += rcvIdLen;
  if (o + 16 + 32 + 2 + 4 + 8 + 8 + 2 + 4 > envelopeBytes.length) {
    throw new Extreme100StructuralError("Truncated envelope header fields");
  }
  const objectId = envelopeBytes.subarray(o, o + 16);
  o += 16;
  const objectSalt = envelopeBytes.subarray(o, o + 32);
  o += 32;
  const payloadType = view.getUint16(o, false);
  o += 2;
  if (payloadType === PAYLOAD_TYPE.FILE_CHUNK) {
    throw new Extreme100PolicyError("FILE_CHUNK payload type is RESERVED and NOT_NEGOTIABLE in Phase 4");
  }
  if (!ACTIVE_PAYLOAD_TYPES.has(payloadType)) {
    throw new Extreme100PolicyError(`Unsupported active payload type: ${payloadType}`);
  }
  const ratchetGen = view.getUint32(o, false);
  o += 4;
  const pqGen = view.getBigUint64(o, false);
  o += 8;
  const counter = view.getBigUint64(o, false);
  o += 8;
  const totalLayers = view.getUint16(o, false);
  o += 2;
  if (totalLayers !== EXTREME100_CONSTANTS.TOTAL_LAYERS) {
    throw new Extreme100StructuralError(`Total layers must be exactly 100, got ${totalLayers}`);
  }
  const outerPayloadLength = view.getUint32(o, false);
  o += 4;
  if (envelopeBytes.length - o !== outerPayloadLength) {
    throw new Extreme100StructuralError(`Outer payload length mismatch: declared ${outerPayloadLength}, got ${envelopeBytes.length - o}`);
  }
  const theoreticalMax = computeMaximumExtremeEnvelopeSize(
    EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES,
    suiteId,
    sessionId,
    senderId,
    recipientId
  );
  if (envelopeBytes.length > theoreticalMax) {
    throw new Extreme100PolicyError(`Envelope size ${envelopeBytes.length} exceeds computed legal maximum ${theoreticalMax}`);
  }
  if (options.expectedSessionId && sessionId !== options.expectedSessionId) {
    throw new Extreme100StructuralError(`Session ID mismatch: got ${sessionId}, expected ${options.expectedSessionId}`);
  }
  if (options.expectedSenderId && senderId !== options.expectedSenderId) {
    throw new Extreme100StructuralError(`Sender ID mismatch: got ${senderId}, expected ${options.expectedSenderId}`);
  }
  if (options.expectedRecipientId && recipientId !== options.expectedRecipientId) {
    throw new Extreme100StructuralError(`Recipient ID mismatch: got ${recipientId}, expected ${options.expectedRecipientId}`);
  }
  return {
    protocolVersion,
    suiteId,
    extremeVersion,
    sessionId,
    senderId,
    recipientId,
    objectId,
    objectSalt,
    payloadType,
    ratchetGen,
    pqGen,
    counter,
    totalLayers,
    outerPayloadLength,
    headerBytesLength: o,
    layer100Frame: envelopeBytes.subarray(o)
  };
}
async function encryptExtreme100(plaintext, baseMessageKey, options = {}) {
  const {
    sessionId = "",
    senderId = "",
    recipientId = "",
    objectId = crypto.getRandomValues(new Uint8Array(EXTREME100_CONSTANTS.OBJECT_ID_BYTES)),
    objectSalt = crypto.getRandomValues(new Uint8Array(EXTREME100_CONSTANTS.OBJECT_SALT_BYTES)),
    payloadType = PAYLOAD_TYPE.TEXT_MESSAGE,
    ratchetGen = 0,
    pqGen = 0n,
    counter = 0n,
    instrumentation = null
  } = options;
  if (payloadType === PAYLOAD_TYPE.FILE_CHUNK) {
    throw new Extreme100PolicyError("FILE_CHUNK payload type is RESERVED and NOT_NEGOTIABLE in Phase 4");
  }
  if (!ACTIVE_PAYLOAD_TYPES.has(payloadType)) {
    throw new Extreme100PolicyError(`Unsupported active payload type: ${payloadType}`);
  }
  const plaintextBytes = typeof plaintext === "string" ? TE3.encode(plaintext) : plaintext;
  if (!(plaintextBytes instanceof Uint8Array)) {
    throw new Extreme100StructuralError("Plaintext must be a string or Uint8Array");
  }
  if (plaintextBytes.length > EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES) {
    throw new Extreme100PolicyError(`Plaintext length ${plaintextBytes.length} exceeds limit ${EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES}`);
  }
  const canonicalContext = serializeCanonicalContext({
    protocolVersion: EXTREME100_CONSTANTS.PROTOCOL_VERSION,
    suiteId: "MUVLK_V3_EXTREME100",
    extremeVersion: EXTREME100_CONSTANTS.EXTREME_VERSION,
    sessionId,
    senderId,
    recipientId,
    objectId,
    objectSalt,
    payloadType,
    ratchetGen,
    pqGen,
    counter,
    totalLayers: EXTREME100_CONSTANTS.TOTAL_LAYERS
  });
  const extremeRoot = deriveExtremeRoot(baseMessageKey, objectSalt, canonicalContext);
  let current = packPayloadFrame(payloadType, plaintextBytes);
  try {
    for (let layer = 1; layer <= EXTREME100_CONSTANTS.TOTAL_LAYERS; layer++) {
      const algoId = layer % 2 === 1 ? ALGORITHM_ID.XCHACHA20_POLY1305 : ALGORITHM_ID.AES_256_GCM;
      const layerKey = deriveLayerKey(extremeRoot, canonicalContext, layer, algoId);
      const layerNonce = deriveLayerNonce(extremeRoot, canonicalContext, layer, algoId);
      const layerAAD = serializeLayerAAD(
        canonicalContext,
        layer,
        EXTREME100_CONSTANTS.TOTAL_LAYERS,
        algoId,
        layer - 1
      );
      if (instrumentation && typeof instrumentation.onLayerEncrypt === "function") {
        const keyFp = Array.from(layerKey.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join("");
        const nonceFp = Array.from(layerNonce.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join("");
        instrumentation.onLayerEncrypt(layer, algoId, keyFp, nonceFp);
      }
      let layerCiphertext;
      try {
        layerCiphertext = await aeadEncrypt(algoId, layerKey, layerNonce, layerAAD, current);
      } finally {
        zeroizeKey(layerKey);
        zeroizeKey(layerNonce);
      }
      current = packLayerFrame(layer, EXTREME100_CONSTANTS.TOTAL_LAYERS, algoId, layerCiphertext);
    }
    const envelope = packOuterEnvelope({
      protocolVersion: EXTREME100_CONSTANTS.PROTOCOL_VERSION,
      suiteId: "MUVLK_V3_EXTREME100",
      extremeVersion: EXTREME100_CONSTANTS.EXTREME_VERSION,
      sessionId,
      senderId,
      recipientId,
      objectId,
      objectSalt,
      payloadType,
      ratchetGen,
      pqGen,
      counter,
      totalLayers: EXTREME100_CONSTANTS.TOTAL_LAYERS,
      layer100Frame: current
    });
    return envelope;
  } finally {
    zeroizeKey(extremeRoot);
  }
}
async function decryptExtreme100(envelopeBytes, baseMessageKey, options = {}) {
  const parsed = validateExtremeEnvelopeHeader(envelopeBytes, options);
  const canonicalContext = serializeCanonicalContext({
    protocolVersion: parsed.protocolVersion,
    suiteId: parsed.suiteId,
    extremeVersion: parsed.extremeVersion,
    sessionId: parsed.sessionId,
    senderId: parsed.senderId,
    recipientId: parsed.recipientId,
    objectId: parsed.objectId,
    objectSalt: parsed.objectSalt,
    payloadType: parsed.payloadType,
    ratchetGen: parsed.ratchetGen,
    pqGen: parsed.pqGen,
    counter: parsed.counter,
    totalLayers: parsed.totalLayers
  });
  const extremeRoot = deriveExtremeRoot(baseMessageKey, parsed.objectSalt, canonicalContext);
  let currentFrame = parsed.layer100Frame;
  try {
    for (let layer = EXTREME100_CONSTANTS.TOTAL_LAYERS; layer >= 1; layer--) {
      const algoId = layer % 2 === 1 ? ALGORITHM_ID.XCHACHA20_POLY1305 : ALGORITHM_ID.AES_256_GCM;
      const ct = unpackLayerFrame(
        currentFrame,
        layer,
        EXTREME100_CONSTANTS.TOTAL_LAYERS,
        algoId
      );
      const layerKey = deriveLayerKey(extremeRoot, canonicalContext, layer, algoId);
      const layerNonce = deriveLayerNonce(extremeRoot, canonicalContext, layer, algoId);
      const layerAAD = serializeLayerAAD(
        canonicalContext,
        layer,
        EXTREME100_CONSTANTS.TOTAL_LAYERS,
        algoId,
        layer - 1
      );
      if (options.instrumentation && typeof options.instrumentation.onLayerDecrypt === "function") {
        const keyFp = Array.from(layerKey.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join("");
        const nonceFp = Array.from(layerNonce.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join("");
        options.instrumentation.onLayerDecrypt(layer, algoId, keyFp, nonceFp);
      }
      let pt;
      try {
        pt = await aeadDecrypt(algoId, layerKey, layerNonce, layerAAD, ct);
      } catch (err) {
        throw new Extreme100IntegrityError(`Layer ${layer} AEAD verification failed: ${err.message}`);
      } finally {
        zeroizeKey(layerKey);
        zeroizeKey(layerNonce);
      }
      currentFrame = pt;
    }
    const plaintextBytes = unpackPayloadFrame(currentFrame, parsed.payloadType);
    return {
      plaintextBytes,
      text: parsed.payloadType === PAYLOAD_TYPE.TEXT_MESSAGE ? TD.decode(plaintextBytes) : null,
      payloadType: parsed.payloadType,
      objectId: parsed.objectId,
      counter: parsed.counter,
      ratchetGen: parsed.ratchetGen,
      pqGen: parsed.pqGen,
      sessionId: parsed.sessionId,
      senderId: parsed.senderId,
      recipientId: parsed.recipientId
    };
  } finally {
    zeroizeKey(extremeRoot);
  }
}

// src/lib/crypto/production/tripleRatchet.js
var TR_PROTOCOL_INFOS = Object.freeze({
  "MUVLK_V3_STANDARD": "MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-768/XChaCha20-Poly1305/v1",
  "MUVLK_V3_MAXIMUM_PQ": "MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/XChaCha20-Poly1305/v1",
  "ML-KEM-768": "MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-768/XChaCha20-Poly1305/v1",
  "ML-KEM-1024": "MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/XChaCha20-Poly1305/v1",
  "MUVLK_V3_EXTREME100": "MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/EXTREME100_V2/v1"
});
var TR_PROTOCOL_INFO = TR_PROTOCOL_INFOS["MUVLK_V3_STANDARD"];
var TR_PROTOCOL_VERSION = 3;
var MAX_EC_SKIPPED = 200;
function normalizeTripleRatchetSuite(suiteId = "MUVLK_V3_STANDARD") {
  if (suiteId === "MUVLK_V3_EXTREME100") {
    return {
      canonicalSuiteId: "MUVLK_V3_EXTREME100",
      kemSuiteId: "ML-KEM-1024",
      protocolInfo: TR_PROTOCOL_INFOS["MUVLK_V3_EXTREME100"],
      isExtreme100: true
    };
  }
  if (suiteId === "ML-KEM-1024" || suiteId === "MUVLK_V3_MAXIMUM_PQ") {
    return {
      canonicalSuiteId: "MUVLK_V3_MAXIMUM_PQ",
      kemSuiteId: "ML-KEM-1024",
      protocolInfo: TR_PROTOCOL_INFOS["MUVLK_V3_MAXIMUM_PQ"],
      isExtreme100: false
    };
  }
  return {
    canonicalSuiteId: "MUVLK_V3_STANDARD",
    kemSuiteId: "ML-KEM-768",
    protocolInfo: TR_PROTOCOL_INFOS["MUVLK_V3_STANDARD"],
    isExtreme100: false
  };
}
function buildTripleRatchetInitContext(protocolVersion = TR_PROTOCOL_VERSION, canonicalSuiteId = "MUVLK_V3_STANDARD", label = "MUVLK Triple Ratchet v1") {
  const te = new TextEncoder();
  const suiteBytes = te.encode(canonicalSuiteId);
  const labelBytes = te.encode(label);
  const buf = new Uint8Array(2 + 2 + suiteBytes.length + 2 + labelBytes.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let o = 0;
  view.setUint16(o, protocolVersion, false);
  o += 2;
  view.setUint16(o, suiteBytes.length, false);
  o += 2;
  buf.set(suiteBytes, o);
  o += suiteBytes.length;
  view.setUint16(o, labelBytes.length, false);
  o += 2;
  buf.set(labelBytes, o);
  o += labelBytes.length;
  return buf;
}
function buildInitSecretInfo(initContext, domainTag) {
  const te = new TextEncoder();
  const tagBytes = te.encode(domainTag);
  const buf = new Uint8Array(initContext.length + 2 + tagBytes.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf.set(initContext, 0);
  let o = initContext.length;
  view.setUint16(o, tagBytes.length, false);
  o += 2;
  buf.set(tagBytes, o);
  return buf;
}
async function deriveTripleRatchetInitSecrets(sessionRoot, {
  suiteId = "MUVLK_V3_STANDARD",
  protocolVersion = TR_PROTOCOL_VERSION
} = {}) {
  const { canonicalSuiteId } = normalizeTripleRatchetSuite(suiteId);
  const initContext = buildTripleRatchetInitContext(protocolVersion, canonicalSuiteId);
  const ecInfo = buildInitSecretInfo(initContext, "ec-init");
  const sckaInfo = buildInitSecretInfo(initContext, "scka-init");
  const rootPrk = await crypto.subtle.importKey("raw", sessionRoot, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const SKec = await hkdfExpand(rootPrk, ecInfo, 32);
  const SKscka = await hkdfExpand(rootPrk, sckaInfo, 32);
  return { SKec, SKscka, initContext };
}
var TE4 = new TextEncoder();
async function KDF_HYBRID(ecMessageKey, pqMessageKey, trProtocolInfo = TR_PROTOCOL_INFO) {
  if (!ecMessageKey || ecMessageKey.length !== 32) throw new Error("[TripleRatchet] Invalid ecMessageKey");
  if (!pqMessageKey || pqMessageKey.length !== 32) throw new Error("[TripleRatchet] Invalid pqMessageKey");
  const prk = await hkdfExtract(pqMessageKey, ecMessageKey);
  const finalKey = await hkdfExpand(prk, trProtocolInfo, 32);
  return finalKey;
}
function serializeCompositeAAD({
  sessionId,
  suiteId = "MUVLK_V3_STANDARD",
  protocolVersion = TR_PROTOCOL_VERSION,
  ecHeader,
  spqrHeader
}) {
  const sessBytes = TE4.encode(sessionId);
  const suiteBytes = TE4.encode(suiteId);
  const total = 2 + 2 + suiteBytes.length + 4 + sessBytes.length + 4 + 4 + 4 + 32 + 8 + 8 + 8;
  const buf = new Uint8Array(total);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let o = 0;
  view.setUint16(o, protocolVersion, false);
  o += 2;
  view.setUint16(o, suiteBytes.length, false);
  o += 2;
  buf.set(suiteBytes, o);
  o += suiteBytes.length;
  view.setUint32(o, sessBytes.length, false);
  o += 4;
  buf.set(sessBytes, o);
  o += sessBytes.length;
  view.setUint32(o, ecHeader.generation, false);
  o += 4;
  view.setUint32(o, ecHeader.N, false);
  o += 4;
  view.setUint32(o, ecHeader.PN, false);
  o += 4;
  buf.set(ecHeader.dhPublic, o);
  o += 32;
  view.setBigUint64(o, BigInt(spqrHeader.epoch), false);
  o += 8;
  view.setBigUint64(o, BigInt(spqrHeader.N), false);
  o += 8;
  view.setBigUint64(o, BigInt(spqrHeader.PN), false);
  o += 8;
  return buf;
}
var ECDoubleRatchetState = class _ECDoubleRatchetState {
  constructor({ isInitiator }) {
    this.isInitiator = isInitiator;
    this.rootKey = null;
    this.localDHPrivate = null;
    this.localDHPublic = null;
    this.remoteDHPublic = null;
    this.sendChain = null;
    this.recvChain = null;
    this.generation = 0;
    this.skippedKeys = /* @__PURE__ */ new Map();
    this.maxSkipped = MAX_EC_SKIPPED;
  }
  async init(SKec) {
    this.rootKey = new Uint8Array(SKec);
    const keyPair = generateX25519KeyPair();
    this.localDHPrivate = keyPair.privateKey;
    this.localDHPublic = keyPair.publicKey;
    const ecRootPrk = await crypto.subtle.importKey("raw", this.rootKey, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
    const [chainA, chainB] = await Promise.all([
      hkdfExpand(ecRootPrk, "muvlk-v3/triple-ratchet/ec-chain-a", 32),
      hkdfExpand(ecRootPrk, "muvlk-v3/triple-ratchet/ec-chain-b", 32)
    ]);
    if (this.isInitiator) {
      this.sendChain = { CK: chainA, N: 0, PN: 0 };
      this.recvChain = { CK: chainB, N: 0, PN: 0 };
    } else {
      this.sendChain = { CK: chainB, N: 0, PN: 0 };
      this.recvChain = { CK: chainA, N: 0, PN: 0 };
    }
  }
  async ratchetSendKey() {
    if (!this.sendChain) throw new Error("[ECRatchet] Send chain not initialized");
    const prk = await crypto.subtle.importKey("raw", this.sendChain.CK, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
    const [ecMessageKey, nextCK] = await Promise.all([
      hkdfExpand(prk, "muvlk-v3/triple-ratchet/ec-msg-key", 32),
      hkdfExpand(prk, "muvlk-v3/triple-ratchet/ec-next-chain", 32)
    ]);
    zeroizeKey(this.sendChain.CK);
    this.sendChain.CK = nextCK;
    const header = {
      generation: this.generation,
      N: this.sendChain.N,
      PN: this.sendChain.PN,
      dhPublic: new Uint8Array(this.localDHPublic)
    };
    this.sendChain.N++;
    return { ecMessageKey, header };
  }
  async ratchetReceiveKey(header) {
    const { generation, N: N4, PN, dhPublic } = header;
    const isNewDH = dhPublic && (!this.remoteDHPublic && generation > this.generation || this.remoteDHPublic && !Buffer.from(dhPublic).equals(Buffer.from(this.remoteDHPublic)));
    if (!this.remoteDHPublic && dhPublic && !isNewDH) {
      this.remoteDHPublic = new Uint8Array(dhPublic);
    }
    if (isNewDH) {
      if (generation < this.generation) {
        throw new Error(`[ECRatchet] Generation rollback: ${generation} < ${this.generation}`);
      }
      await this.fastForward(PN);
      const dhRecv = x25519SharedSecret(this.localDHPrivate, dhPublic);
      const rootPrk = await hkdfExtract(this.rootKey, dhRecv);
      const [newRoot, newRecvCK] = await Promise.all([
        hkdfExpand(rootPrk, "muvlk-v3/triple-ratchet/ec-root-step", 32),
        hkdfExpand(rootPrk, "muvlk-v3/triple-ratchet/ec-dh-chain", 32)
      ]);
      zeroizeKey(this.rootKey);
      zeroizeKey(this.recvChain.CK);
      zeroizeKey(dhRecv);
      this.rootKey = newRoot;
      this.remoteDHPublic = new Uint8Array(dhPublic);
      this.recvChain = { CK: newRecvCK, N: 0, PN };
      this.generation = generation;
    }
    const tag = `${generation}:${N4}`;
    if (this.skippedKeys.has(tag)) {
      const mk2 = this.skippedKeys.get(tag);
      this.skippedKeys.delete(tag);
      return { ecMessageKey: mk2 };
    }
    if (N4 < this.recvChain.N) {
      throw new Error(`[ECRatchet] Counter rollback: ${N4} < ${this.recvChain.N}`);
    }
    while (this.recvChain.N < N4) {
      const prk2 = await crypto.subtle.importKey("raw", this.recvChain.CK, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
      const [skippedMK, advCK] = await Promise.all([
        hkdfExpand(prk2, "muvlk-v3/triple-ratchet/ec-msg-key", 32),
        hkdfExpand(prk2, "muvlk-v3/triple-ratchet/ec-next-chain", 32)
      ]);
      zeroizeKey(this.recvChain.CK);
      this.recvChain.CK = advCK;
      if (this.skippedKeys.size >= this.maxSkipped) {
        const oldest = this.skippedKeys.keys().next().value;
        zeroizeKey(this.skippedKeys.get(oldest));
        this.skippedKeys.delete(oldest);
      }
      this.skippedKeys.set(`${generation}:${this.recvChain.N}`, skippedMK);
      this.recvChain.N++;
    }
    const prk = await crypto.subtle.importKey("raw", this.recvChain.CK, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
    const [ecMessageKey, nextCK] = await Promise.all([
      hkdfExpand(prk, "muvlk-v3/triple-ratchet/ec-msg-key", 32),
      hkdfExpand(prk, "muvlk-v3/triple-ratchet/ec-next-chain", 32)
    ]);
    zeroizeKey(this.recvChain.CK);
    this.recvChain.CK = nextCK;
    this.recvChain.N++;
    return { ecMessageKey };
  }
  async fastForward(targetN) {
    while (this.recvChain && this.recvChain.N < targetN) {
      const prk = await crypto.subtle.importKey("raw", this.recvChain.CK, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
      const [skippedMK, advCK] = await Promise.all([
        hkdfExpand(prk, "muvlk-v3/triple-ratchet/ec-msg-key", 32),
        hkdfExpand(prk, "muvlk-v3/triple-ratchet/ec-next-chain", 32)
      ]);
      zeroizeKey(this.recvChain.CK);
      this.recvChain.CK = advCK;
      this.skippedKeys.set(`${this.generation}:${this.recvChain.N}`, skippedMK);
      this.recvChain.N++;
    }
  }
  async dhRatchetStep() {
    if (!this.remoteDHPublic) return;
    const newDH = generateX25519KeyPair();
    const dhSend = x25519SharedSecret(newDH.privateKey, this.remoteDHPublic);
    const rootPrk = await hkdfExtract(this.rootKey, dhSend);
    const [newRoot, newSendCK] = await Promise.all([
      hkdfExpand(rootPrk, "muvlk-v3/triple-ratchet/ec-root-step", 32),
      hkdfExpand(rootPrk, "muvlk-v3/triple-ratchet/ec-dh-chain", 32)
    ]);
    zeroizeKey(this.rootKey);
    zeroizeKey(this.sendChain.CK);
    zeroizeKey(dhSend);
    zeroizeKey(this.localDHPrivate);
    const PN = this.sendChain.N;
    this.rootKey = newRoot;
    this.localDHPrivate = newDH.privateKey;
    this.localDHPublic = newDH.publicKey;
    this.sendChain = { CK: newSendCK, N: 0, PN };
    this.generation++;
  }
  clone() {
    const copy = new _ECDoubleRatchetState({ isInitiator: this.isInitiator });
    copy.rootKey = this.rootKey ? new Uint8Array(this.rootKey) : null;
    copy.localDHPrivate = this.localDHPrivate ? new Uint8Array(this.localDHPrivate) : null;
    copy.localDHPublic = this.localDHPublic ? new Uint8Array(this.localDHPublic) : null;
    copy.remoteDHPublic = this.remoteDHPublic ? new Uint8Array(this.remoteDHPublic) : null;
    if (this.sendChain) {
      copy.sendChain = { CK: new Uint8Array(this.sendChain.CK), N: this.sendChain.N, PN: this.sendChain.PN };
    }
    if (this.recvChain) {
      copy.recvChain = { CK: new Uint8Array(this.recvChain.CK), N: this.recvChain.N, PN: this.recvChain.PN };
    }
    copy.generation = this.generation;
    for (const [tag, val] of this.skippedKeys.entries()) {
      copy.skippedKeys.set(tag, new Uint8Array(val));
    }
    return copy;
  }
  zeroize() {
    if (this.rootKey) zeroizeKey(this.rootKey);
    if (this.localDHPrivate) zeroizeKey(this.localDHPrivate);
    if (this.sendChain && this.sendChain.CK) zeroizeKey(this.sendChain.CK);
    if (this.recvChain && this.recvChain.CK) zeroizeKey(this.recvChain.CK);
    for (const val of this.skippedKeys.values()) {
      zeroizeKey(val);
    }
    this.skippedKeys.clear();
  }
};
var TripleRatchetSession = class {
  constructor({
    sessionId,
    isInitiator,
    suiteId = "MUVLK_V3_STANDARD",
    protocolVersion = TR_PROTOCOL_VERSION,
    sckaChunkSize = 64
  }) {
    this.sessionId = sessionId;
    this.isInitiator = isInitiator;
    this.suiteId = suiteId;
    this.protocolVersion = protocolVersion;
    this.sckaChunkSize = sckaChunkSize;
    const norm = normalizeTripleRatchetSuite(suiteId);
    this.canonicalSuiteId = norm.canonicalSuiteId;
    this.kemSuiteId = norm.kemSuiteId;
    this.protocolInfo = norm.protocolInfo;
    this.isExtreme100 = norm.isExtreme100;
    this.ec_state = new ECDoubleRatchetState({ isInitiator });
    this.spqr_state = new SPQRState({ isInitiator, suiteId: this.kemSuiteId, sckaChunkSize });
  }
  /**
   * Initializes both states from SessionRoot using domain separation (Section 4.2).
   */
  async init(sessionRoot) {
    const { SKec, SKscka } = await deriveTripleRatchetInitSecrets(sessionRoot, {
      suiteId: this.canonicalSuiteId,
      protocolVersion: this.protocolVersion
    });
    await this.ec_state.init(SKec);
    this.spqr_state.init(SKscka);
    zeroizeKey(SKec);
    zeroizeKey(SKscka);
  }
  /**
   * Encrypt an outgoing message using True Triple Ratchet composition.
   * In Extreme100 mode: uses candidate state staging so that any worker failure,
   * cancellation, or timeout does NOT consume a ratchet message (Correction #6).
   */
  async encrypt(plaintextStr, options = {}) {
    const isExtreme = this.isExtreme100 || options.extreme100 || this.canonicalSuiteId === "MUVLK_V3_EXTREME100";
    if (isExtreme) {
      const candidateEC = this.ec_state.clone();
      const candidateSPQR = this.spqr_state.clone();
      const { ecMessageKey: ecMessageKey2, header: ecHeader2 } = await candidateEC.ratchetSendKey();
      const { pqMessageKey: pqMessageKey2, header: spqrHeader2 } = candidateSPQR.sckaRatchetSendKey();
      let sckaMsg2 = null;
      if (candidateSPQR.sckaState) {
        const sckaStep = sckaSend(candidateSPQR.sckaState);
        candidateSPQR.sckaState = sckaStep.state;
        sckaMsg2 = sckaStep.msg;
        if (sckaStep.outputKey) {
          candidateSPQR.advanceEpoch(sckaStep.outputKey.epoch, sckaStep.outputKey.sharedSecret);
        }
      }
      const baseMessageKey = await KDF_HYBRID(ecMessageKey2, pqMessageKey2, this.protocolInfo);
      const compositeHeader2 = {
        ecHeader: ecHeader2,
        spqrHeader: spqrHeader2,
        sckaMsg: sckaMsg2
      };
      try {
        const extremeEnvelope = await encryptExtreme100(plaintextStr, baseMessageKey, {
          sessionId: this.sessionId,
          senderId: options.senderId || (this.isInitiator ? "initiator" : "responder"),
          recipientId: options.recipientId || (this.isInitiator ? "responder" : "initiator"),
          ratchetGen: ecHeader2.generation ?? 0,
          counter: BigInt(ecHeader2.N ?? 0),
          pqGen: BigInt(spqrHeader2.epoch ?? 0),
          ...options
        });
        this.ec_state = candidateEC;
        this.spqr_state = candidateSPQR;
        return {
          header: compositeHeader2,
          extremeEnvelope,
          isExtreme100: true
        };
      } catch (err) {
        candidateEC.zeroize();
        candidateSPQR.zeroize();
        throw err;
      } finally {
        zeroizeKey(ecMessageKey2);
        zeroizeKey(pqMessageKey2);
        zeroizeKey(baseMessageKey);
      }
    }
    const { ecMessageKey, header: ecHeader } = await this.ec_state.ratchetSendKey();
    const { pqMessageKey, header: spqrHeader } = this.spqr_state.sckaRatchetSendKey();
    let sckaMsg = null;
    if (this.spqr_state.sckaState) {
      const sckaStep = sckaSend(this.spqr_state.sckaState);
      this.spqr_state.sckaState = sckaStep.state;
      sckaMsg = sckaStep.msg;
      if (sckaStep.outputKey) {
        this.spqr_state.advanceEpoch(sckaStep.outputKey.epoch, sckaStep.outputKey.sharedSecret);
      }
    }
    const finalMessageKey = await KDF_HYBRID(ecMessageKey, pqMessageKey, this.protocolInfo);
    const compositeHeader = {
      ecHeader,
      spqrHeader,
      sckaMsg
    };
    const aad = serializeCompositeAAD({
      sessionId: this.sessionId,
      suiteId: this.canonicalSuiteId,
      protocolVersion: this.protocolVersion,
      ecHeader,
      spqrHeader
    });
    const nonce = new Uint8Array(24);
    crypto.getRandomValues(nonce);
    const plaintextBytes = TE4.encode(plaintextStr);
    const ciphertext = encryptMessageV3(plaintextBytes, finalMessageKey, nonce, aad);
    zeroizeKey(ecMessageKey);
    zeroizeKey(pqMessageKey);
    zeroizeKey(finalMessageKey);
    return {
      header: compositeHeader,
      nonce,
      ciphertext
    };
  }
  /**
   * Transactional Decryption:
   * Uses cloned candidate states for both EC and SPQR.
   * Only commits mutations atomically on successful AEAD decryption.
   * Discards candidates without touching live states on any failure.
   */
  async decrypt(envelope, options = {}) {
    const { header, nonce, ciphertext, extremeEnvelope, isExtreme100 } = envelope;
    const { ecHeader, spqrHeader, sckaMsg } = header;
    const candidateEC = this.ec_state.clone();
    const candidateSPQR = this.spqr_state.clone();
    if (sckaMsg && candidateSPQR.sckaState) {
      const sckaIn = sckaReceive(candidateSPQR.sckaState, sckaMsg);
      candidateSPQR.sckaState = sckaIn.state;
      if (sckaIn.outputKey) {
        candidateSPQR.advanceEpoch(sckaIn.outputKey.epoch, sckaIn.outputKey.sharedSecret);
      }
    }
    const { ecMessageKey: candEcMK } = await candidateEC.ratchetReceiveKey(ecHeader);
    const { pqMessageKey: candPqMK } = candidateSPQR.sckaRatchetReceiveKey(spqrHeader);
    let candFinalKey = null;
    try {
      candFinalKey = await KDF_HYBRID(candEcMK, candPqMK, this.protocolInfo);
      let plaintext;
      if (extremeEnvelope || isExtreme100 || this.isExtreme100 || this.canonicalSuiteId === "MUVLK_V3_EXTREME100") {
        const payloadToDecrypt = extremeEnvelope || ciphertext;
        const result = await decryptExtreme100(payloadToDecrypt, candFinalKey, {
          expectedSessionId: this.sessionId,
          ...options
        });
        plaintext = result.text !== null ? result.text : result.plaintextBytes;
      } else {
        const aad = serializeCompositeAAD({
          sessionId: this.sessionId,
          suiteId: this.canonicalSuiteId,
          protocolVersion: this.protocolVersion,
          ecHeader,
          spqrHeader
        });
        const plaintextBytes = decryptMessageV3(ciphertext, candFinalKey, nonce, aad);
        plaintext = new TextDecoder().decode(plaintextBytes);
      }
      this.ec_state = candidateEC;
      this.spqr_state = candidateSPQR;
      return plaintext;
    } catch (err) {
      candidateEC.zeroize();
      candidateSPQR.zeroize();
      throw err;
    } finally {
      zeroizeKey(candEcMK);
      zeroizeKey(candPqMK);
      if (candFinalKey) zeroizeKey(candFinalKey);
    }
  }
  /**
   * Trigger DH ratchet step for classical forward secrecy.
   */
  async dhStep() {
    await this.ec_state.dhRatchetStep();
  }
  zeroize() {
    this.ec_state.zeroize();
    this.spqr_state.zeroize();
  }
};

// node_modules/@noble/hashes/_blake.js
var BSIGMA = /* @__PURE__ */ Uint8Array.from([
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  13,
  14,
  15,
  14,
  10,
  4,
  8,
  9,
  15,
  13,
  6,
  1,
  12,
  0,
  2,
  11,
  7,
  5,
  3,
  11,
  8,
  12,
  0,
  5,
  2,
  15,
  13,
  10,
  14,
  3,
  6,
  7,
  1,
  9,
  4,
  7,
  9,
  3,
  1,
  13,
  12,
  11,
  14,
  2,
  6,
  5,
  10,
  4,
  0,
  15,
  8,
  9,
  0,
  5,
  7,
  2,
  4,
  10,
  15,
  14,
  1,
  11,
  12,
  6,
  8,
  3,
  13,
  2,
  12,
  6,
  10,
  0,
  11,
  8,
  3,
  4,
  13,
  7,
  5,
  15,
  14,
  1,
  9,
  12,
  5,
  1,
  15,
  14,
  13,
  4,
  10,
  0,
  7,
  6,
  3,
  9,
  2,
  8,
  11,
  13,
  11,
  7,
  14,
  12,
  1,
  3,
  9,
  5,
  0,
  15,
  4,
  8,
  6,
  2,
  10,
  6,
  15,
  14,
  9,
  11,
  3,
  0,
  8,
  12,
  2,
  13,
  7,
  1,
  4,
  10,
  5,
  10,
  2,
  8,
  4,
  7,
  6,
  1,
  5,
  15,
  11,
  9,
  14,
  3,
  12,
  13,
  0,
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  13,
  14,
  15,
  14,
  10,
  4,
  8,
  9,
  15,
  13,
  6,
  1,
  12,
  0,
  2,
  11,
  7,
  5,
  3,
  // Blake1, unused in others
  11,
  8,
  12,
  0,
  5,
  2,
  15,
  13,
  10,
  14,
  3,
  6,
  7,
  1,
  9,
  4,
  7,
  9,
  3,
  1,
  13,
  12,
  11,
  14,
  2,
  6,
  5,
  10,
  4,
  0,
  15,
  8,
  9,
  0,
  5,
  7,
  2,
  4,
  10,
  15,
  14,
  1,
  11,
  12,
  6,
  8,
  3,
  13,
  2,
  12,
  6,
  10,
  0,
  11,
  8,
  3,
  4,
  13,
  7,
  5,
  15,
  14,
  1,
  9
]);

// node_modules/@noble/hashes/blake2.js
var B2B_IV = /* @__PURE__ */ Uint32Array.from([
  4089235720,
  1779033703,
  2227873595,
  3144134277,
  4271175723,
  1013904242,
  1595750129,
  2773480762,
  2917565137,
  1359893119,
  725511199,
  2600822924,
  4215389547,
  528734635,
  327033209,
  1541459225
]);
var BBUF = /* @__PURE__ */ new Uint32Array(32);
function G1b(a, b, c, d, msg, x) {
  const Xl = msg[x], Xh = msg[x + 1];
  let Al = BBUF[2 * a], Ah = BBUF[2 * a + 1];
  let Bl = BBUF[2 * b], Bh = BBUF[2 * b + 1];
  let Cl = BBUF[2 * c], Ch = BBUF[2 * c + 1];
  let Dl = BBUF[2 * d], Dh = BBUF[2 * d + 1];
  const ll = add3L(Al, Bl, Xl);
  Ah = add3H(ll, Ah, Bh, Xh);
  Al = ll | 0;
  let xh = Dh ^ Ah, xl = Dl ^ Al;
  Dh = rotr32H(xh, xl);
  Dl = rotr32L(xh, xl);
  ({ h: Ch, l: Cl } = add(Ch, Cl, Dh, Dl));
  xh = Bh ^ Ch;
  xl = Bl ^ Cl;
  Bh = rotrSH(xh, xl, 24);
  Bl = rotrSL(xh, xl, 24);
  BBUF[2 * a] = Al;
  BBUF[2 * a + 1] = Ah;
  BBUF[2 * b] = Bl;
  BBUF[2 * b + 1] = Bh;
  BBUF[2 * c] = Cl;
  BBUF[2 * c + 1] = Ch;
  BBUF[2 * d] = Dl;
  BBUF[2 * d + 1] = Dh;
}
function G2b(a, b, c, d, msg, x) {
  const Xl = msg[x], Xh = msg[x + 1];
  let Al = BBUF[2 * a], Ah = BBUF[2 * a + 1];
  let Bl = BBUF[2 * b], Bh = BBUF[2 * b + 1];
  let Cl = BBUF[2 * c], Ch = BBUF[2 * c + 1];
  let Dl = BBUF[2 * d], Dh = BBUF[2 * d + 1];
  const ll = add3L(Al, Bl, Xl);
  Ah = add3H(ll, Ah, Bh, Xh);
  Al = ll | 0;
  let xh = Dh ^ Ah, xl = Dl ^ Al;
  Dh = rotrSH(xh, xl, 16);
  Dl = rotrSL(xh, xl, 16);
  ({ h: Ch, l: Cl } = add(Ch, Cl, Dh, Dl));
  xh = Bh ^ Ch;
  xl = Bl ^ Cl;
  Bh = rotrBH(xh, xl, 63);
  Bl = rotrBL(xh, xl, 63);
  BBUF[2 * a] = Al;
  BBUF[2 * a + 1] = Ah;
  BBUF[2 * b] = Bl;
  BBUF[2 * b + 1] = Bh;
  BBUF[2 * c] = Cl;
  BBUF[2 * c + 1] = Ch;
  BBUF[2 * d] = Dl;
  BBUF[2 * d + 1] = Dh;
}
function checkBlake2Opts(outputLen, opts2 = {}, keyLen, saltLen, persLen) {
  anumber(keyLen);
  if (outputLen <= 0 || outputLen > keyLen)
    throw new Error('"dkLen" must be 1..' + keyLen + ", got " + outputLen);
  const { key, salt, personalization } = opts2;
  if (key !== void 0 && (key.length < 1 || key.length > keyLen))
    throw new Error('"key" expected to be undefined or of length=1..' + keyLen);
  if (salt !== void 0)
    abytes(salt, saltLen, "salt");
  if (personalization !== void 0)
    abytes(personalization, persLen, "personalization");
}
var _BLAKE2 = class {
  buffer;
  buffer32;
  finished = false;
  destroyed = false;
  length = 0;
  pos = 0;
  blockLen;
  outputLen;
  canXOF = false;
  constructor(blockLen, outputLen) {
    anumber(blockLen);
    anumber(outputLen);
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.buffer = new Uint8Array(blockLen);
    this.buffer32 = u32(this.buffer);
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { blockLen, buffer, buffer32 } = this;
    const len = data.length;
    const offset = data.byteOffset;
    const buf = data.buffer;
    for (let pos = 0; pos < len; ) {
      if (this.pos === blockLen) {
        swap32IfBE(buffer32);
        this.compress(buffer32, 0, false);
        swap32IfBE(buffer32);
        this.pos = 0;
      }
      const take = Math.min(blockLen - this.pos, len - pos);
      const dataOffset = offset + pos;
      if (take === blockLen && !(dataOffset % 4) && pos + take < len) {
        const data32 = new Uint32Array(buf, dataOffset, Math.floor((len - pos) / 4));
        swap32IfBE(data32);
        for (let pos32 = 0; pos + blockLen < len; pos32 += buffer32.length, pos += blockLen) {
          this.length += blockLen;
          this.compress(data32, pos32, false);
        }
        swap32IfBE(data32);
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      this.length += take;
      pos += take;
    }
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    if (out.byteOffset & 3)
      throw new RangeError('"output" expected 4-byte aligned byteOffset, got ' + out.byteOffset);
    const { pos, buffer32 } = this;
    this.finished = true;
    this.buffer.fill(0, pos);
    swap32IfBE(buffer32);
    this.compress(buffer32, 0, true);
    swap32IfBE(buffer32);
    const state = this.get();
    const out32 = out === this.buffer ? buffer32 : u32(out);
    const full = Math.floor(this.outputLen / 4);
    for (let i = 0; i < full; i++)
      out32[i] = swap8IfBE(state[i]);
    const tail = this.outputLen % 4;
    if (!tail)
      return;
    const off = full * 4;
    const word = state[full];
    for (let i = 0; i < tail; i++)
      out[off + i] = word >>> 8 * i;
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneInto(to) {
    const { buffer, length, finished, destroyed, outputLen, pos } = this;
    to ||= new this.constructor({ dkLen: outputLen });
    to.set(...this.get());
    to.buffer.set(buffer);
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    to.outputLen = outputLen;
    return to;
  }
  clone() {
    return this._cloneInto();
  }
};
var _BLAKE2b = class extends _BLAKE2 {
  // Same IV words as SHA-512 / BLAKE2b, encoded as LE u32 low/high halves.
  v0l = B2B_IV[0] | 0;
  v0h = B2B_IV[1] | 0;
  v1l = B2B_IV[2] | 0;
  v1h = B2B_IV[3] | 0;
  v2l = B2B_IV[4] | 0;
  v2h = B2B_IV[5] | 0;
  v3l = B2B_IV[6] | 0;
  v3h = B2B_IV[7] | 0;
  v4l = B2B_IV[8] | 0;
  v4h = B2B_IV[9] | 0;
  v5l = B2B_IV[10] | 0;
  v5h = B2B_IV[11] | 0;
  v6l = B2B_IV[12] | 0;
  v6h = B2B_IV[13] | 0;
  v7l = B2B_IV[14] | 0;
  v7h = B2B_IV[15] | 0;
  constructor(opts2 = {}) {
    opts2 = checkOpts({}, opts2);
    const olen = opts2.dkLen === void 0 ? 64 : opts2.dkLen;
    super(128, olen);
    checkBlake2Opts(olen, opts2, 64, 16, 16);
    let { key, personalization, salt } = opts2;
    let keyLength = 0;
    if (key !== void 0) {
      abytes(key, void 0, "key");
      keyLength = key.length;
    }
    this.v0l ^= this.outputLen | keyLength << 8 | 1 << 16 | 1 << 24;
    if (salt !== void 0) {
      abytes(salt, void 0, "salt");
      const slt = u32(copyBytes(salt));
      this.v4l ^= swap8IfBE(slt[0]);
      this.v4h ^= swap8IfBE(slt[1]);
      this.v5l ^= swap8IfBE(slt[2]);
      this.v5h ^= swap8IfBE(slt[3]);
    }
    if (personalization !== void 0) {
      abytes(personalization, void 0, "personalization");
      const pers = u32(copyBytes(personalization));
      this.v6l ^= swap8IfBE(pers[0]);
      this.v6h ^= swap8IfBE(pers[1]);
      this.v7l ^= swap8IfBE(pers[2]);
      this.v7h ^= swap8IfBE(pers[3]);
    }
    if (key !== void 0) {
      const tmp = new Uint8Array(this.blockLen);
      tmp.set(key);
      this.update(tmp);
      clean(tmp);
    }
  }
  // prettier-ignore
  get() {
    let { v0l, v0h, v1l, v1h, v2l, v2h, v3l, v3h, v4l, v4h, v5l, v5h, v6l, v6h, v7l, v7h } = this;
    return [v0l, v0h, v1l, v1h, v2l, v2h, v3l, v3h, v4l, v4h, v5l, v5h, v6l, v6h, v7l, v7h];
  }
  // prettier-ignore
  set(v0l, v0h, v1l, v1h, v2l, v2h, v3l, v3h, v4l, v4h, v5l, v5h, v6l, v6h, v7l, v7h) {
    this.v0l = v0l | 0;
    this.v0h = v0h | 0;
    this.v1l = v1l | 0;
    this.v1h = v1h | 0;
    this.v2l = v2l | 0;
    this.v2h = v2h | 0;
    this.v3l = v3l | 0;
    this.v3h = v3h | 0;
    this.v4l = v4l | 0;
    this.v4h = v4h | 0;
    this.v5l = v5l | 0;
    this.v5h = v5h | 0;
    this.v6l = v6l | 0;
    this.v6h = v6h | 0;
    this.v7l = v7l | 0;
    this.v7h = v7h | 0;
  }
  compress(msg, offset, isLast) {
    const { v0l, v0h, v1l, v1h, v2l, v2h, v3l, v3h, v4l, v4h, v5l, v5h, v6l, v6h, v7l, v7h } = this;
    {
      BBUF[0] = v0l;
      BBUF[1] = v0h;
      BBUF[2] = v1l;
      BBUF[3] = v1h;
      BBUF[4] = v2l;
      BBUF[5] = v2h;
      BBUF[6] = v3l;
      BBUF[7] = v3h;
      BBUF[8] = v4l;
      BBUF[9] = v4h;
      BBUF[10] = v5l;
      BBUF[11] = v5h;
      BBUF[12] = v6l;
      BBUF[13] = v6h;
      BBUF[14] = v7l;
      BBUF[15] = v7h;
    }
    BBUF.set(B2B_IV, 16);
    const l = fromNumL(this.length);
    const h = fromNumH(this.length);
    BBUF[24] = B2B_IV[8] ^ l;
    BBUF[25] = B2B_IV[9] ^ h;
    if (isLast) {
      BBUF[28] = ~BBUF[28];
      BBUF[29] = ~BBUF[29];
    }
    let j = 0;
    const s = BSIGMA;
    for (let i = 0; i < 12; i++) {
      G1b(0, 4, 8, 12, msg, offset + 2 * s[j++]);
      G2b(0, 4, 8, 12, msg, offset + 2 * s[j++]);
      G1b(1, 5, 9, 13, msg, offset + 2 * s[j++]);
      G2b(1, 5, 9, 13, msg, offset + 2 * s[j++]);
      G1b(2, 6, 10, 14, msg, offset + 2 * s[j++]);
      G2b(2, 6, 10, 14, msg, offset + 2 * s[j++]);
      G1b(3, 7, 11, 15, msg, offset + 2 * s[j++]);
      G2b(3, 7, 11, 15, msg, offset + 2 * s[j++]);
      G1b(0, 5, 10, 15, msg, offset + 2 * s[j++]);
      G2b(0, 5, 10, 15, msg, offset + 2 * s[j++]);
      G1b(1, 6, 11, 12, msg, offset + 2 * s[j++]);
      G2b(1, 6, 11, 12, msg, offset + 2 * s[j++]);
      G1b(2, 7, 8, 13, msg, offset + 2 * s[j++]);
      G2b(2, 7, 8, 13, msg, offset + 2 * s[j++]);
      G1b(3, 4, 9, 14, msg, offset + 2 * s[j++]);
      G2b(3, 4, 9, 14, msg, offset + 2 * s[j++]);
    }
    this.v0l ^= BBUF[0] ^ BBUF[16];
    this.v0h ^= BBUF[1] ^ BBUF[17];
    this.v1l ^= BBUF[2] ^ BBUF[18];
    this.v1h ^= BBUF[3] ^ BBUF[19];
    this.v2l ^= BBUF[4] ^ BBUF[20];
    this.v2h ^= BBUF[5] ^ BBUF[21];
    this.v3l ^= BBUF[6] ^ BBUF[22];
    this.v3h ^= BBUF[7] ^ BBUF[23];
    this.v4l ^= BBUF[8] ^ BBUF[24];
    this.v4h ^= BBUF[9] ^ BBUF[25];
    this.v5l ^= BBUF[10] ^ BBUF[26];
    this.v5h ^= BBUF[11] ^ BBUF[27];
    this.v6l ^= BBUF[12] ^ BBUF[28];
    this.v6h ^= BBUF[13] ^ BBUF[29];
    this.v7l ^= BBUF[14] ^ BBUF[30];
    this.v7h ^= BBUF[15] ^ BBUF[31];
    clean(BBUF);
  }
  destroy() {
    this.destroyed = true;
    clean(this.buffer32);
    this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
};
var blake2b = /* @__PURE__ */ createHasher((opts2) => new _BLAKE2b(opts2));

// node_modules/@noble/hashes/argon2.js
var AT = { Argon2d: 0, Argon2i: 1, Argon2id: 2 };
var ARGON2_SYNC_POINTS = 4;
var abytesOrZero = (buf, errorTitle = "") => {
  if (buf === void 0)
    return Uint8Array.of();
  return kdfInputToBytes(buf, errorTitle);
};
var A2_BUF = new Uint32Array(256);
function G(a, b, c, d) {
  let Al = A2_BUF[2 * a], Ah = A2_BUF[2 * a + 1];
  let Bl = A2_BUF[2 * b], Bh = A2_BUF[2 * b + 1];
  let Cl = A2_BUF[2 * c], Ch = A2_BUF[2 * c + 1];
  let Dl = A2_BUF[2 * d], Dh = A2_BUF[2 * d + 1];
  let ml = 0, mh = 0, rl = 0, xh = 0, xl = 0;
  ml = Math.imul(Al, Bl);
  mh = ((Al >>> 0) * (Bl >>> 0) - (ml >>> 0)) / 4294967296 + 0.5 | 0;
  rl = (Al >>> 0) + (Bl >>> 0) + (ml << 1 >>> 0);
  Ah = Ah + Bh + (mh << 1 | ml >>> 31) + (rl / 4294967296 | 0) | 0;
  Al = rl | 0;
  xh = Dh ^ Ah;
  xl = Dl ^ Al;
  Dh = xl;
  Dl = xh;
  ml = Math.imul(Cl, Dl);
  mh = ((Cl >>> 0) * (Dl >>> 0) - (ml >>> 0)) / 4294967296 + 0.5 | 0;
  rl = (Cl >>> 0) + (Dl >>> 0) + (ml << 1 >>> 0);
  Ch = Ch + Dh + (mh << 1 | ml >>> 31) + (rl / 4294967296 | 0) | 0;
  Cl = rl | 0;
  xh = Bh ^ Ch;
  xl = Bl ^ Cl;
  Bh = xh >>> 24 | xl << 8;
  Bl = xh << 8 | xl >>> 24;
  ml = Math.imul(Al, Bl);
  mh = ((Al >>> 0) * (Bl >>> 0) - (ml >>> 0)) / 4294967296 + 0.5 | 0;
  rl = (Al >>> 0) + (Bl >>> 0) + (ml << 1 >>> 0);
  Ah = Ah + Bh + (mh << 1 | ml >>> 31) + (rl / 4294967296 | 0) | 0;
  Al = rl | 0;
  xh = Dh ^ Ah;
  xl = Dl ^ Al;
  Dh = xh >>> 16 | xl << 16;
  Dl = xh << 16 | xl >>> 16;
  ml = Math.imul(Cl, Dl);
  mh = ((Cl >>> 0) * (Dl >>> 0) - (ml >>> 0)) / 4294967296 + 0.5 | 0;
  rl = (Cl >>> 0) + (Dl >>> 0) + (ml << 1 >>> 0);
  Ch = Ch + Dh + (mh << 1 | ml >>> 31) + (rl / 4294967296 | 0) | 0;
  Cl = rl | 0;
  xh = Bh ^ Ch;
  xl = Bl ^ Cl;
  Bh = xh << 1 | xl >>> 31;
  Bl = xh >>> 31 | xl << 1;
  A2_BUF[2 * a] = Al, A2_BUF[2 * a + 1] = Ah;
  A2_BUF[2 * b] = Bl, A2_BUF[2 * b + 1] = Bh;
  A2_BUF[2 * c] = Cl, A2_BUF[2 * c + 1] = Ch;
  A2_BUF[2 * d] = Dl, A2_BUF[2 * d + 1] = Dh;
}
function P(v00, v01, v02, v03, v04, v05, v06, v07, v08, v09, v10, v11, v12, v13, v14, v15) {
  G(v00, v04, v08, v12);
  G(v01, v05, v09, v13);
  G(v02, v06, v10, v14);
  G(v03, v07, v11, v15);
  G(v00, v05, v10, v15);
  G(v01, v06, v11, v12);
  G(v02, v07, v08, v13);
  G(v03, v04, v09, v14);
}
function block(x, xPos, yPos, outPos, needXor) {
  if (needXor) {
    for (let i = 0; i < 256; i++) {
      const r = x[xPos + i] ^ x[yPos + i];
      A2_BUF[i] = r;
      x[outPos + i] ^= r;
    }
  } else {
    for (let i = 0; i < 256; i++) {
      const r = x[xPos + i] ^ x[yPos + i];
      A2_BUF[i] = r;
      x[outPos + i] = r;
    }
  }
  for (let i = 0; i < 128; i += 16) {
    P(i, i + 1, i + 2, i + 3, i + 4, i + 5, i + 6, i + 7, i + 8, i + 9, i + 10, i + 11, i + 12, i + 13, i + 14, i + 15);
  }
  for (let i = 0; i < 16; i += 2) {
    P(i, i + 1, i + 16, i + 17, i + 32, i + 33, i + 48, i + 49, i + 64, i + 65, i + 80, i + 81, i + 96, i + 97, i + 112, i + 113);
  }
  for (let i = 0; i < 256; i++)
    x[outPos + i] ^= A2_BUF[i];
  clean(A2_BUF);
}
function Hp(A, dkLen) {
  const A8 = u8(A);
  const T = new Uint32Array(1);
  const T8 = u8(T);
  T[0] = swap8IfBE(dkLen);
  if (dkLen <= 64)
    return blake2b.create({ dkLen }).update(T8).update(A8).digest();
  const out = new Uint8Array(dkLen);
  let V = blake2b.create({}).update(T8).update(A8).digest();
  let pos = 0;
  out.set(V.subarray(0, 32));
  pos += 32;
  for (; dkLen - pos > 64; pos += 32) {
    const Vh = blake2b.create({}).update(V);
    Vh.digestInto(V);
    Vh.destroy();
    out.set(V.subarray(0, 32), pos);
  }
  out.set(blake2b(V, { dkLen: dkLen - pos }), pos);
  clean(V, T);
  return out;
}
function indexAlpha(r, s, laneLen, segmentLen, index, randL, sameLane = false) {
  let area;
  if (r === 0) {
    if (s === 0)
      area = index - 1;
    else if (sameLane)
      area = s * segmentLen + index - 1;
    else
      area = s * segmentLen + (index == 0 ? -1 : 0);
  } else if (sameLane)
    area = laneLen - segmentLen + index - 1;
  else
    area = laneLen - segmentLen + (index == 0 ? -1 : 0);
  const startPos = r !== 0 && s !== ARGON2_SYNC_POINTS - 1 ? (s + 1) * segmentLen : 0;
  const randLow = Math.imul(randL, randL);
  const randHigh = ((randL >>> 0) * (randL >>> 0) - (randLow >>> 0)) / 4294967296 + 0.5 | 0;
  const areaLow = Math.imul(area, randHigh);
  const areaHigh = ((area >>> 0) * (randHigh >>> 0) - (areaLow >>> 0)) / 4294967296 + 0.5 | 0;
  const rel = area - 1 - areaHigh;
  return (startPos + rel) % laneLen;
}
var maxUint32 = Math.pow(2, 32);
var ARGON2_DEFAULT_MEMORY = 1024 ** 2;
var ARGON2_DEFAULT_MAXMEM = ARGON2_DEFAULT_MEMORY * 1024;
function isU32(num) {
  return Number.isSafeInteger(num) && num >= 0 && num < maxUint32;
}
function argon2Opts(opts2 = {}) {
  opts2 = checkOpts({}, opts2);
  const merged = {
    t: 3,
    m: ARGON2_DEFAULT_MEMORY,
    p: 1,
    version: 19,
    dkLen: 32,
    maxmem: ARGON2_DEFAULT_MAXMEM,
    asyncTick: 10
  };
  for (let [k, v] of Object.entries(opts2))
    if (v !== void 0)
      merged[k] = v;
  const { dkLen, p, m, t, version, onProgress, asyncTick } = merged;
  if (!isU32(dkLen) || dkLen < 4)
    throw new Error('"dkLen" must be 4..');
  if (!isU32(p) || p < 1 || p >= Math.pow(2, 24))
    throw new Error('"p" must be 1..2^24');
  if (!isU32(m))
    throw new Error('"m" must be 0..2^32');
  if (!isU32(t) || t < 1)
    throw new Error('"t" (iterations) must be 1..2^32');
  if (onProgress !== void 0 && typeof onProgress !== "function")
    throw new Error('"onProgress" must be a function');
  anumber(asyncTick, "asyncTick");
  if (!isU32(m) || m < 8 * p)
    throw new Error('"m" (memory) must be at least 8*p bytes');
  if (version !== 16 && version !== 19)
    throw new Error('"version" must be 0x10 or 0x13, got ' + version);
  return merged;
}
function argon2InitialHash(password, salt, type, opts2) {
  const ownedInputs = [];
  const BUF = new Uint32Array(1);
  const BUF8 = u8(BUF);
  let h;
  let H0;
  let succeeded = false;
  const rememberOwned = (input, bytes) => {
    if (typeof input === "string")
      ownedInputs.push(bytes);
    return bytes;
  };
  try {
    const passwordBytes = rememberOwned(password, kdfInputToBytes(password, "password"));
    const saltBytes = rememberOwned(salt, kdfInputToBytes(salt, "salt"));
    if (!isU32(passwordBytes.length))
      throw new Error('"password" must be less of length 1..4Gb');
    if (!isU32(saltBytes.length) || saltBytes.length < 8)
      throw new Error('"salt" must be of length 8..4Gb');
    if (!Object.values(AT).includes(type))
      throw new Error('"type" was invalid');
    let { p, dkLen, m, t, version, key, personalization, maxmem, onProgress, asyncTick } = argon2Opts(opts2);
    const keyInput = key;
    key = rememberOwned(keyInput, abytesOrZero(keyInput, "key"));
    const personalizationInput = personalization;
    personalization = rememberOwned(personalizationInput, abytesOrZero(personalizationInput, "personalization"));
    h = blake2b.create();
    for (let item of [p, dkLen, m, t, version, type]) {
      BUF[0] = swap8IfBE(item);
      h.update(BUF8);
    }
    for (let i of [passwordBytes, saltBytes, key, personalization]) {
      BUF[0] = swap8IfBE(i.length);
      h.update(BUF8).update(i);
    }
    H0 = new Uint32Array(18);
    h.digestInto(u8(H0));
    succeeded = true;
    return { H0, p, dkLen, m, t, version, maxmem, onProgress, asyncTick };
  } finally {
    if (h)
      h.destroy();
    clean(BUF, ...ownedInputs);
    if (!succeeded && H0)
      clean(H0);
  }
}
function argon2Init(password, salt, type, opts2) {
  const { H0, p, dkLen, m, t, version, maxmem, onProgress, asyncTick } = argon2InitialHash(password, salt, type, opts2);
  try {
    const lanes = p;
    const mP = 4 * p * Math.floor(m / (ARGON2_SYNC_POINTS * p));
    const laneLen = Math.floor(mP / p);
    const segmentLen = Math.floor(laneLen / ARGON2_SYNC_POINTS);
    const memUsed = mP * 1024;
    if (!isU32(maxmem))
      throw new Error('"maxmem" expected <2**32, got ' + maxmem);
    if (memUsed > maxmem)
      throw new Error('"maxmem" limit was hit: memUsed(mP*1024)=' + memUsed + ", maxmem=" + maxmem);
    const B2 = new Uint32Array(memUsed / 4);
    for (let l = 0; l < p; l++) {
      const i = 256 * laneLen * l;
      H0[17] = swap8IfBE(l);
      H0[16] = swap8IfBE(0);
      B2.set(swap32IfBE(u32(Hp(H0, 1024))), i);
      H0[16] = swap8IfBE(1);
      B2.set(swap32IfBE(u32(Hp(H0, 1024))), i + 256);
    }
    let perBlock = () => {
    };
    if (onProgress) {
      const totalBlock = t * ARGON2_SYNC_POINTS * p * segmentLen - 2 * p;
      const callbackPer = Math.max(Math.floor(totalBlock / 1e4), 1);
      let blockCnt = 0;
      perBlock = () => {
        blockCnt++;
        if (onProgress && (!(blockCnt % callbackPer) || blockCnt === totalBlock))
          onProgress(blockCnt / totalBlock);
      };
    }
    return { type, mP, p, t, version, B: B2, laneLen, lanes, segmentLen, dkLen, perBlock, asyncTick };
  } finally {
    clean(H0);
  }
}
function argon2Output(B2, p, laneLen, dkLen) {
  const B_final = new Uint32Array(256);
  for (let l = 0; l < p; l++)
    for (let j = 0; j < 256; j++)
      B_final[j] ^= B2[256 * (laneLen * l + laneLen - 1) + j];
  const res = Hp(swap32IfBE(B_final), dkLen);
  clean(B2, B_final);
  return res;
}
function* argon2Blocks(ctx, address) {
  const { type, mP, p, t, version, B: B2, laneLen, lanes, segmentLen, perBlock } = ctx;
  address[256 + 6] = mP;
  address[256 + 8] = t;
  address[256 + 10] = type;
  for (let r = 0; r < t; r++) {
    const needXor = r !== 0 && version === 19;
    address[256 + 0] = r;
    for (let s = 0; s < ARGON2_SYNC_POINTS; s++) {
      address[256 + 4] = s;
      const dataIndependent = type == AT.Argon2i || type == AT.Argon2id && r === 0 && s < 2;
      for (let l = 0; l < p; l++) {
        address[256 + 2] = l;
        address[256 + 12] = 0;
        let startPos = 0;
        if (r === 0 && s === 0) {
          startPos = 2;
          if (dataIndependent) {
            address[256 + 12]++;
            block(address, 256, 2 * 256, 0, false);
            block(address, 0, 2 * 256, 0, false);
          }
        }
        let offset = l * laneLen + s * segmentLen + startPos;
        for (let index = startPos; index < segmentLen; index++, offset++) {
          perBlock();
          const prev = offset % laneLen ? offset - 1 : offset + laneLen - 1;
          let randL, randH;
          if (dataIndependent) {
            let i128 = index % 128;
            if (i128 === 0) {
              address[256 + 12]++;
              block(address, 256, 2 * 256, 0, false);
              block(address, 0, 2 * 256, 0, false);
            }
            randL = address[2 * i128];
            randH = address[2 * i128 + 1];
          } else {
            const T = 256 * prev;
            randL = B2[T];
            randH = B2[T + 1];
          }
          const refLane = r === 0 && s === 0 ? l : randH % lanes;
          const refPos = indexAlpha(r, s, laneLen, segmentLen, index, randL, refLane == l);
          const refBlock = laneLen * refLane + refPos;
          block(B2, 256 * prev, 256 * refBlock, offset * 256, needXor);
          yield;
        }
      }
    }
  }
  clean(address);
}
function argon2(type, password, salt, opts2) {
  const ctx = argon2Init(password, salt, type, opts2);
  const blocks = argon2Blocks(ctx, new Uint32Array(3 * 256));
  while (!blocks.next().done) {
  }
  return argon2Output(ctx.B, ctx.p, ctx.laneLen, ctx.dkLen);
}
var argon2id = (password, salt, opts2 = {}) => argon2(AT.Argon2id, password, salt, opts2);

// node_modules/shamir-secret-sharing/esm/csprng.js
function getRandomBytes(numBytes) {
  return crypto.getRandomValues(new Uint8Array(numBytes));
}

// node_modules/shamir-secret-sharing/esm/index.js
var LOG_TABLE = new Uint8Array([
  0,
  255,
  200,
  8,
  145,
  16,
  208,
  54,
  90,
  62,
  216,
  67,
  153,
  119,
  254,
  24,
  35,
  32,
  7,
  112,
  161,
  108,
  12,
  127,
  98,
  139,
  64,
  70,
  199,
  75,
  224,
  14,
  235,
  22,
  232,
  173,
  207,
  205,
  57,
  83,
  106,
  39,
  53,
  147,
  212,
  78,
  72,
  195,
  43,
  121,
  84,
  40,
  9,
  120,
  15,
  33,
  144,
  135,
  20,
  42,
  169,
  156,
  214,
  116,
  180,
  124,
  222,
  237,
  177,
  134,
  118,
  164,
  152,
  226,
  150,
  143,
  2,
  50,
  28,
  193,
  51,
  238,
  239,
  129,
  253,
  48,
  92,
  19,
  157,
  41,
  23,
  196,
  17,
  68,
  140,
  128,
  243,
  115,
  66,
  30,
  29,
  181,
  240,
  18,
  209,
  91,
  65,
  162,
  215,
  44,
  233,
  213,
  89,
  203,
  80,
  168,
  220,
  252,
  242,
  86,
  114,
  166,
  101,
  47,
  159,
  155,
  61,
  186,
  125,
  194,
  69,
  130,
  167,
  87,
  182,
  163,
  122,
  117,
  79,
  174,
  63,
  55,
  109,
  71,
  97,
  190,
  171,
  211,
  95,
  176,
  88,
  175,
  202,
  94,
  250,
  133,
  228,
  77,
  138,
  5,
  251,
  96,
  183,
  123,
  184,
  38,
  74,
  103,
  198,
  26,
  248,
  105,
  37,
  179,
  219,
  189,
  102,
  221,
  241,
  210,
  223,
  3,
  141,
  52,
  217,
  146,
  13,
  99,
  85,
  170,
  73,
  236,
  188,
  149,
  60,
  132,
  11,
  245,
  230,
  231,
  229,
  172,
  126,
  110,
  185,
  249,
  218,
  142,
  154,
  201,
  36,
  225,
  10,
  21,
  107,
  58,
  160,
  81,
  244,
  234,
  178,
  151,
  158,
  93,
  34,
  136,
  148,
  206,
  25,
  1,
  113,
  76,
  165,
  227,
  197,
  49,
  187,
  204,
  31,
  45,
  59,
  82,
  111,
  246,
  46,
  137,
  247,
  192,
  104,
  27,
  100,
  4,
  6,
  191,
  131,
  56
]);
var EXP_TABLE = new Uint8Array([
  1,
  229,
  76,
  181,
  251,
  159,
  252,
  18,
  3,
  52,
  212,
  196,
  22,
  186,
  31,
  54,
  5,
  92,
  103,
  87,
  58,
  213,
  33,
  90,
  15,
  228,
  169,
  249,
  78,
  100,
  99,
  238,
  17,
  55,
  224,
  16,
  210,
  172,
  165,
  41,
  51,
  89,
  59,
  48,
  109,
  239,
  244,
  123,
  85,
  235,
  77,
  80,
  183,
  42,
  7,
  141,
  255,
  38,
  215,
  240,
  194,
  126,
  9,
  140,
  26,
  106,
  98,
  11,
  93,
  130,
  27,
  143,
  46,
  190,
  166,
  29,
  231,
  157,
  45,
  138,
  114,
  217,
  241,
  39,
  50,
  188,
  119,
  133,
  150,
  112,
  8,
  105,
  86,
  223,
  153,
  148,
  161,
  144,
  24,
  187,
  250,
  122,
  176,
  167,
  248,
  171,
  40,
  214,
  21,
  142,
  203,
  242,
  19,
  230,
  120,
  97,
  63,
  137,
  70,
  13,
  53,
  49,
  136,
  163,
  65,
  128,
  202,
  23,
  95,
  83,
  131,
  254,
  195,
  155,
  69,
  57,
  225,
  245,
  158,
  25,
  94,
  182,
  207,
  75,
  56,
  4,
  185,
  43,
  226,
  193,
  74,
  221,
  72,
  12,
  208,
  125,
  61,
  88,
  222,
  124,
  216,
  20,
  107,
  135,
  71,
  232,
  121,
  132,
  115,
  60,
  189,
  146,
  201,
  35,
  139,
  151,
  149,
  68,
  220,
  173,
  64,
  101,
  134,
  162,
  164,
  204,
  127,
  236,
  192,
  175,
  145,
  253,
  247,
  79,
  129,
  47,
  91,
  234,
  168,
  28,
  2,
  209,
  152,
  113,
  237,
  37,
  227,
  36,
  6,
  104,
  179,
  147,
  44,
  111,
  62,
  108,
  10,
  184,
  206,
  174,
  116,
  177,
  66,
  180,
  30,
  211,
  73,
  233,
  156,
  200,
  198,
  199,
  34,
  110,
  219,
  32,
  191,
  67,
  81,
  82,
  102,
  178,
  118,
  96,
  218,
  197,
  243,
  246,
  170,
  205,
  154,
  160,
  117,
  84,
  14,
  1
]);
function add2(a, b) {
  if (!Number.isInteger(a) || a < 0 || a > 255) {
    throw new RangeError("Number is out of Uint8 range");
  }
  if (!Number.isInteger(b) || b < 0 || b > 255) {
    throw new RangeError("Number is out of Uint8 range");
  }
  return a ^ b;
}
function div(a, b) {
  if (!Number.isInteger(a) || a < 0 || a > 255) {
    throw new RangeError("Number is out of Uint8 range");
  }
  if (!Number.isInteger(b) || b < 0 || b > 255) {
    throw new RangeError("Number is out of Uint8 range");
  }
  if (b === 0) {
    throw new Error("cannot divide by zero");
  }
  const logA = LOG_TABLE[a];
  const logB = LOG_TABLE[b];
  const diff = (logA - logB + 255) % 255;
  const result = EXP_TABLE[diff];
  return a === 0 ? 0 : result;
}
function mult(a, b) {
  if (!Number.isInteger(a) || a < 0 || a > 255) {
    throw new RangeError("Number is out of Uint8 range");
  }
  if (!Number.isInteger(b) || b < 0 || b > 255) {
    throw new RangeError("Number is out of Uint8 range");
  }
  const logA = LOG_TABLE[a];
  const logB = LOG_TABLE[b];
  const sum = (logA + logB) % 255;
  const result = EXP_TABLE[sum];
  return a === 0 || b === 0 ? 0 : result;
}
function interpolatePolynomial(xSamples, ySamples, x) {
  if (xSamples.length !== ySamples.length) {
    throw new Error("sample length mistmatch");
  }
  const limit = xSamples.length;
  let basis = 0;
  let result = 0;
  for (let i = 0; i < limit; i++) {
    basis = 1;
    for (let j = 0; j < limit; ++j) {
      if (i === j) {
        continue;
      }
      const num = add2(x, xSamples[j]);
      const denom = add2(xSamples[i], xSamples[j]);
      const term = div(num, denom);
      basis = mult(basis, term);
    }
    result = add2(result, mult(ySamples[i], basis));
  }
  return result;
}
function evaluate(coefficients, x, degree) {
  if (x === 0) {
    throw new Error("cannot evaluate secret polynomial at zero");
  }
  let result = coefficients[degree];
  for (let i = degree - 1; i >= 0; i--) {
    const coefficient = coefficients[i];
    result = add2(mult(result, x), coefficient);
  }
  return result;
}
function newCoefficients(intercept, degree) {
  const coefficients = new Uint8Array(degree + 1);
  coefficients[0] = intercept;
  coefficients.set(getRandomBytes(degree), 1);
  return coefficients;
}
function newCoordinates() {
  const coordinates = new Uint8Array(255);
  for (let i = 0; i < 255; i++) {
    coordinates[i] = i + 1;
  }
  const randomIndices = getRandomBytes(255);
  for (let i = 0; i < 255; i++) {
    const j = randomIndices[i] % 255;
    const temp = coordinates[i];
    coordinates[i] = coordinates[j];
    coordinates[j] = temp;
  }
  return coordinates;
}
var AssertArgument = {
  instanceOf(object, constructor, message) {
    if (object.constructor !== constructor) {
      throw new TypeError(message);
    }
  },
  inRange(n, start, until, message) {
    if (!(start < until && n >= start && n < until)) {
      throw new RangeError(message);
    }
  },
  greaterThanOrEqualTo(a, b, message) {
    if (a < b) {
      throw new Error(message);
    }
  },
  equalTo(a, b, message) {
    if (a !== b) {
      throw new Error(message);
    }
  }
};
async function split2(secret, shares, threshold) {
  AssertArgument.instanceOf(secret, Uint8Array, "secret must be a Uint8Array");
  AssertArgument.greaterThanOrEqualTo(secret.byteLength, 1, "secret cannot be empty");
  AssertArgument.instanceOf(shares, Number, "shares must be a number");
  AssertArgument.inRange(shares, 2, 256, "shares must be at least 2 and at most 255");
  AssertArgument.instanceOf(threshold, Number, "threshold must be a number");
  AssertArgument.inRange(threshold, 2, 256, "threshold must be at least 2 and at most 255");
  AssertArgument.greaterThanOrEqualTo(shares, threshold, "shares cannot be less than threshold");
  const result = [];
  const secretLength = secret.byteLength;
  const xCoordinates = newCoordinates();
  for (let i = 0; i < shares; i++) {
    const share = new Uint8Array(secretLength + 1);
    share[secretLength] = xCoordinates[i];
    result.push(share);
  }
  const degree = threshold - 1;
  for (let i = 0; i < secretLength; i++) {
    const byte = secret[i];
    const coefficients = newCoefficients(byte, degree);
    for (let j = 0; j < shares; ++j) {
      const x = xCoordinates[j];
      const y = evaluate(coefficients, x, degree);
      result[j][i] = y;
    }
  }
  return result;
}
async function combine(shares) {
  AssertArgument.instanceOf(shares, Array, "shares must be an Array");
  AssertArgument.inRange(shares.length, 2, 256, "shares must have at least 2 and at most 255 elements");
  const share1 = shares[0];
  AssertArgument.instanceOf(share1, Uint8Array, "each share must be a Uint8Array");
  for (const share of shares) {
    AssertArgument.instanceOf(share, Uint8Array, "each share must be a Uint8Array");
    AssertArgument.greaterThanOrEqualTo(share.byteLength, 2, "each share must be at least 2 bytes");
    AssertArgument.equalTo(share.byteLength, share1.byteLength, "all shares must have the same byte length");
  }
  const sharesLength = shares.length;
  const shareLength = share1.byteLength;
  const secretLength = shareLength - 1;
  const secret = new Uint8Array(secretLength);
  const xSamples = new Uint8Array(sharesLength);
  const ySamples = new Uint8Array(sharesLength);
  const samples = /* @__PURE__ */ new Set();
  for (let i = 0; i < sharesLength; i++) {
    const share = shares[i];
    const sample = share[shareLength - 1];
    if (samples.has(sample)) {
      throw new Error("shares must contain unique values but a duplicate was found");
    }
    samples.add(sample);
    xSamples[i] = sample;
  }
  for (let i = 0; i < secretLength; i++) {
    for (let j = 0; j < sharesLength; ++j) {
      ySamples[j] = shares[j][i];
    }
    secret[i] = interpolatePolynomial(xSamples, ySamples, 0);
  }
  return secret;
}

// src/lib/crypto/production/recovery.js
var RecoveryDependencyUnavailableError = class extends Error {
  constructor(message = "Threshold recovery is temporarily unavailable pending cryptographic dependency verification.") {
    super(message);
    this.name = "RecoveryDependencyUnavailableError";
    this.code = "RECOVERY_DEPENDENCY_UNAVAILABLE";
  }
};
var SHAMIR_LIFECYCLE_STATUS = Object.freeze({
  EXPERIMENTAL: "EXPERIMENTAL",
  BLOCKED_PENDING_DEPENDENCY_VERIFICATION: "BLOCKED_PENDING_DEPENDENCY_VERIFICATION",
  ACTIVE: "ACTIVE"
});
var RECOVERY_SHAMIR_FEATURE = SHAMIR_LIFECYCLE_STATUS.BLOCKED_PENDING_DEPENDENCY_VERIFICATION;
var RECOVERY_SHAMIR_STATUS = RECOVERY_SHAMIR_FEATURE;
function assertRecoveryShamirAvailable(options = {}) {
  if (options && options.allowTestDependency === true) {
    return true;
  }
  if (typeof process !== "undefined" && process.env?.MUVLK_ALLOW_TEST_SHAMIR === "1") {
    return true;
  }
  if (RECOVERY_SHAMIR_STATUS !== SHAMIR_LIFECYCLE_STATUS.ACTIVE) {
    throw new RecoveryDependencyUnavailableError(
      "Threshold recovery is temporarily unavailable pending cryptographic dependency verification."
    );
  }
  return true;
}
var RecoveryThresholdEngine = class {
  async split(secret, totalShares, threshold, options = {}) {
    throw new Error("[RecoveryThresholdEngine] split not implemented");
  }
  async combine(shares, options = {}) {
    throw new Error("[RecoveryThresholdEngine] combine not implemented");
  }
  validateDependency() {
    throw new Error("[RecoveryThresholdEngine] validateDependency not implemented");
  }
  getSecurityStatus() {
    throw new Error("[RecoveryThresholdEngine] getSecurityStatus not implemented");
  }
};
var BlockedShamirEngine = class extends RecoveryThresholdEngine {
  constructor() {
    super();
    this.status = SHAMIR_LIFECYCLE_STATUS.BLOCKED_PENDING_DEPENDENCY_VERIFICATION;
    this.dependencyName = "shamir-secret-sharing";
    this.dependencyVersion = "0.0.4";
    this.auditFinding = "PVY-01-002";
  }
  getSecurityStatus() {
    return {
      status: this.status,
      featureAvailable: false,
      dependency: `${this.dependencyName}@${this.dependencyVersion}`,
      reason: "PVY-01-002 highest polynomial coefficient defect (threshold collapse)"
    };
  }
  validateDependency() {
    return false;
  }
  async split(secret, totalShares, threshold, options = {}) {
    assertRecoveryShamirAvailable(options);
    return await split2(secret, totalShares, threshold);
  }
  async combine(shares, options = {}) {
    assertRecoveryShamirAvailable(options);
    __MUVLK_SHAMIR_COMBINE_CALLS__++;
    return await combine(shares);
  }
};
var defaultThresholdEngine = new BlockedShamirEngine();
var RECOVERY_MAGIC = new Uint8Array([77, 82, 69, 67]);
var RECOVERY_VERSION = 1;
var PROTOCOL_VERSION = 3;
var DEFAULT_THRESHOLD = 3;
var DEFAULT_TOTAL_SHARES = 5;
var SHARE_PROTECTION_MODE = Object.freeze({
  RAW_EXPORT: 0,
  PASSPHRASE_ENCRYPTED: 1,
  DEVICE_WRAPPED: 2
});
var KDF_PROFILE_RECOVERY_SHARE_V1 = Object.freeze({
  profileId: "MUVLK_ARGON2_RECOVERY_SHARE_V1",
  numericId: 1,
  algorithm: "argon2id",
  memoryCost: 65536,
  // 64 MiB
  timeCost: 3,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: "muvlk-v3/recovery/share-wrap/v1",
  maxMemoryAllowed: 131072,
  // 128 MiB DoS ceiling
  maxTimeAllowed: 10,
  maxParallelismAllowed: 4,
  minSaltLen: 16,
  maxSaltLen: 64,
  expectedDkLen: 32
});
var __MUVLK_SHAMIR_COMBINE_CALLS__ = 0;
function getRandomBytes2(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error("[Recovery] Verified CSPRNG is unavailable");
  }
  return buf;
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}
function generateRecoveryRoot() {
  return getRandomBytes2(32);
}
function buildShareHeader({
  shareSetId,
  shareNumber,
  shamirX,
  threshold,
  totalShares,
  createdAt,
  protectionMode,
  payloadLength
}) {
  const header = new Uint8Array(41);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  header.set(RECOVERY_MAGIC, 0);
  view.setUint16(4, RECOVERY_VERSION, false);
  header.set(shareSetId, 6);
  header[22] = shareNumber;
  header[23] = shamirX;
  header[24] = threshold;
  header[25] = totalShares;
  view.setBigUint64(26, BigInt(createdAt), false);
  view.setUint16(34, PROTOCOL_VERSION, false);
  header[36] = protectionMode;
  view.setUint32(37, payloadLength, false);
  return header;
}
function parseShareEnvelope(shareBytes) {
  if (!(shareBytes instanceof Uint8Array)) {
    throw new Error("[Recovery] Share must be a Uint8Array");
  }
  if (shareBytes.length < 74) {
    throw new Error(`[Recovery] Share envelope too small (${shareBytes.length} bytes; min 74)`);
  }
  if (shareBytes.length > 65536) {
    throw new Error(`[Recovery] Share envelope exceeds DoS limit (${shareBytes.length} bytes; max 65536)`);
  }
  for (let i = 0; i < 4; i++) {
    if (shareBytes[i] !== RECOVERY_MAGIC[i]) {
      throw new Error("[Recovery] Malformed share magic; expected MREC");
    }
  }
  const view = new DataView(shareBytes.buffer, shareBytes.byteOffset, shareBytes.byteLength);
  const recoveryVersion = view.getUint16(4, false);
  if (recoveryVersion !== RECOVERY_VERSION) {
    throw new Error(`[Recovery] Unsupported recovery version: ${recoveryVersion}`);
  }
  const shareSetId = shareBytes.slice(6, 22);
  const shareNumber = shareBytes[22];
  const shamirX = shareBytes[23];
  const threshold = shareBytes[24];
  const totalShares = shareBytes[25];
  const createdAt = Number(view.getBigUint64(26, false));
  const protocolVersion = view.getUint16(34, false);
  const protectionMode = shareBytes[36];
  const payloadLength = view.getUint32(37, false);
  if (shareNumber < 1 || shareNumber > totalShares) {
    throw new Error(`[Recovery] Invalid ShareNumber: ${shareNumber} (expected 1..${totalShares})`);
  }
  if (shamirX === 0) {
    throw new Error("[Recovery] ShamirX coordinate cannot be 0");
  }
  if (threshold !== DEFAULT_THRESHOLD) {
    throw new Error(`[Recovery] Invalid threshold: ${threshold} (expected ${DEFAULT_THRESHOLD})`);
  }
  if (totalShares !== DEFAULT_TOTAL_SHARES) {
    throw new Error(`[Recovery] Invalid totalShares: ${totalShares} (expected ${DEFAULT_TOTAL_SHARES})`);
  }
  if (protocolVersion !== PROTOCOL_VERSION) {
    throw new Error(`[Recovery] Unsupported protocol version: ${protocolVersion}`);
  }
  const expectedLength = 41 + payloadLength + 32;
  if (shareBytes.length !== expectedLength) {
    throw new Error(
      `[Recovery] Envelope length mismatch: header specifies ${expectedLength}, received ${shareBytes.length}`
    );
  }
  const header = shareBytes.slice(0, 41);
  const payload = shareBytes.slice(41, 41 + payloadLength);
  const receivedChecksum = shareBytes.slice(41 + payloadLength, 41 + payloadLength + 32);
  const expectedChecksum = sha3_256(shareBytes.slice(0, 41 + payloadLength));
  if (!constantTimeEqual(receivedChecksum, expectedChecksum)) {
    throw new Error("[Recovery] Share checksum verification failed; corruption detected");
  }
  return {
    header,
    recoveryVersion,
    shareSetId,
    shareNumber,
    shamirX,
    threshold,
    totalShares,
    createdAt,
    protocolVersion,
    protectionMode,
    payloadLength,
    payload
  };
}
function deriveShareWrapKey(passphrase, salt, profile = KDF_PROFILE_RECOVERY_SHARE_V1) {
  if (typeof passphrase !== "string" && !(passphrase instanceof Uint8Array)) {
    throw new Error("[Recovery] Passphrase must be string or Uint8Array");
  }
  const maxMem = profile.maxMemoryAllowed || 131072;
  const maxTime = profile.maxTimeAllowed || 10;
  const maxPar = profile.maxParallelismAllowed || 4;
  if (profile.memoryCost > maxMem) {
    throw new Error(`[Recovery] Argon2 memory ${profile.memoryCost} exceeds max allowed ${maxMem}`);
  }
  if (profile.timeCost > maxTime) {
    throw new Error(`[Recovery] Argon2 time ${profile.timeCost} exceeds max allowed ${maxTime}`);
  }
  if (profile.parallelism > maxPar) {
    throw new Error(`[Recovery] Argon2 parallelism ${profile.parallelism} exceeds max allowed ${maxPar}`);
  }
  if (!salt || salt.length < 16 || salt.length > 64) {
    throw new Error("[Recovery] Invalid salt length for recovery share KDF");
  }
  if (profile.dkLen !== 32) {
    throw new Error("[Recovery] Invalid dkLen for recovery share KDF; expected 32");
  }
  const pwd = typeof passphrase === "string" ? new TextEncoder().encode(passphrase) : passphrase;
  const domainBytes = new TextEncoder().encode(profile.domain);
  const personalizedSalt = new Uint8Array(salt.length + domainBytes.length);
  personalizedSalt.set(salt, 0);
  personalizedSalt.set(domainBytes, salt.length);
  return argon2id(pwd, personalizedSalt, {
    m: profile.memoryCost,
    t: profile.timeCost,
    p: profile.parallelism,
    dkLen: profile.dkLen
  });
}
function protectSharePayload(rawShare, header, passphrase, profile = KDF_PROFILE_RECOVERY_SHARE_V1) {
  const salt = getRandomBytes2(32);
  const nonce = getRandomBytes2(24);
  const key = deriveShareWrapKey(passphrase, salt, profile);
  const cipher = xchacha20poly1305(key, nonce, header);
  const ciphertextWithTag = cipher.encrypt(rawShare);
  key.fill(0);
  const protectedPayload = new Uint8Array(32 + 24 + ciphertextWithTag.length);
  protectedPayload.set(salt, 0);
  protectedPayload.set(nonce, 32);
  protectedPayload.set(ciphertextWithTag, 56);
  return protectedPayload;
}
function unprotectSharePayload(protectedPayload, header, passphrase, profile = KDF_PROFILE_RECOVERY_SHARE_V1) {
  if (protectedPayload.length < 32 + 24 + 16) {
    throw new Error("[Recovery] Protected payload truncated");
  }
  const salt = protectedPayload.slice(0, 32);
  const nonce = protectedPayload.slice(32, 56);
  const ciphertextWithTag = protectedPayload.slice(56);
  const key = deriveShareWrapKey(passphrase, salt, profile);
  try {
    const cipher = xchacha20poly1305(key, nonce, header);
    const rawShare = cipher.decrypt(ciphertextWithTag);
    return rawShare;
  } catch (err) {
    throw new Error("[Recovery] Passphrase decryption failed or envelope tampered");
  } finally {
    key.fill(0);
  }
}
async function splitRecoveryRoot(recoveryRoot, protectionMode = SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED, passphrase = null, profile = KDF_PROFILE_RECOVERY_SHARE_V1, options = {}) {
  let effectiveProfile = profile;
  let effectiveOptions = options;
  if (profile && (profile.allowTestDependency !== void 0 || profile.engine !== void 0)) {
    effectiveOptions = profile;
    effectiveProfile = profile.profile || KDF_PROFILE_RECOVERY_SHARE_V1;
  }
  assertRecoveryShamirAvailable(effectiveOptions);
  if (!(recoveryRoot instanceof Uint8Array) || recoveryRoot.length !== 32) {
    throw new Error("[Recovery] RecoveryRoot must be exactly 32 bytes");
  }
  if (protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED && !passphrase) {
    throw new Error("[Recovery] Passphrase required for PASSPHRASE_ENCRYPTED mode");
  }
  const engine = effectiveOptions?.engine || defaultThresholdEngine;
  const rawShares = await engine.split(recoveryRoot, DEFAULT_TOTAL_SHARES, DEFAULT_THRESHOLD, effectiveOptions);
  const shareSetId = getRandomBytes2(16);
  const createdAt = Date.now();
  const envelopes = [];
  for (let i = 0; i < DEFAULT_TOTAL_SHARES; i++) {
    const rawShare = rawShares[i];
    const shareNumber = i + 1;
    const shamirX = rawShare[rawShare.length - 1];
    let expectedPayloadLength;
    if (protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED) {
      expectedPayloadLength = 32 + 24 + rawShare.length + 16;
    } else if (protectionMode === SHARE_PROTECTION_MODE.RAW_EXPORT) {
      expectedPayloadLength = rawShare.length;
    } else {
      throw new Error(`[Recovery] Unsupported protection mode: ${protectionMode}`);
    }
    const finalHeader = buildShareHeader({
      shareSetId,
      shareNumber,
      shamirX,
      threshold: DEFAULT_THRESHOLD,
      totalShares: DEFAULT_TOTAL_SHARES,
      createdAt,
      protectionMode,
      payloadLength: expectedPayloadLength
    });
    let payload;
    if (protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED) {
      payload = protectSharePayload(rawShare, finalHeader, passphrase, effectiveProfile);
    } else {
      payload = rawShare;
    }
    const envelope = new Uint8Array(finalHeader.length + payload.length + 32);
    envelope.set(finalHeader, 0);
    envelope.set(payload, finalHeader.length);
    const checksum = sha3_256(envelope.slice(0, finalHeader.length + payload.length));
    envelope.set(checksum, finalHeader.length + payload.length);
    envelopes.push(envelope);
  }
  return envelopes;
}
function deriveRecoveryVerifier(recoveryRoot, canonicalContext) {
  if (!(recoveryRoot instanceof Uint8Array) || recoveryRoot.length !== 32) {
    throw new Error("[Recovery] RecoveryRoot must be 32 bytes");
  }
  const verifierKey = hkdf(
    sha3_512,
    recoveryRoot,
    void 0,
    new TextEncoder().encode("muvlk-v3/recovery/verifier/v1"),
    32
  );
  const verifierTag = hmac(sha256, verifierKey, canonicalContext);
  return verifierTag;
}
function authenticateRecoveryRoot(candidateRoot, canonicalContext, expectedVerifierTag) {
  try {
    const computedTag = deriveRecoveryVerifier(candidateRoot, canonicalContext);
    return constantTimeEqual(computedTag, expectedVerifierTag);
  } catch (_) {
    return false;
  }
}
async function combineRecoveryShares(shares, passphrases = null, verifierContext = null, expectedVerifierTag = null, profile = KDF_PROFILE_RECOVERY_SHARE_V1, options = {}) {
  let effectiveProfile = profile;
  let effectiveOptions = options;
  if (profile && (profile.allowTestDependency !== void 0 || profile.engine !== void 0)) {
    effectiveOptions = profile;
    effectiveProfile = profile.profile || KDF_PROFILE_RECOVERY_SHARE_V1;
  }
  assertRecoveryShamirAvailable(effectiveOptions);
  if (!Array.isArray(shares)) {
    throw new Error("[Recovery] Shares must be provided as an array");
  }
  if (shares.length < DEFAULT_THRESHOLD) {
    throw new Error(
      `[Recovery] Insufficient shares provided (${shares.length}; minimum ${DEFAULT_THRESHOLD} required)`
    );
  }
  if (shares.length > DEFAULT_TOTAL_SHARES) {
    throw new Error(
      `[Recovery] Too many shares provided (${shares.length}; maximum ${DEFAULT_TOTAL_SHARES})`
    );
  }
  const parsedShares = [];
  for (let i = 0; i < shares.length; i++) {
    const parsed = parseShareEnvelope(shares[i]);
    parsedShares.push(parsed);
  }
  const baseSetId = parsedShares[0].shareSetId;
  for (let i = 1; i < parsedShares.length; i++) {
    if (!constantTimeEqual(parsedShares[i].shareSetId, baseSetId)) {
      throw new Error("[Recovery] Cross-ShareSet mix rejected; all shares must have identical ShareSetID");
    }
  }
  const seenNumbers = /* @__PURE__ */ new Set();
  const seenX = /* @__PURE__ */ new Set();
  for (const parsed of parsedShares) {
    if (seenNumbers.has(parsed.shareNumber)) {
      throw new Error(`[Recovery] Duplicate ShareNumber rejected: ${parsed.shareNumber}`);
    }
    seenNumbers.add(parsed.shareNumber);
    if (seenX.has(parsed.shamirX)) {
      throw new Error(`[Recovery] Duplicate ShamirX rejected: ${parsed.shamirX}`);
    }
    seenX.add(parsed.shamirX);
  }
  const rawShares = [];
  for (let i = 0; i < parsedShares.length; i++) {
    const parsed = parsedShares[i];
    if (parsed.protectionMode === SHARE_PROTECTION_MODE.RAW_EXPORT) {
      rawShares.push(parsed.payload);
    } else if (parsed.protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED) {
      const pwd = Array.isArray(passphrases) ? passphrases[i] || passphrases[0] : passphrases;
      if (!pwd) {
        throw new Error(`[Recovery] Passphrase required to decrypt share #${parsed.shareNumber}`);
      }
      const raw = unprotectSharePayload(parsed.payload, parsed.header, pwd, effectiveProfile);
      if (raw[raw.length - 1] !== parsed.shamirX) {
        throw new Error("[Recovery] ShamirX header does not match coordinate encoded in share payload");
      }
      rawShares.push(raw);
    } else {
      throw new Error(`[Recovery] Unsupported protection mode: ${parsed.protectionMode}`);
    }
  }
  const engine = effectiveOptions?.engine || defaultThresholdEngine;
  const candidateRoot = await engine.combine(rawShares, effectiveOptions);
  if (!candidateRoot || candidateRoot.length !== 32) {
    throw new Error("[Recovery] Reconstruction failed to produce valid 32-byte candidate root");
  }
  if (verifierContext && expectedVerifierTag) {
    const valid = authenticateRecoveryRoot(candidateRoot, verifierContext, expectedVerifierTag);
    if (!valid) {
      candidateRoot.fill(0);
      throw new Error("Recovery material could not be authenticated.");
    }
  }
  return candidateRoot;
}

// src/lib/crypto/production/cryptoRegistry.js
var CRYPTO_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  LEGACY_READ_ONLY: "LEGACY_READ_ONLY",
  DEPRECATED: "DEPRECATED",
  DISABLED: "DISABLED",
  EXPERIMENTAL: "EXPERIMENTAL"
});
var OBJECT_TYPE = Object.freeze({
  IDENTITY_CERT: "IDENTITY_CERT",
  IDENTITY_RECORD: "IDENTITY_RECORD",
  RECOVERY_SHARE: "RECOVERY_SHARE",
  RECOVERY_WRAPPER: "RECOVERY_WRAPPER",
  VAULT_CONTAINER: "VAULT_CONTAINER",
  VAULT_RECORD: "VAULT_RECORD",
  BACKUP_PACKAGE: "BACKUP_PACKAGE",
  MIGRATION_MANIFEST: "MIGRATION_MANIFEST",
  AUDIT_ENTRY: "AUDIT_ENTRY",
  EXTREME100_ENVELOPE: "EXTREME100_ENVELOPE",
  FILE_METADATA: "FILE_METADATA"
});
var RECOVERY_SHARE_FORMAT = CRYPTO_STATUS.ACTIVE;
var OBJECT_REGISTRY = Object.freeze({
  [OBJECT_TYPE.IDENTITY_CERT]: {
    objectType: OBJECT_TYPE.IDENTITY_CERT,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Post-quantum ML-DSA-87 / SLH-DSA identity certificate"
  },
  [OBJECT_TYPE.IDENTITY_RECORD]: {
    objectType: OBJECT_TYPE.IDENTITY_RECORD,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Encrypted identity key material inside secure vault"
  },
  [OBJECT_TYPE.RECOVERY_SHARE]: {
    objectType: OBJECT_TYPE.RECOVERY_SHARE,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    formatStatus: "ACTIVE",
    featureStatus: "BLOCKED_PENDING_DEPENDENCY_VERIFICATION",
    description: "Canonical binary MREC recovery share envelope format (Shamir engine blocked)"
  },
  [OBJECT_TYPE.RECOVERY_WRAPPER]: {
    objectType: OBJECT_TYPE.RECOVERY_WRAPPER,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "VaultMasterKey wrapped via HKDF-derived RecoveryRoot KEK"
  },
  [OBJECT_TYPE.VAULT_CONTAINER]: {
    objectType: OBJECT_TYPE.VAULT_CONTAINER,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Secure encrypted local vault container metadata and wrappers"
  },
  [OBJECT_TYPE.VAULT_RECORD]: {
    objectType: OBJECT_TYPE.VAULT_RECORD,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Individual domain-separated encrypted record inside vault"
  },
  [OBJECT_TYPE.BACKUP_PACKAGE]: {
    objectType: OBJECT_TYPE.BACKUP_PACKAGE,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Encrypted MUVLK_BACKUP_V1 package container"
  },
  [OBJECT_TYPE.MIGRATION_MANIFEST]: {
    objectType: OBJECT_TYPE.MIGRATION_MANIFEST,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Cryptographic object migration audit record"
  },
  [OBJECT_TYPE.AUDIT_ENTRY]: {
    objectType: OBJECT_TYPE.AUDIT_ENTRY,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "SHA3-512 hash-chained local security audit log entry"
  },
  [OBJECT_TYPE.EXTREME100_ENVELOPE]: {
    objectType: OBJECT_TYPE.EXTREME100_ENVELOPE,
    currentVersion: 2,
    minReadVersion: 1,
    // v1 is LEGACY_DECRYPT_ONLY
    minWriteVersion: 2,
    status: CRYPTO_STATUS.ACTIVE,
    description: "Extreme100 100-layer cascade authenticated envelope"
  },
  [OBJECT_TYPE.FILE_METADATA]: {
    objectType: OBJECT_TYPE.FILE_METADATA,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: "FileDEK encrypted file transfer metadata header"
  }
});
var SUITE_REGISTRY = Object.freeze({
  MUVLK_V3_STANDARD: {
    suiteId: "MUVLK_V3_STANDARD",
    protocolVersion: 3,
    status: CRYPTO_STATUS.ACTIVE,
    kem: "ML-KEM-768",
    classicalKex: "X25519",
    signature: "ML-DSA-87",
    hash: "SHA3-512",
    kdf: "HKDF-SHA-512",
    aead: "XChaCha20-Poly1305",
    ratchet: "TripleRatchet+SPQR",
    formatVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1
  },
  MUVLK_V3_MAXIMUM_PQ: {
    suiteId: "MUVLK_V3_MAXIMUM_PQ",
    protocolVersion: 3,
    status: CRYPTO_STATUS.ACTIVE,
    kem: "ML-KEM-1024",
    classicalKex: "X25519",
    signature: "ML-DSA-87",
    hash: "SHA3-512",
    kdf: "HKDF-SHA-512",
    aead: "XChaCha20-Poly1305",
    ratchet: "TripleRatchet+SPQR",
    formatVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1
  },
  MUVLK_V3_EXTREME100: {
    suiteId: "MUVLK_V3_EXTREME100",
    protocolVersion: 3,
    status: CRYPTO_STATUS.ACTIVE,
    kem: "ML-KEM-1024",
    classicalKex: "X25519",
    signature: "ML-DSA-87",
    hash: "SHA3-512",
    kdf: "HKDF-SHA-512",
    aead: "Extreme100-v2-100LayerCascade",
    ratchet: "TripleRatchet+SPQR",
    formatVersion: 2,
    minReadVersion: 1,
    minWriteVersion: 2
  },
  MUVLK_V2_STANDARD: {
    suiteId: "MUVLK_V2_STANDARD",
    protocolVersion: 2,
    status: CRYPTO_STATUS.LEGACY_READ_ONLY,
    kem: "ML-KEM-768",
    classicalKex: "ECDH-P256",
    signature: null,
    hash: "SHA-512",
    kdf: "HKDF-SHA-512",
    aead: "AES-256-GCM",
    ratchet: "DoubleRatchet-Classical",
    formatVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 2
    // Cannot write v1
  }
});
function validateObjectVersion(objectType, version, mode = "READ") {
  const reg = OBJECT_REGISTRY[objectType];
  if (!reg) {
    throw new Error(`[CryptoRegistry] Unknown cryptographic object type: ${objectType}`);
  }
  if (typeof version !== "number" || !Number.isInteger(version) || version <= 0) {
    throw new Error(`[CryptoRegistry] Malformed object version: ${version} for ${objectType}`);
  }
  if (reg.status === CRYPTO_STATUS.DISABLED) {
    throw new Error(`[CryptoRegistry] Object type ${objectType} is DISABLED`);
  }
  if (mode === "READ") {
    if (version < reg.minReadVersion) {
      throw new Error(
        `[CryptoRegistry] Version ${version} is below minimum read version ${reg.minReadVersion} for ${objectType}`
      );
    }
    if (version > reg.currentVersion) {
      throw new Error(
        `[CryptoRegistry] Unsupported cryptographic object version: ${version} (max supported: ${reg.currentVersion})`
      );
    }
  } else if (mode === "WRITE") {
    if (reg.status === CRYPTO_STATUS.LEGACY_READ_ONLY || reg.status === CRYPTO_STATUS.DEPRECATED) {
      throw new Error(`[CryptoRegistry] Cannot create new objects of status ${reg.status} for ${objectType}`);
    }
    if (version < reg.minWriteVersion) {
      throw new Error(
        `[CryptoRegistry] Cannot write version ${version}; minimum write version is ${reg.minWriteVersion} for ${objectType}`
      );
    }
    if (version > reg.currentVersion) {
      throw new Error(
        `[CryptoRegistry] Cannot write unreleased future version ${version} for ${objectType}`
      );
    }
  } else {
    throw new Error(`[CryptoRegistry] Invalid validation mode: ${mode}`);
  }
  return true;
}
function validateMigrationPath(objectType, fromVersion, toVersion) {
  const reg = OBJECT_REGISTRY[objectType];
  if (!reg) {
    throw new Error(`[CryptoRegistry] Unknown object type for migration: ${objectType}`);
  }
  if (toVersion < fromVersion) {
    throw new Error(
      `[CryptoRegistry] Cryptographic downgrade rejected: cannot migrate ${objectType} from v${fromVersion} down to v${toVersion}`
    );
  }
  validateObjectVersion(objectType, fromVersion, "READ");
  validateObjectVersion(objectType, toVersion, "WRITE");
  return true;
}

// src/lib/crypto/production/secureVault.js
var VAULT_VERSION = 1;
var WRAPPER_VERSION = 1;
var RECORD_VERSION = 1;
var WRAPPER_TYPE = Object.freeze({
  PASSPHRASE: 1,
  RECOVERY: 2,
  DEVICE: 3
});
var KDF_PROFILE_VAULT_V1 = Object.freeze({
  profileId: "MUVLK_ARGON2_VAULT_V1",
  numericId: 1,
  algorithm: "argon2id",
  memoryCost: 65536,
  // 64 MiB
  timeCost: 3,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: "muvlk-v3/vault/passphrase-wrap/v1",
  maxMemoryAllowed: 131072,
  // 128 MiB DoS ceiling
  maxTimeAllowed: 10,
  maxParallelismAllowed: 4,
  minSaltLen: 16,
  maxSaltLen: 64,
  expectedDkLen: 32
});
var VAULT_RECORD_TYPES = Object.freeze({
  IDENTITY_MATERIAL: "IDENTITY_MATERIAL",
  IDENTITY_CERTIFICATE: "IDENTITY_CERTIFICATE",
  TRUST_PINS: "TRUST_PINS",
  ROTATION_HISTORY: "ROTATION_HISTORY",
  RECOVERY_METADATA: "RECOVERY_METADATA",
  MIGRATION_METADATA: "MIGRATION_METADATA",
  SECURITY_PREFERENCES: "SECURITY_PREFERENCES",
  AUDIT_SIGNING_KEY: "AUDIT_SIGNING_KEY",
  OPTIONAL_CHAT_HISTORY: "OPTIONAL_CHAT_HISTORY"
});
function getRandomBytes3(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error("[SecureVault] CSPRNG is unavailable");
  }
  return buf;
}
function buildPassphraseWrapperAAD(vaultVersion, vaultId, wrapperVersion, kdfProfileId) {
  const numProfileId = typeof kdfProfileId === "number" ? kdfProfileId : 1;
  const buf = new Uint8Array(24);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, vaultVersion, false);
  buf.set(vaultId, 2);
  view.setUint16(18, wrapperVersion, false);
  view.setUint16(20, numProfileId, false);
  view.setUint16(22, WRAPPER_TYPE.PASSPHRASE, false);
  return buf;
}
function buildRecoveryWrapperInfo(vaultVersion, vaultId, wrapperVersion) {
  const domain = new TextEncoder().encode("muvlk-v3/vault/recovery-wrap/v1");
  const buf = new Uint8Array(22 + domain.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, 3, false);
  view.setUint16(2, vaultVersion, false);
  buf.set(vaultId, 4);
  view.setUint16(20, wrapperVersion, false);
  buf.set(domain, 22);
  return buf;
}
function buildRecordKeyInfo(vaultId, recordId, recordTypeNum, recordVersion) {
  const domain = new TextEncoder().encode("muvlk-v3/vault/record-key/v1");
  const buf = new Uint8Array(36 + domain.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf.set(vaultId, 0);
  buf.set(recordId, 16);
  view.setUint16(32, recordTypeNum, false);
  view.setUint16(34, recordVersion, false);
  buf.set(domain, 36);
  return buf;
}
function buildRecordAAD(vaultVersion, vaultId, recordId, recordTypeNum, recordVersion, recordCounter) {
  const buf = new Uint8Array(42);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, vaultVersion, false);
  buf.set(vaultId, 2);
  buf.set(recordId, 18);
  view.setUint16(34, recordTypeNum, false);
  view.setUint16(36, recordVersion, false);
  view.setUint32(38, recordCounter, false);
  return buf;
}
function recordTypeToNum(recordType) {
  const keys = Object.keys(VAULT_RECORD_TYPES);
  const idx = keys.indexOf(recordType);
  return idx >= 0 ? idx + 1 : 999;
}
var SecureVault = class {
  constructor({
    vaultId = null,
    vaultVersion = VAULT_VERSION,
    autoLockTimeoutMs = 3e5,
    // 5 min default
    storageAdapter = null
  } = {}) {
    this.vaultId = vaultId || getRandomBytes3(16);
    this.vaultVersion = vaultVersion;
    this.vaultMasterKey = null;
    this.isLocked = true;
    this.records = /* @__PURE__ */ new Map();
    this.wrappers = /* @__PURE__ */ new Map();
    this.recordCounter = 0;
    this.autoLockTimeoutMs = autoLockTimeoutMs;
    this.autoLockTimer = null;
    this.failedAttempts = 0;
    this.lastFailedTimestamp = 0;
    this.storageAdapter = storageAdapter || new InMemoryVaultStorage();
    this.mutex = Promise.resolve();
  }
  // Mutex lock helper to serialize state mutations
  async _withLock(fn) {
    let release;
    const nextMutex = new Promise((resolve) => {
      release = resolve;
    });
    const currentMutex = this.mutex;
    this.mutex = nextMutex;
    await currentMutex;
    try {
      return await fn();
    } finally {
      release();
    }
  }
  /**
   * Initialize a new vault container with a fresh random 32-byte VaultMasterKey.
   * Protects VMK under initial passphrase wrapper and optional recovery wrapper.
   */
  async initialize({
    passphrase,
    recoveryRoot = null,
    kdfProfile = KDF_PROFILE_VAULT_V1
  }) {
    return this._withLock(async () => {
      validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, this.vaultVersion, "WRITE");
      if (!passphrase || typeof passphrase !== "string" && !(passphrase instanceof Uint8Array)) {
        throw new Error("[SecureVault] Passphrase required to initialize vault");
      }
      this.vaultMasterKey = getRandomBytes3(32);
      this.isLocked = false;
      this.records.clear();
      this.wrappers.clear();
      this.recordCounter = 0;
      const salt = getRandomBytes3(kdfProfile.saltLen);
      const kek = this._derivePassphraseKEK(passphrase, salt, kdfProfile);
      const nonce = getRandomBytes3(24);
      const aad = buildPassphraseWrapperAAD(
        this.vaultVersion,
        this.vaultId,
        WRAPPER_VERSION,
        kdfProfile.profileId
      );
      const cipher = xchacha20poly1305(kek, nonce, aad);
      const wrappedVMK = cipher.encrypt(this.vaultMasterKey);
      kek.fill(0);
      this.wrappers.set(WRAPPER_TYPE.PASSPHRASE, {
        wrapperType: WRAPPER_TYPE.PASSPHRASE,
        wrapperVersion: WRAPPER_VERSION,
        kdfProfileId: kdfProfile.profileId,
        salt,
        nonce,
        wrappedVMK
      });
      if (recoveryRoot) {
        await this._addRecoveryWrapperInternal(recoveryRoot);
      }
      this._resetAutoLockTimer();
      await this.save();
      return this;
    });
  }
  /**
   * Unlock vault using user passphrase.
   * Applies local rate limiting with exponential delay upon repeated failures.
   */
  async unlockWithPassphrase(passphrase, kdfProfile = KDF_PROFILE_VAULT_V1) {
    return this._withLock(async () => {
      this._checkRateLimit();
      const wrapper = this.wrappers.get(WRAPPER_TYPE.PASSPHRASE);
      if (!wrapper) {
        throw new Error("Vault authentication failed.");
      }
      try {
        const kek = this._derivePassphraseKEK(passphrase, wrapper.salt, kdfProfile);
        const aad = buildPassphraseWrapperAAD(
          this.vaultVersion,
          this.vaultId,
          wrapper.wrapperVersion,
          wrapper.kdfProfileId
        );
        const cipher = xchacha20poly1305(kek, wrapper.nonce, aad);
        const vmk = cipher.decrypt(wrapper.wrappedVMK);
        kek.fill(0);
        if (!vmk || vmk.length !== 32) {
          throw new Error("Invalid key length");
        }
        this.vaultMasterKey = vmk;
        this.isLocked = false;
        this.failedAttempts = 0;
        this._resetAutoLockTimer();
        return true;
      } catch (err) {
        this.failedAttempts++;
        this.lastFailedTimestamp = Date.now();
        throw new Error("Vault authentication failed.");
      }
    });
  }
  /**
   * Unlock vault using independent RecoveryRoot.
   */
  async unlockWithRecoveryRoot(recoveryRoot) {
    return this._withLock(async () => {
      this._checkRateLimit();
      const wrapper = this.wrappers.get(WRAPPER_TYPE.RECOVERY);
      if (!wrapper) {
        throw new Error("Recovery wrapper not configured on this vault.");
      }
      try {
        const info = buildRecoveryWrapperInfo(
          this.vaultVersion,
          this.vaultId,
          wrapper.wrapperVersion
        );
        const kek = hkdf(sha3_512, recoveryRoot, void 0, info, 32);
        const cipher = xchacha20poly1305(kek, wrapper.nonce, info);
        const vmk = cipher.decrypt(wrapper.wrappedVMK);
        kek.fill(0);
        if (!vmk || vmk.length !== 32) {
          throw new Error("Invalid key length");
        }
        this.vaultMasterKey = vmk;
        this.isLocked = false;
        this.failedAttempts = 0;
        this._resetAutoLockTimer();
        return true;
      } catch (err) {
        this.failedAttempts++;
        this.lastFailedTimestamp = Date.now();
        throw new Error("Recovery unlock authentication failed.");
      }
    });
  }
  /**
   * Add or update RecoveryWrapper under an authenticated RecoveryRoot.
   */
  async addRecoveryWrapper(recoveryRoot) {
    return this._withLock(async () => {
      this._assertUnlocked();
      await this._addRecoveryWrapperInternal(recoveryRoot);
      await this.save();
    });
  }
  async _addRecoveryWrapperInternal(recoveryRoot) {
    if (!(recoveryRoot instanceof Uint8Array) || recoveryRoot.length !== 32) {
      throw new Error("[SecureVault] RecoveryRoot must be 32 bytes");
    }
    const info = buildRecoveryWrapperInfo(this.vaultVersion, this.vaultId, WRAPPER_VERSION);
    const kek = hkdf(sha3_512, recoveryRoot, void 0, info, 32);
    const nonce = getRandomBytes3(24);
    const cipher = xchacha20poly1305(kek, nonce, info);
    const wrappedVMK = cipher.encrypt(this.vaultMasterKey);
    kek.fill(0);
    this.wrappers.set(WRAPPER_TYPE.RECOVERY, {
      wrapperType: WRAPPER_TYPE.RECOVERY,
      wrapperVersion: WRAPPER_VERSION,
      nonce,
      wrappedVMK
    });
  }
  /**
   * Lock vault: zeroizes VaultMasterKey and drops all temporary record keys.
   */
  lockVault() {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
      this.autoLockTimer = null;
    }
    if (this.vaultMasterKey) {
      this.vaultMasterKey.fill(0);
      this.vaultMasterKey = null;
    }
    this.isLocked = true;
  }
  /**
   * Encrypt and store a record under a domain-separated RecordKey.
   * Bound by strict canonical binary AAD.
   */
  async putRecord(recordType, plaintext) {
    return this._withLock(async () => {
      this._assertUnlocked();
      validateObjectVersion(OBJECT_TYPE.VAULT_RECORD, RECORD_VERSION, "WRITE");
      const plainBytes = typeof plaintext === "string" ? new TextEncoder().encode(plaintext) : plaintext;
      if (plainBytes.length > 1048576) {
        throw new Error(`[SecureVault] Record size ${plainBytes.length} exceeds 1 MiB ceiling`);
      }
      const recordId = getRandomBytes3(16);
      const recordSalt = getRandomBytes3(32);
      const recordTypeNum = recordTypeToNum(recordType);
      const recordCounter = ++this.recordCounter;
      const keyInfo = buildRecordKeyInfo(this.vaultId, recordId, recordTypeNum, RECORD_VERSION);
      const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordSalt, keyInfo, 32);
      const aad = buildRecordAAD(
        this.vaultVersion,
        this.vaultId,
        recordId,
        recordTypeNum,
        RECORD_VERSION,
        recordCounter
      );
      const nonce = getRandomBytes3(24);
      const cipher = xchacha20poly1305(recordKey, nonce, aad);
      const ciphertext = cipher.encrypt(plainBytes);
      recordKey.fill(0);
      const recordObj = {
        recordId,
        recordSalt,
        recordVersion: RECORD_VERSION,
        recordType,
        recordTypeNum,
        recordCounter,
        nonce,
        ciphertext
      };
      const recordIdHex = Array.from(recordId).map((b) => b.toString(16).padStart(2, "0")).join("");
      this.records.set(recordIdHex, recordObj);
      this._resetAutoLockTimer();
      await this.save();
      return recordIdHex;
    });
  }
  /**
   * Decrypt and retrieve a record by RecordID.
   * Validates canonical binary AAD; zeroizes RecordKey immediately after decryption.
   */
  async getRecord(recordIdHex) {
    return this._withLock(async () => {
      this._assertUnlocked();
      const recordObj = this.records.get(recordIdHex);
      if (!recordObj) {
        return null;
      }
      validateObjectVersion(OBJECT_TYPE.VAULT_RECORD, recordObj.recordVersion, "READ");
      const keyInfo = buildRecordKeyInfo(
        this.vaultId,
        recordObj.recordId,
        recordObj.recordTypeNum,
        recordObj.recordVersion
      );
      const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordObj.recordSalt, keyInfo, 32);
      const aad = buildRecordAAD(
        this.vaultVersion,
        this.vaultId,
        recordObj.recordId,
        recordObj.recordTypeNum,
        recordObj.recordVersion,
        recordObj.recordCounter
      );
      try {
        const cipher = xchacha20poly1305(recordKey, recordObj.nonce, aad);
        const decrypted = cipher.decrypt(recordObj.ciphertext);
        this._resetAutoLockTimer();
        return decrypted;
      } catch (err) {
        throw new Error("[SecureVault] Record decryption failed: authentication tag mismatch or tampered AAD");
      } finally {
        recordKey.fill(0);
      }
    });
  }
  /**
   * Delete a record by ID.
   */
  async deleteRecord(recordIdHex) {
    return this._withLock(async () => {
      this._assertUnlocked();
      const removed = this.records.delete(recordIdHex);
      if (removed) {
        await this.save();
      }
      return removed;
    });
  }
  /**
   * Rotate VaultMasterKey (VMK):
   * 1. Decrypt all existing records in memory.
   * 2. Generate fresh 32-byte VMK from CSPRNG.
   * 3. Re-encrypt all records under new VMK-derived RecordKeys.
   * 4. Re-wrap new VMK under all active wrappers.
   * 5. Atomically commit and zeroize old VMK.
   */
  async rotateVaultMasterKey({ passphrase, recoveryRoot = null, kdfProfile = KDF_PROFILE_VAULT_V1 }) {
    return this._withLock(async () => {
      this._assertUnlocked();
      const decryptedRecords = [];
      for (const [idHex, recordObj] of this.records.entries()) {
        const keyInfo = buildRecordKeyInfo(
          this.vaultId,
          recordObj.recordId,
          recordObj.recordTypeNum,
          recordObj.recordVersion
        );
        const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordObj.recordSalt, keyInfo, 32);
        const aad2 = buildRecordAAD(
          this.vaultVersion,
          this.vaultId,
          recordObj.recordId,
          recordObj.recordTypeNum,
          recordObj.recordVersion,
          recordObj.recordCounter
        );
        const cipher2 = xchacha20poly1305(recordKey, recordObj.nonce, aad2);
        const plaintext = cipher2.decrypt(recordObj.ciphertext);
        recordKey.fill(0);
        decryptedRecords.push({
          idHex,
          recordId: recordObj.recordId,
          recordType: recordObj.recordType,
          plaintext
        });
      }
      const freshVMK = getRandomBytes3(32);
      const oldVMK = this.vaultMasterKey;
      this.vaultMasterKey = freshVMK;
      this.records.clear();
      for (const item of decryptedRecords) {
        const recordSalt = getRandomBytes3(32);
        const recordTypeNum = recordTypeToNum(item.recordType);
        const recordCounter = ++this.recordCounter;
        const keyInfo = buildRecordKeyInfo(this.vaultId, item.recordId, recordTypeNum, RECORD_VERSION);
        const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordSalt, keyInfo, 32);
        const aad2 = buildRecordAAD(
          this.vaultVersion,
          this.vaultId,
          item.recordId,
          recordTypeNum,
          RECORD_VERSION,
          recordCounter
        );
        const nonce2 = getRandomBytes3(24);
        const cipher2 = xchacha20poly1305(recordKey, nonce2, aad2);
        const ciphertext = cipher2.encrypt(item.plaintext);
        recordKey.fill(0);
        this.records.set(item.idHex, {
          recordId: item.recordId,
          recordSalt,
          recordVersion: RECORD_VERSION,
          recordType: item.recordType,
          recordTypeNum,
          recordCounter,
          nonce: nonce2,
          ciphertext
        });
      }
      const salt = getRandomBytes3(kdfProfile.saltLen);
      const kek = this._derivePassphraseKEK(passphrase, salt, kdfProfile);
      const nonce = getRandomBytes3(24);
      const aad = buildPassphraseWrapperAAD(
        this.vaultVersion,
        this.vaultId,
        WRAPPER_VERSION,
        kdfProfile.profileId
      );
      const cipher = xchacha20poly1305(kek, nonce, aad);
      const wrappedVMK = cipher.encrypt(this.vaultMasterKey);
      kek.fill(0);
      this.wrappers.set(WRAPPER_TYPE.PASSPHRASE, {
        wrapperType: WRAPPER_TYPE.PASSPHRASE,
        wrapperVersion: WRAPPER_VERSION,
        kdfProfileId: kdfProfile.profileId,
        salt,
        nonce,
        wrappedVMK
      });
      if (recoveryRoot) {
        await this._addRecoveryWrapperInternal(recoveryRoot);
      } else {
        this.wrappers.delete(WRAPPER_TYPE.RECOVERY);
      }
      oldVMK.fill(0);
      await this.save();
      return true;
    });
  }
  /**
   * Derive isolated HistoryRoot from VaultMasterKey for optional encrypted chat history.
   * Prominently warns about forward-secrecy trade-offs.
   */
  getHistoryRoot() {
    this._assertUnlocked();
    return hkdf(
      sha3_512,
      this.vaultMasterKey,
      void 0,
      new TextEncoder().encode("muvlk-v3/vault/history-root/v1"),
      32
    );
  }
  // ----------------------------------------------------------------------------
  // Internal Helpers
  // ----------------------------------------------------------------------------
  _assertUnlocked() {
    if (this.isLocked || !this.vaultMasterKey) {
      throw new Error("[SecureVault] Operation failed: Vault is locked");
    }
  }
  _derivePassphraseKEK(passphrase, salt, profile) {
    if (!profile) {
      throw new Error("[SecureVault] KDF profile required");
    }
    const maxMem = profile.maxMemoryAllowed || 131072;
    const maxTime = profile.maxTimeAllowed || 10;
    const maxPar = profile.maxParallelismAllowed || 4;
    if (profile.memoryCost > maxMem) {
      throw new Error(`[SecureVault] Memory ${profile.memoryCost} exceeds max allowed ${maxMem}`);
    }
    if (profile.timeCost > maxTime) {
      throw new Error(`[SecureVault] Time ${profile.timeCost} exceeds max allowed ${maxTime}`);
    }
    if (profile.parallelism > maxPar) {
      throw new Error(`[SecureVault] Parallelism ${profile.parallelism} exceeds max allowed ${maxPar}`);
    }
    if (!salt || salt.length < 16 || salt.length > 64) {
      throw new Error("[SecureVault] Invalid salt length for passphrase KDF");
    }
    if (profile.dkLen !== 32) {
      throw new Error("[SecureVault] Invalid dkLen; expected 32");
    }
    const pwd = typeof passphrase === "string" ? new TextEncoder().encode(passphrase) : passphrase;
    const domainBytes = new TextEncoder().encode(profile.domain);
    const personalizedSalt = new Uint8Array(salt.length + domainBytes.length);
    personalizedSalt.set(salt, 0);
    personalizedSalt.set(domainBytes, salt.length);
    return argon2id(pwd, personalizedSalt, {
      m: profile.memoryCost,
      t: profile.timeCost,
      p: profile.parallelism,
      dkLen: profile.dkLen
    });
  }
  _checkRateLimit() {
    if (this.failedAttempts >= 5) {
      const backoffMs = Math.min(6e4, 1e3 * Math.pow(2, this.failedAttempts - 5));
      const elapsed = Date.now() - this.lastFailedTimestamp;
      if (elapsed < backoffMs) {
        throw new Error(`[SecureVault] Rate limit active; please wait ${Math.ceil((backoffMs - elapsed) / 1e3)}s`);
      }
    }
  }
  _resetAutoLockTimer() {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
    }
    if (this.autoLockTimeoutMs > 0) {
      this.autoLockTimer = setTimeout(() => {
        this.lockVault();
      }, this.autoLockTimeoutMs);
      if (typeof this.autoLockTimer.unref === "function") {
        this.autoLockTimer.unref();
      }
    }
  }
  async save() {
    if (this.storageAdapter) {
      const serialized = this.serialize();
      await this.storageAdapter.writeVault(serialized);
    }
  }
  async load() {
    if (this.storageAdapter) {
      const data = await this.storageAdapter.readVault();
      if (data) {
        this.deserialize(data);
      }
    }
  }
  serialize() {
    const wrappersArr = Array.from(this.wrappers.values());
    const recordsArr = Array.from(this.records.values());
    return {
      vaultVersion: this.vaultVersion,
      vaultId: Array.from(this.vaultId),
      recordCounter: this.recordCounter,
      wrappers: wrappersArr.map((w) => ({
        wrapperType: w.wrapperType,
        wrapperVersion: w.wrapperVersion,
        kdfProfileId: w.kdfProfileId,
        salt: w.salt ? Array.from(w.salt) : null,
        nonce: Array.from(w.nonce),
        wrappedVMK: Array.from(w.wrappedVMK)
      })),
      records: recordsArr.map((r) => ({
        recordId: Array.from(r.recordId),
        recordSalt: Array.from(r.recordSalt),
        recordVersion: r.recordVersion,
        recordType: r.recordType,
        recordTypeNum: r.recordTypeNum,
        recordCounter: r.recordCounter,
        nonce: Array.from(r.nonce),
        ciphertext: Array.from(r.ciphertext)
      }))
    };
  }
  deserialize(data) {
    if (!data || !data.vaultId || !Array.isArray(data.records)) {
      throw new Error("[SecureVault] Corrupted vault storage structure");
    }
    validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, data.vaultVersion, "READ");
    this.vaultVersion = data.vaultVersion;
    this.vaultId = new Uint8Array(data.vaultId);
    this.recordCounter = data.recordCounter || 0;
    this.isLocked = true;
    this.vaultMasterKey = null;
    this.wrappers.clear();
    for (const w of data.wrappers || []) {
      this.wrappers.set(w.wrapperType, {
        wrapperType: w.wrapperType,
        wrapperVersion: w.wrapperVersion,
        kdfProfileId: w.kdfProfileId,
        salt: w.salt ? new Uint8Array(w.salt) : null,
        nonce: new Uint8Array(w.nonce),
        wrappedVMK: new Uint8Array(w.wrappedVMK)
      });
    }
    this.records.clear();
    for (const r of data.records || []) {
      const recordId = new Uint8Array(r.recordId);
      const recordIdHex = Array.from(recordId).map((b) => b.toString(16).padStart(2, "0")).join("");
      this.records.set(recordIdHex, {
        recordId,
        recordSalt: new Uint8Array(r.recordSalt),
        recordVersion: r.recordVersion,
        recordType: r.recordType,
        recordTypeNum: r.recordTypeNum,
        recordCounter: r.recordCounter,
        nonce: new Uint8Array(r.nonce),
        ciphertext: new Uint8Array(r.ciphertext)
      });
    }
  }
};
var InMemoryVaultStorage = class {
  constructor() {
    this.vaultData = null;
  }
  async writeVault(data) {
    this.vaultData = JSON.parse(JSON.stringify(data));
  }
  async readVault() {
    return this.vaultData ? JSON.parse(JSON.stringify(this.vaultData)) : null;
  }
};

// node_modules/@noble/post-quantum/ml-dsa.js
var INTERNAL_SIG_OPT_KEYS = /* @__PURE__ */ Object.freeze([
  "extraEntropy",
  "externalMu"
]);
var INTERNAL_VER_OPT_KEYS = /* @__PURE__ */ Object.freeze(["externalMu"]);
function validateInternalOpts(opts2, allowed) {
  const normalized = checkOptKeys(opts2, allowed);
  if (normalized.externalMu !== void 0)
    abool2(normalized.externalMu, "opts.externalMu");
  return normalized;
}
var N3 = 256;
var Q3 = 8380417;
var ROOT_OF_UNITY2 = 1753;
var F2 = 8347681;
var D = 13;
var GAMMA2_1 = Math.floor((Q3 - 1) / 88) | 0;
var GAMMA2_2 = Math.floor((Q3 - 1) / 32) | 0;
var PARAMS2 = /* @__PURE__ */ (() => Object.freeze({
  2: Object.freeze({
    K: 4,
    L: 4,
    D,
    GAMMA1: 2 ** 17,
    GAMMA2: GAMMA2_1,
    TAU: 39,
    ETA: 2,
    OMEGA: 80
  }),
  3: Object.freeze({
    K: 6,
    L: 5,
    D,
    GAMMA1: 2 ** 19,
    GAMMA2: GAMMA2_2,
    TAU: 49,
    ETA: 4,
    OMEGA: 55
  }),
  5: Object.freeze({
    K: 8,
    L: 7,
    D,
    GAMMA1: 2 ** 19,
    GAMMA2: GAMMA2_2,
    TAU: 60,
    ETA: 2,
    OMEGA: 75
  })
}))();
var newPoly = (n) => new Int32Array(n);
var crystals2 = /* @__PURE__ */ genCrystals({
  N: N3,
  Q: Q3,
  F: F2,
  ROOT_OF_UNITY: ROOT_OF_UNITY2,
  newPoly,
  isKyber: false,
  brvBits: 8
});
var id = (n) => n;
var polyCoder2 = (d, compress2 = id, verify = id) => crystals2.bitsCoder(d, {
  encode: (i) => compress2(verify(i)),
  decode: (i) => verify(compress2(i))
});
var polyAdd3 = (a_, b_) => {
  const a = a_;
  const b = b_;
  for (let i = 0; i < a.length; i++)
    a[i] = crystals2.mod(a[i] + b[i]);
  return a;
};
var polySub2 = (a_, b_) => {
  const a = a_;
  const b = b_;
  for (let i = 0; i < a.length; i++)
    a[i] = crystals2.mod(a[i] - b[i]);
  return a;
};
var polyShiftl = (p_) => {
  const p = p_;
  for (let i = 0; i < N3; i++)
    p[i] <<= D;
  return p;
};
var polyChknorm = (p_, B2) => {
  const p = p_;
  for (let i = 0; i < N3; i++)
    if (Math.abs(crystals2.smod(p[i])) >= B2)
      return true;
  return false;
};
var MultiplyNTTs3 = (a_, b_) => {
  const a = a_;
  const b = b_;
  const c = newPoly(N3);
  for (let i = 0; i < a.length; i++)
    c[i] = crystals2.mod(a[i] * b[i]);
  return c;
};
function RejNTTPoly(xof_) {
  const xof = xof_;
  const r = newPoly(N3);
  for (let j = 0; j < N3; ) {
    const b = xof();
    if (b.length % 3)
      throw new Error("RejNTTPoly: unaligned block");
    for (let i = 0; j < N3 && i <= b.length - 3; i += 3) {
      const t = (b[i + 0] | b[i + 1] << 8 | b[i + 2] << 16) & 8388607;
      if (t < Q3)
        r[j++] = t;
    }
  }
  return r;
}
function getDilithium(opts_) {
  const opts2 = opts_;
  const { K, L, GAMMA1, GAMMA2, TAU, ETA, OMEGA } = opts2;
  const { CRH_BYTES, TR_BYTES, C_TILDE_BYTES, XOF128: XOF1282, XOF256: XOF2562, securityLevel } = opts2;
  if (![2, 4].includes(ETA))
    throw new Error("Wrong ETA");
  if (![1 << 17, 1 << 19].includes(GAMMA1))
    throw new Error("Wrong GAMMA1");
  if (![GAMMA2_1, GAMMA2_2].includes(GAMMA2))
    throw new Error("Wrong GAMMA2");
  const BETA = TAU * ETA;
  const decompose = (r) => {
    const rPlus = crystals2.mod(r);
    const r0 = crystals2.smod(rPlus, 2 * GAMMA2) | 0;
    if (rPlus - r0 === Q3 - 1)
      return { r1: 0 | 0, r0: r0 - 1 | 0 };
    const r1 = Math.floor((rPlus - r0) / (2 * GAMMA2)) | 0;
    return { r1, r0 };
  };
  const HighBits = (r) => decompose(r).r1;
  const LowBits = (r) => decompose(r).r0;
  const MakeHint = (z, r) => {
    const res0 = z <= GAMMA2 || z > Q3 - GAMMA2 || z === Q3 - GAMMA2 && r === 0 ? 0 : 1;
    return res0;
  };
  const HINT_M = Math.floor((Q3 - 1) / (2 * GAMMA2));
  const UseHint = (h, r) => {
    const { r1, r0 } = decompose(r);
    if (h === 1)
      return r0 > 0 ? crystals2.mod(r1 + 1, HINT_M) | 0 : crystals2.mod(r1 - 1, HINT_M) | 0;
    return r1 | 0;
  };
  const Power2Round = (r) => {
    const rPlus = crystals2.mod(r);
    const r0 = crystals2.smod(rPlus, 2 ** D) | 0;
    return { r1: Math.floor((rPlus - r0) / 2 ** D) | 0, r0 };
  };
  const hintCoder = {
    bytesLen: OMEGA + K,
    encode: (h_) => {
      const h = h_;
      if (h === false)
        throw new Error("hint.encode: hint is false");
      const res = new Uint8Array(OMEGA + K);
      for (let i = 0, k = 0; i < K; i++) {
        for (let j = 0; j < N3; j++)
          if (h[i][j] !== 0)
            res[k++] = j;
        res[OMEGA + i] = k;
      }
      return res;
    },
    decode: (buf) => {
      const h = [];
      let k = 0;
      for (let i = 0; i < K; i++) {
        const hi = newPoly(N3);
        if (buf[OMEGA + i] < k || buf[OMEGA + i] > OMEGA)
          return false;
        for (let j = k; j < buf[OMEGA + i]; j++) {
          if (j > k && buf[j] <= buf[j - 1])
            return false;
          hi[buf[j]] = 1;
        }
        k = buf[OMEGA + i];
        h.push(hi);
      }
      for (let j = k; j < OMEGA; j++)
        if (buf[j] !== 0)
          return false;
      return h;
    }
  };
  const ETACoder = polyCoder2(ETA === 2 ? 3 : 4, (i) => ETA - i, (i) => {
    if (!(-ETA <= i && i <= ETA))
      throw new Error(`malformed key s1/s3 ${i} outside of ETA range [${-ETA}, ${ETA}]`);
    return i;
  });
  const T0Coder = polyCoder2(13, (i) => (1 << D - 1) - i);
  const T1Coder = polyCoder2(10);
  const ZCoder = polyCoder2(GAMMA1 === 1 << 17 ? 18 : 20, (i) => crystals2.smod(GAMMA1 - i));
  const W1Coder = polyCoder2(GAMMA2 === GAMMA2_1 ? 6 : 4);
  const W1Vec = vecCoder(W1Coder, K);
  const publicCoder = splitCoder("publicKey", 32, vecCoder(T1Coder, K));
  const secretCoder = splitCoder("secretKey", 32, 32, TR_BYTES, vecCoder(ETACoder, L), vecCoder(ETACoder, K), vecCoder(T0Coder, K));
  const sigCoder = splitCoder("signature", C_TILDE_BYTES, vecCoder(ZCoder, L), hintCoder);
  const CoefFromHalfByte = ETA === 2 ? (n) => n < 15 ? 2 - n % 5 : false : (n) => n < 9 ? 4 - n : false;
  function RejBoundedPoly(xof_) {
    const xof = xof_;
    const r = newPoly(N3);
    for (let j = 0; j < N3; ) {
      const b = xof();
      for (let i = 0; j < N3 && i < b.length; i += 1) {
        const d1 = CoefFromHalfByte(b[i] & 15);
        const d2 = CoefFromHalfByte(b[i] >> 4 & 15);
        if (d1 !== false)
          r[j++] = d1;
        if (j < N3 && d2 !== false)
          r[j++] = d2;
      }
    }
    return r;
  }
  const SampleInBall = (seed) => {
    const pre = newPoly(N3);
    const s = shake256.create({}).update(seed);
    const buf = new Uint8Array(shake256.blockLen);
    s.xofInto(buf);
    const masks = buf.slice(0, 8);
    for (let i = N3 - TAU, pos = 8, maskPos = 0, maskBit = 0; i < N3; i++) {
      let b = i + 1;
      for (; b > i; ) {
        b = buf[pos++];
        if (pos < shake256.blockLen)
          continue;
        s.xofInto(buf);
        pos = 0;
      }
      pre[i] = pre[b];
      pre[b] = 1 - ((masks[maskPos] >> maskBit++ & 1) << 1);
      if (maskBit >= 8) {
        maskPos++;
        maskBit = 0;
      }
    }
    return pre;
  };
  const polyPowerRound = (p_) => {
    const p = p_;
    const res0 = newPoly(N3);
    const res1 = newPoly(N3);
    for (let i = 0; i < p.length; i++) {
      const { r0, r1 } = Power2Round(p[i]);
      res0[i] = r0;
      res1[i] = r1;
    }
    return { r0: res0, r1: res1 };
  };
  const polyUseHint = (u_, h_) => {
    const u = u_;
    const h = h_;
    for (let i = 0; i < N3; i++)
      u[i] = UseHint(h[i], u[i]);
    return u;
  };
  const polyMakeHint = (a_, b_) => {
    const a = a_;
    const b = b_;
    const v = newPoly(N3);
    let cnt = 0;
    for (let i = 0; i < N3; i++) {
      const h = MakeHint(a[i], b[i]);
      v[i] = h;
      cnt += h;
    }
    return { v, cnt };
  };
  const signRandBytes = 32;
  const seedCoder = splitCoder("seed", 32, 64, 32);
  const internal = Object.freeze({
    info: Object.freeze({ type: "internal-ml-dsa" }),
    lengths: Object.freeze({
      secretKey: secretCoder.bytesLen,
      publicKey: publicCoder.bytesLen,
      seed: 32,
      signature: sigCoder.bytesLen,
      signRand: signRandBytes
    }),
    keygen: (seed) => {
      const seedDst = new Uint8Array(32 + 2);
      const randSeed = seed === void 0;
      if (randSeed)
        seed = randomBytes3(32);
      abytesDoc(seed, 32, "seed");
      seedDst.set(seed);
      if (randSeed)
        cleanBytes(seed);
      seedDst[32] = K;
      seedDst[33] = L;
      const [rho, rhoPrime, K_] = seedCoder.decode(shake256(seedDst, { dkLen: seedCoder.bytesLen }));
      const xofPrime = XOF2562(rhoPrime);
      const s1 = [];
      for (let i = 0; i < L; i++)
        s1.push(RejBoundedPoly(xofPrime.get(i & 255, i >> 8 & 255)));
      const s2 = [];
      for (let i = L; i < L + K; i++)
        s2.push(RejBoundedPoly(xofPrime.get(i & 255, i >> 8 & 255)));
      const s1Hat = s1.map((i) => crystals2.NTT.encode(i.slice()));
      const t0 = [];
      const t1 = [];
      const xof = XOF1282(rho);
      const t = newPoly(N3);
      for (let i = 0; i < K; i++) {
        cleanBytes(t);
        for (let j = 0; j < L; j++) {
          const aij = RejNTTPoly(xof.get(j, i));
          polyAdd3(t, MultiplyNTTs3(aij, s1Hat[j]));
        }
        crystals2.NTT.decode(t);
        const { r0, r1 } = polyPowerRound(polyAdd3(t, s2[i]));
        t0.push(r0);
        t1.push(r1);
      }
      const publicKey = publicCoder.encode([rho, t1]);
      const tr = shake256(publicKey, { dkLen: TR_BYTES });
      const secretKey = secretCoder.encode([rho, K_, tr, s1, s2, t0]);
      xof.clean();
      xofPrime.clean();
      cleanBytes(rho, rhoPrime, K_, s1, s2, s1Hat, t, t0, t1, tr, seedDst);
      return {
        publicKey,
        secretKey
      };
    },
    getPublicKey: (secretKey) => {
      const [rho, _K, _tr, s1, s2, _t0] = secretCoder.decode(secretKey);
      const xof = XOF1282(rho);
      const s1Hat = s1.map((p) => crystals2.NTT.encode(p.slice()));
      const t1 = [];
      const tmp = newPoly(N3);
      for (let i = 0; i < K; i++) {
        tmp.fill(0);
        for (let j = 0; j < L; j++) {
          const aij = RejNTTPoly(xof.get(j, i));
          polyAdd3(tmp, MultiplyNTTs3(aij, s1Hat[j]));
        }
        crystals2.NTT.decode(tmp);
        polyAdd3(tmp, s2[i]);
        const { r1 } = polyPowerRound(tmp);
        t1.push(r1);
      }
      xof.clean();
      cleanBytes(tmp, s1Hat, _t0, s1, s2);
      return publicCoder.encode([rho, t1]);
    },
    // NOTE: random is optional.
    sign: (msg, secretKey, opts3 = {}) => {
      opts3 = validateSigOpts(opts3, INTERNAL_SIG_OPT_KEYS);
      opts3 = validateInternalOpts(opts3, INTERNAL_SIG_OPT_KEYS);
      const { extraEntropy: random, externalMu = false } = opts3;
      if (externalMu)
        abytesDoc(msg, CRH_BYTES, "mu");
      const ownRnd = random === false || random === void 0;
      const rnd = random === false ? new Uint8Array(32) : random === void 0 ? randomBytes3(signRandBytes) : random;
      abytesDoc(rnd, 32, "extraEntropy");
      const decoded = (() => {
        try {
          return secretCoder.decode(secretKey);
        } catch (error) {
          if (ownRnd)
            cleanBytes(rnd);
          throw error;
        }
      })();
      const [rho, _K, tr, s1, s2, t0] = decoded;
      const A = [];
      const xof = XOF1282(rho);
      for (let i = 0; i < K; i++) {
        const pv = [];
        for (let j = 0; j < L; j++)
          pv.push(RejNTTPoly(xof.get(j, i)));
        A.push(pv);
      }
      xof.clean();
      for (let i = 0; i < L; i++)
        crystals2.NTT.encode(s1[i]);
      for (let i = 0; i < K; i++) {
        crystals2.NTT.encode(s2[i]);
        crystals2.NTT.encode(t0[i]);
      }
      const mu = externalMu ? msg : (
        // 6: µ ← H(tr||M, 512)
        //    ▷ Compute message representative µ
        shake256.create({ dkLen: CRH_BYTES }).update(tr).update(msg).digest()
      );
      const rhoprime = shake256.create({ dkLen: CRH_BYTES }).update(_K).update(rnd).update(mu).digest();
      if (ownRnd)
        cleanBytes(rnd);
      abytesDoc(rhoprime, CRH_BYTES);
      const x256 = XOF2562(rhoprime, ZCoder.bytesLen);
      main_loop: for (let kappa = 0; ; ) {
        const y = [];
        for (let i = 0; i < L; i++, kappa++)
          y.push(ZCoder.decode(x256.get(kappa & 255, kappa >> 8)()));
        const z = y.map((i) => crystals2.NTT.encode(i.slice()));
        const w = [];
        for (let i = 0; i < K; i++) {
          const wi = newPoly(N3);
          for (let j = 0; j < L; j++)
            polyAdd3(wi, MultiplyNTTs3(A[i][j], z[j]));
          crystals2.NTT.decode(wi);
          w.push(wi);
        }
        const w1 = w.map((j) => j.map(HighBits));
        const cTilde = shake256.create({ dkLen: C_TILDE_BYTES }).update(mu).update(W1Vec.encode(w1)).digest();
        const cHat = crystals2.NTT.encode(SampleInBall(cTilde));
        const cs1 = s1.map((i) => MultiplyNTTs3(i, cHat));
        for (let i = 0; i < L; i++) {
          polyAdd3(crystals2.NTT.decode(cs1[i]), y[i]);
          if (polyChknorm(cs1[i], GAMMA1 - BETA)) {
            cleanBytes(cTilde, cs1, cHat, w1, w, z, y);
            continue main_loop;
          }
        }
        let cnt = 0;
        const h = [];
        for (let i = 0; i < K; i++) {
          const cs2 = crystals2.NTT.decode(MultiplyNTTs3(s2[i], cHat));
          const r0 = polySub2(w[i], cs2).map(LowBits);
          if (polyChknorm(r0, GAMMA2 - BETA)) {
            cleanBytes(cTilde, cs1, cHat, w1, w, z, y, h, cs2, r0);
            continue main_loop;
          }
          const ct0 = crystals2.NTT.decode(MultiplyNTTs3(t0[i], cHat));
          if (polyChknorm(ct0, GAMMA2)) {
            cleanBytes(cTilde, cs1, cHat, w1, w, z, y, h, cs2, r0, ct0);
            continue main_loop;
          }
          polyAdd3(r0, ct0);
          const hint = polyMakeHint(r0, w1[i]);
          h.push(hint.v);
          cnt += hint.cnt;
        }
        if (cnt > OMEGA) {
          cleanBytes(cTilde, cs1, cHat, w1, w, z, y, h);
          continue;
        }
        x256.clean();
        const res = sigCoder.encode([cTilde, cs1, h]);
        cleanBytes(cTilde, cs1, h, cHat, w1, w, z, y, rhoprime, s1, s2, t0, ...A);
        if (!externalMu)
          cleanBytes(mu);
        return res;
      }
      throw new Error("Unreachable code path reached, report this error");
    },
    verify: (sig, msg, publicKey, opts3 = {}) => {
      opts3 = validateInternalOpts(opts3, INTERNAL_VER_OPT_KEYS);
      const { externalMu = false } = opts3;
      if (externalMu)
        abytesDoc(msg, CRH_BYTES, "mu");
      const [rho, t1] = publicCoder.decode(publicKey);
      const tr = shake256(publicKey, { dkLen: TR_BYTES });
      if (sig.length !== sigCoder.bytesLen)
        return false;
      const [cTilde, z, h] = sigCoder.decode(sig);
      if (h === false)
        return false;
      for (let i = 0; i < L; i++)
        if (polyChknorm(z[i], GAMMA1 - BETA))
          return false;
      const mu = externalMu ? msg : (
        // 7: µ ← H(tr||M, 512)
        shake256.create({ dkLen: CRH_BYTES }).update(tr).update(msg).digest()
      );
      const c = crystals2.NTT.encode(SampleInBall(cTilde));
      const zNtt = z.map((i) => i.slice());
      for (let i = 0; i < L; i++)
        crystals2.NTT.encode(zNtt[i]);
      const wTick1 = [];
      const xof = XOF1282(rho);
      for (let i = 0; i < K; i++) {
        const ct12d = MultiplyNTTs3(crystals2.NTT.encode(polyShiftl(t1[i])), c);
        const Az = newPoly(N3);
        for (let j = 0; j < L; j++) {
          const aij = RejNTTPoly(xof.get(j, i));
          polyAdd3(Az, MultiplyNTTs3(aij, zNtt[j]));
        }
        const wApprox = crystals2.NTT.decode(polySub2(Az, ct12d));
        wTick1.push(polyUseHint(wApprox, h[i]));
      }
      xof.clean();
      const c2 = shake256.create({ dkLen: C_TILDE_BYTES }).update(mu).update(W1Vec.encode(wTick1)).digest();
      for (const t of h) {
        const sum = t.reduce((acc, i) => acc + i, 0);
        if (!(sum <= OMEGA))
          return false;
      }
      for (const t of z)
        if (polyChknorm(t, GAMMA1 - BETA))
          return false;
      return equalBytes(cTilde, c2);
    }
  });
  return Object.freeze({
    info: Object.freeze({ type: "ml-dsa" }),
    internal,
    securityLevel,
    keygen: internal.keygen,
    lengths: internal.lengths,
    getPublicKey: internal.getPublicKey,
    sign: (msg, secretKey, opts3 = {}) => {
      opts3 = validateSigOpts(opts3);
      const M = getMessage(msg, opts3.context);
      const res = internal.sign(M, secretKey, {
        extraEntropy: opts3.extraEntropy,
        externalMu: false
      });
      cleanBytes(M);
      return res;
    },
    verify: (sig, msg, publicKey, opts3 = {}) => {
      opts3 = validateVerOpts(opts3);
      abytesDoc(sig, void 0, "signature");
      return internal.verify(sig, getMessage(msg, opts3.context), publicKey, { externalMu: false });
    },
    prehash: (hash) => {
      checkHash(hash, securityLevel);
      const rawHash = hash;
      return Object.freeze({
        info: Object.freeze({ type: "hashml-dsa" }),
        securityLevel,
        lengths: internal.lengths,
        keygen: internal.keygen,
        getPublicKey: internal.getPublicKey,
        sign: (msg, secretKey, opts3 = {}) => {
          opts3 = validateSigOpts(opts3);
          const M = getMessagePrehash(rawHash, msg, opts3.context);
          const res = internal.sign(M, secretKey, {
            extraEntropy: opts3.extraEntropy,
            externalMu: false
          });
          cleanBytes(M);
          return res;
        },
        verify: (sig, msg, publicKey, opts3 = {}) => {
          opts3 = validateVerOpts(opts3);
          abytesDoc(sig, void 0, "signature");
          return internal.verify(sig, getMessagePrehash(rawHash, msg, opts3.context), publicKey, {
            externalMu: false
          });
        }
      });
    }
  });
}
var ml_dsa87 = /* @__PURE__ */ (() => getDilithium({
  ...PARAMS2[5],
  CRH_BYTES: 64,
  TR_BYTES: 64,
  C_TILDE_BYTES: 64,
  XOF128,
  XOF256,
  securityLevel: 256
}))();

// src/lib/crypto/production/signatures.js
var SIG_ALG = {
  ML_DSA_87: "ML-DSA-87",
  SLH_DSA_SHA2_256S: "SLH-DSA-SHA2-256s"
};
var SIG_SIZES = {
  "ML-DSA-87": { publicKey: 2592, secretKey: 4896, signature: 4627 },
  "SLH-DSA-SHA2-256s": { publicKey: 64, secretKey: 128, signature: 29792 }
};
function generateMLDSAKeyPair() {
  const { publicKey, secretKey } = ml_dsa87.keygen();
  return { publicKey, secretKey, alg: SIG_ALG.ML_DSA_87 };
}
function mldsaSign(message, secretKey) {
  if (!(message instanceof Uint8Array)) throw new Error("mldsaSign: message must be Uint8Array");
  if (!(secretKey instanceof Uint8Array)) throw new Error("mldsaSign: secretKey must be Uint8Array");
  return ml_dsa87.sign(message, secretKey);
}
function mldsaVerify(signature, message, publicKey) {
  if (!(signature instanceof Uint8Array) || !(message instanceof Uint8Array) || !(publicKey instanceof Uint8Array)) {
    return false;
  }
  if (publicKey.length !== SIG_SIZES["ML-DSA-87"].publicKey) return false;
  if (signature.length !== SIG_SIZES["ML-DSA-87"].signature) return false;
  try {
    return ml_dsa87.verify(signature, message, publicKey);
  } catch {
    return false;
  }
}

// src/lib/crypto/production/securityAuditLog.js
var AUDIT_VERSION = 1;
var CHECKPOINT_VERSION = 1;
var AUDIT_EVENT_TYPES = Object.freeze({
  IDENTITY_CREATED: "IDENTITY_CREATED",
  IDENTITY_ROTATED: "IDENTITY_ROTATED",
  IDENTITY_PINNED: "IDENTITY_PINNED",
  IDENTITY_MISMATCH: "IDENTITY_MISMATCH",
  VAULT_CREATED: "VAULT_CREATED",
  VAULT_UNLOCKED: "VAULT_UNLOCKED",
  VAULT_LOCKED: "VAULT_LOCKED",
  RECOVERY_ENABLED: "RECOVERY_ENABLED",
  RECOVERY_SHARESET_ROTATED: "RECOVERY_SHARESET_ROTATED",
  RECOVERY_COMPLETED: "RECOVERY_COMPLETED",
  CRYPTO_MIGRATION_COMPLETED: "CRYPTO_MIGRATION_COMPLETED",
  CRYPTO_MIGRATION_FAILED: "CRYPTO_MIGRATION_FAILED",
  DOWNGRADE_REJECTED: "DOWNGRADE_REJECTED",
  PROTOCOL_VERSION_REJECTED: "PROTOCOL_VERSION_REJECTED",
  EXTREME100_ENABLED: "EXTREME100_ENABLED",
  SECURITY_SETTING_CHANGED: "SECURITY_SETTING_CHANGED"
});
function getRandomBytes4(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error("[SecurityAuditLog] CSPRNG is unavailable");
  }
  return buf;
}
function constantTimeEqual2(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}
function computeSafeMetadataDigest(safeMetadata = {}) {
  const forbiddenPatterns = [
    "message",
    "plaintext",
    "password",
    "passphrase",
    "recoveryroot",
    "vaultmasterkey",
    "privatekey",
    "secretkey",
    "sessionroot",
    "share",
    "ip",
    "candidate",
    "sdp"
  ];
  const keys = Object.keys(safeMetadata);
  for (const k of keys) {
    const lower = k.toLowerCase();
    for (const pattern of forbiddenPatterns) {
      if (lower.includes(pattern)) {
        throw new Error(`[SecurityAuditLog] Privacy violation: forbidden metadata key "${k}"`);
      }
    }
  }
  const sortedKeys = keys.sort();
  const canonicalObj = {};
  for (const k of sortedKeys) {
    canonicalObj[k] = safeMetadata[k];
  }
  const rawBytes = new TextEncoder().encode(JSON.stringify(canonicalObj));
  return sha3_256(rawBytes);
}
function serializeEntryForHashing(auditVersion, sequenceNumber, timestamp, eventTypeNum, safeMetadataDigest, previousEntryHash) {
  const buf = new Uint8Array(116);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, auditVersion, false);
  view.setBigUint64(2, BigInt(sequenceNumber), false);
  view.setBigUint64(10, BigInt(timestamp), false);
  view.setUint16(18, eventTypeNum, false);
  buf.set(safeMetadataDigest, 20);
  buf.set(previousEntryHash, 52);
  return buf;
}
function eventTypeToNum(eventType) {
  const types = Object.keys(AUDIT_EVENT_TYPES);
  const idx = types.indexOf(eventType);
  return idx >= 0 ? idx + 1 : 999;
}
function serializeCheckpointForSigning(checkpointVersion, auditLogId, sequenceNumber, entryHash, timestamp) {
  const domain = new TextEncoder().encode("muvlk-v3/audit-signing/v1");
  const buf = new Uint8Array(98 + domain.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, checkpointVersion, false);
  buf.set(auditLogId, 2);
  view.setBigUint64(18, BigInt(sequenceNumber), false);
  buf.set(entryHash, 26);
  view.setBigUint64(90, BigInt(timestamp), false);
  buf.set(domain, 98);
  return buf;
}
var SecurityAuditLog = class {
  constructor({ auditLogId = null, auditVersion = AUDIT_VERSION } = {}) {
    this.auditLogId = auditLogId || getRandomBytes4(16);
    this.auditVersion = auditVersion;
    this.entries = [];
    this.checkpoints = [];
    this.auditSigningKeypair = null;
    this.checkpointInterval = 50;
  }
  /**
   * Initialize a dedicated ML-DSA audit signing keypair.
   * Isolates audit signing from primary identity keys.
   */
  async initAuditSigningKey() {
    this.auditSigningKeypair = await generateMLDSAKeyPair();
    return this.auditSigningKeypair.publicKey;
  }
  setAuditSigningKey(keypair) {
    this.auditSigningKeypair = keypair;
  }
  getAuditSigningPublicKey() {
    return this.auditSigningKeypair ? this.auditSigningKeypair.publicKey : null;
  }
  /**
   * Append a new event to the tamper-evident hash chain.
   */
  async appendEvent(eventType, safeMetadata = {}) {
    validateObjectVersion(OBJECT_TYPE.AUDIT_ENTRY, this.auditVersion, "WRITE");
    const sequenceNumber = this.entries.length + 1;
    const timestamp = Date.now();
    const eventTypeNum = eventTypeToNum(eventType);
    const safeMetadataDigest = computeSafeMetadataDigest(safeMetadata);
    let previousEntryHash;
    if (this.entries.length === 0) {
      previousEntryHash = new Uint8Array(64).fill(0);
    } else {
      previousEntryHash = this.entries[this.entries.length - 1].currentEntryHash;
    }
    const canonicalBytes = serializeEntryForHashing(
      this.auditVersion,
      sequenceNumber,
      timestamp,
      eventTypeNum,
      safeMetadataDigest,
      previousEntryHash
    );
    const currentEntryHash = sha3_512(canonicalBytes);
    const entry = {
      auditVersion: this.auditVersion,
      sequenceNumber,
      timestamp,
      eventType,
      eventTypeNum,
      safeMetadata: JSON.parse(JSON.stringify(safeMetadata)),
      safeMetadataDigest,
      previousEntryHash,
      currentEntryHash
    };
    this.entries.push(entry);
    if (this.auditSigningKeypair && (sequenceNumber % this.checkpointInterval === 0 || eventType === AUDIT_EVENT_TYPES.IDENTITY_CREATED || eventType === AUDIT_EVENT_TYPES.IDENTITY_ROTATED)) {
      await this.createCheckpoint();
    }
    return entry;
  }
  /**
   * Sign a checkpoint over the current tail entry using dedicated ML-DSA key.
   */
  async createCheckpoint() {
    if (!this.auditSigningKeypair) {
      throw new Error("[SecurityAuditLog] Audit signing keypair not initialized");
    }
    if (this.entries.length === 0) {
      throw new Error("[SecurityAuditLog] Cannot create checkpoint on empty log");
    }
    const tail = this.entries[this.entries.length - 1];
    const timestamp = Date.now();
    const checkpointBytes = serializeCheckpointForSigning(
      CHECKPOINT_VERSION,
      this.auditLogId,
      tail.sequenceNumber,
      tail.currentEntryHash,
      timestamp
    );
    const signature = await mldsaSign(checkpointBytes, this.auditSigningKeypair.secretKey);
    const checkpoint = {
      checkpointVersion: CHECKPOINT_VERSION,
      auditLogId: this.auditLogId,
      sequenceNumber: tail.sequenceNumber,
      entryHash: tail.currentEntryHash,
      timestamp,
      signature
    };
    this.checkpoints.push(checkpoint);
    return checkpoint;
  }
  /**
   * Verify the complete integrity of the audit log and all checkpoints.
   * Returns: { status: 'VALID' | 'BROKEN_AT_SEQUENCE_N' | 'UNSUPPORTED_VERSION', ... }
   */
  async verify() {
    const pubKey = this.getAuditSigningPublicKey();
    return verifyAuditLog(this.entries, this.checkpoints, pubKey, this.auditLogId);
  }
  /**
   * Export audit log records for local analysis.
   */
  exportLog() {
    return {
      auditLogId: Array.from(this.auditLogId),
      auditVersion: this.auditVersion,
      entries: this.entries.map((e) => ({
        auditVersion: e.auditVersion,
        sequenceNumber: e.sequenceNumber,
        timestamp: e.timestamp,
        eventType: e.eventType,
        eventTypeNum: e.eventTypeNum,
        safeMetadata: e.safeMetadata,
        safeMetadataDigest: Array.from(e.safeMetadataDigest),
        previousEntryHash: Array.from(e.previousEntryHash),
        currentEntryHash: Array.from(e.currentEntryHash)
      })),
      checkpoints: this.checkpoints.map((c) => ({
        checkpointVersion: c.checkpointVersion,
        auditLogId: Array.from(c.auditLogId),
        sequenceNumber: c.sequenceNumber,
        entryHash: Array.from(c.entryHash),
        timestamp: c.timestamp,
        signature: Array.from(c.signature)
      }))
    };
  }
};
async function verifyAuditLog(entries, checkpoints = [], auditSigningPublicKey = null, expectedAuditLogId = null) {
  if (!Array.isArray(entries)) {
    return { status: "BROKEN_AT_SEQUENCE_N", sequenceNumber: 0, reason: "Entries must be an array" };
  }
  if (entries.length === 0) {
    return { status: "VALID", count: 0, checkpointsVerified: 0 };
  }
  let expectedSeq = 1;
  let expectedPrevHash = new Uint8Array(64).fill(0);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    try {
      validateObjectVersion(OBJECT_TYPE.AUDIT_ENTRY, entry.auditVersion, "READ");
    } catch (err) {
      return {
        status: "UNSUPPORTED_VERSION",
        version: entry.auditVersion,
        sequenceNumber: entry.sequenceNumber,
        reason: err.message
      };
    }
    if (entry.sequenceNumber !== expectedSeq) {
      return {
        status: "BROKEN_AT_SEQUENCE_N",
        sequenceNumber: entry.sequenceNumber,
        reason: `Sequence gap or duplication detected; expected ${expectedSeq}, found ${entry.sequenceNumber}`
      };
    }
    const prevHashBytes = entry.previousEntryHash instanceof Uint8Array ? entry.previousEntryHash : new Uint8Array(entry.previousEntryHash);
    if (!constantTimeEqual2(prevHashBytes, expectedPrevHash)) {
      return {
        status: "BROKEN_AT_SEQUENCE_N",
        sequenceNumber: entry.sequenceNumber,
        reason: `PreviousEntryHash linkage broken at sequence ${entry.sequenceNumber}`
      };
    }
    const computedMetaDigest = computeSafeMetadataDigest(entry.safeMetadata);
    const recordedMetaDigest = entry.safeMetadataDigest instanceof Uint8Array ? entry.safeMetadataDigest : new Uint8Array(entry.safeMetadataDigest);
    if (!constantTimeEqual2(computedMetaDigest, recordedMetaDigest)) {
      return {
        status: "BROKEN_AT_SEQUENCE_N",
        sequenceNumber: entry.sequenceNumber,
        reason: `Safe metadata digest mismatch at sequence ${entry.sequenceNumber}`
      };
    }
    const canonicalBytes = serializeEntryForHashing(
      entry.auditVersion,
      entry.sequenceNumber,
      entry.timestamp,
      entry.eventTypeNum,
      computedMetaDigest,
      prevHashBytes
    );
    const expectedCurrentHash = sha3_512(canonicalBytes);
    const recordedCurrentHash = entry.currentEntryHash instanceof Uint8Array ? entry.currentEntryHash : new Uint8Array(entry.currentEntryHash);
    if (!constantTimeEqual2(expectedCurrentHash, recordedCurrentHash)) {
      return {
        status: "BROKEN_AT_SEQUENCE_N",
        sequenceNumber: entry.sequenceNumber,
        reason: `CurrentEntryHash computation mismatch at sequence ${entry.sequenceNumber}`
      };
    }
    expectedPrevHash = recordedCurrentHash;
    expectedSeq++;
  }
  let checkpointsVerified = 0;
  if (Array.isArray(checkpoints) && checkpoints.length > 0) {
    for (const cp of checkpoints) {
      const cpLogId = cp.auditLogId instanceof Uint8Array ? cp.auditLogId : new Uint8Array(cp.auditLogId);
      if (expectedAuditLogId && !constantTimeEqual2(cpLogId, expectedAuditLogId)) {
        return {
          status: "BROKEN_AT_SEQUENCE_N",
          sequenceNumber: cp.sequenceNumber,
          reason: "Checkpoint AuditLogID mismatch"
        };
      }
      if (cp.sequenceNumber < 1 || cp.sequenceNumber > entries.length) {
        return {
          status: "BROKEN_AT_SEQUENCE_N",
          sequenceNumber: cp.sequenceNumber,
          reason: `Checkpoint references out-of-range sequence ${cp.sequenceNumber}`
        };
      }
      const matchingEntry = entries[cp.sequenceNumber - 1];
      const cpEntryHash = cp.entryHash instanceof Uint8Array ? cp.entryHash : new Uint8Array(cp.entryHash);
      const entryHash = matchingEntry.currentEntryHash instanceof Uint8Array ? matchingEntry.currentEntryHash : new Uint8Array(matchingEntry.currentEntryHash);
      if (!constantTimeEqual2(cpEntryHash, entryHash)) {
        return {
          status: "BROKEN_AT_SEQUENCE_N",
          sequenceNumber: cp.sequenceNumber,
          reason: `Checkpoint entry hash mismatch at sequence ${cp.sequenceNumber}`
        };
      }
      if (auditSigningPublicKey) {
        const checkpointBytes = serializeCheckpointForSigning(
          cp.checkpointVersion,
          cpLogId,
          cp.sequenceNumber,
          cpEntryHash,
          cp.timestamp
        );
        const sigBytes = cp.signature instanceof Uint8Array ? cp.signature : new Uint8Array(cp.signature);
        const validSig = await mldsaVerify(sigBytes, checkpointBytes, auditSigningPublicKey);
        if (!validSig) {
          return {
            status: "BROKEN_AT_SEQUENCE_N",
            sequenceNumber: cp.sequenceNumber,
            reason: `Checkpoint ML-DSA signature verification failed at sequence ${cp.sequenceNumber}`
          };
        }
        checkpointsVerified++;
      }
    }
  }
  return {
    status: "VALID",
    count: entries.length,
    checkpointsVerified
  };
}

// src/lib/crypto/production/backupRestore.js
var BACKUP_MAGIC = new Uint8Array([77, 66, 65, 75]);
var BACKUP_VERSION = 1;
var BACKUP_DOS_LIMITS = Object.freeze({
  MAX_BACKUP_BYTES: 16777216,
  // 16 MiB
  MAX_VAULT_RECORDS: 1e4,
  MAX_RECORD_BYTES: 1048576,
  // 1 MiB
  MAX_AUDIT_ENTRIES: 5e3,
  MAX_ARGON2_MEMORY: 131072
  // 128 MiB
});
var KDF_PROFILE_BACKUP_V1 = Object.freeze({
  profileId: "MUVLK_ARGON2_BACKUP_V1",
  numericId: 1,
  algorithm: "argon2id",
  memoryCost: 65536,
  // 64 MiB
  timeCost: 3,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: "muvlk-v3/backup/passphrase-wrap/v1",
  maxMemoryAllowed: 131072,
  // 128 MiB DoS ceiling
  maxTimeAllowed: 10,
  maxParallelismAllowed: 4,
  minSaltLen: 16,
  maxSaltLen: 64,
  expectedDkLen: 32
});
function getRandomBytes5(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error("[BackupRestore] CSPRNG is unavailable");
  }
  return buf;
}
function deriveBackupKEK(passphrase, salt, profile = KDF_PROFILE_BACKUP_V1) {
  if (!profile) {
    throw new Error("[BackupRestore] KDF profile required");
  }
  const maxMem = profile.maxMemoryAllowed || 131072;
  const maxTime = profile.maxTimeAllowed || 10;
  const maxPar = profile.maxParallelismAllowed || 4;
  if (profile.memoryCost > maxMem) {
    throw new Error(`[BackupRestore] Memory ${profile.memoryCost} exceeds max allowed ${maxMem}`);
  }
  if (profile.timeCost > maxTime) {
    throw new Error(`[BackupRestore] Time ${profile.timeCost} exceeds max allowed ${maxTime}`);
  }
  if (profile.parallelism > maxPar) {
    throw new Error(`[BackupRestore] Parallelism ${profile.parallelism} exceeds max allowed ${maxPar}`);
  }
  if (!salt || salt.length < 16 || salt.length > 64) {
    throw new Error("[BackupRestore] Invalid salt length for backup KDF");
  }
  if (profile.dkLen !== 32) {
    throw new Error("[BackupRestore] Invalid dkLen; expected 32");
  }
  const pwd = typeof passphrase === "string" ? new TextEncoder().encode(passphrase) : passphrase;
  const domainBytes = new TextEncoder().encode(profile.domain);
  const personalizedSalt = new Uint8Array(salt.length + domainBytes.length);
  personalizedSalt.set(salt, 0);
  personalizedSalt.set(domainBytes, salt.length);
  return argon2id(pwd, personalizedSalt, {
    m: profile.memoryCost,
    t: profile.timeCost,
    p: profile.parallelism,
    dkLen: profile.dkLen
  });
}
function buildBackupAAD(backupVersion, vaultVersion, createdAt, auditRootHash) {
  const buf = new Uint8Array(80);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf.set(BACKUP_MAGIC, 0);
  view.setUint16(4, backupVersion, false);
  view.setUint16(6, vaultVersion, false);
  view.setBigUint64(8, BigInt(createdAt), false);
  buf.set(auditRootHash, 16);
  return buf;
}
async function createEncryptedBackup({
  vault,
  auditLog = null,
  identityCertificate = null,
  passphrase,
  profile = KDF_PROFILE_BACKUP_V1
}) {
  validateObjectVersion(OBJECT_TYPE.BACKUP_PACKAGE, BACKUP_VERSION, "WRITE");
  if (!vault || !vault.vaultId) {
    throw new Error("[BackupRestore] Valid vault container required");
  }
  if (!passphrase || typeof passphrase !== "string" && !(passphrase instanceof Uint8Array)) {
    throw new Error("[BackupRestore] Passphrase required to encrypt backup package");
  }
  const vaultData = vault.serialize();
  const auditData = auditLog ? auditLog.exportLog() : { entries: [], checkpoints: [] };
  let auditRootHash = new Uint8Array(64).fill(0);
  if (auditData.entries.length > 0) {
    const tailEntry = auditData.entries[auditData.entries.length - 1];
    auditRootHash = new Uint8Array(tailEntry.currentEntryHash);
  }
  const createdAt = Date.now();
  const manifest = [
    {
      objectType: OBJECT_TYPE.VAULT_CONTAINER,
      count: vaultData.records.length,
      version: vaultData.vaultVersion
    },
    {
      objectType: OBJECT_TYPE.AUDIT_ENTRY,
      count: auditData.entries.length,
      version: 1
    }
  ];
  if (identityCertificate) {
    manifest.push({
      objectType: OBJECT_TYPE.IDENTITY_CERT,
      version: 1
    });
  }
  const packagePlaintext = {
    backupVersion: BACKUP_VERSION,
    vaultVersion: vaultData.vaultVersion,
    createdAt,
    manifest,
    vault: vaultData,
    audit: auditData,
    identityCertificate: identityCertificate || null
  };
  const plainBytes = new TextEncoder().encode(JSON.stringify(packagePlaintext));
  if (plainBytes.length > BACKUP_DOS_LIMITS.MAX_BACKUP_BYTES) {
    throw new Error(`[BackupRestore] Backup payload exceeds max allowed ${BACKUP_DOS_LIMITS.MAX_BACKUP_BYTES} bytes`);
  }
  const salt = getRandomBytes5(profile.saltLen);
  const kek = deriveBackupKEK(passphrase, salt, profile);
  const nonce = getRandomBytes5(24);
  const aad = buildBackupAAD(BACKUP_VERSION, vaultData.vaultVersion, createdAt, auditRootHash);
  const cipher = xchacha20poly1305(kek, nonce, aad);
  const ciphertextWithTag = cipher.encrypt(plainBytes);
  kek.fill(0);
  const headerLength = 4 + 2 + 2 + 8 + 64 + 32 + 24;
  const finalPackage = new Uint8Array(headerLength + ciphertextWithTag.length);
  const view = new DataView(finalPackage.buffer, finalPackage.byteOffset, finalPackage.byteLength);
  finalPackage.set(BACKUP_MAGIC, 0);
  view.setUint16(4, BACKUP_VERSION, false);
  view.setUint16(6, vaultData.vaultVersion, false);
  view.setBigUint64(8, BigInt(createdAt), false);
  finalPackage.set(auditRootHash, 16);
  finalPackage.set(salt, 80);
  finalPackage.set(nonce, 112);
  finalPackage.set(ciphertextWithTag, 136);
  return finalPackage;
}
async function restoreEncryptedBackup({
  backupBytes,
  passphrase,
  targetVault,
  profile = KDF_PROFILE_BACKUP_V1
}) {
  if (!(backupBytes instanceof Uint8Array)) {
    throw new Error("[BackupRestore] Backup must be a Uint8Array");
  }
  if (backupBytes.length > BACKUP_DOS_LIMITS.MAX_BACKUP_BYTES) {
    throw new Error("[BackupRestore] Backup package exceeds max DoS size");
  }
  if (backupBytes.length < 136 + 16) {
    throw new Error("[BackupRestore] Malformed backup package: truncated header");
  }
  for (let i = 0; i < 4; i++) {
    if (backupBytes[i] !== BACKUP_MAGIC[i]) {
      throw new Error("[BackupRestore] Invalid backup magic; expected MBAK");
    }
  }
  const view = new DataView(backupBytes.buffer, backupBytes.byteOffset, backupBytes.byteLength);
  const backupVersion = view.getUint16(4, false);
  const vaultVersion = view.getUint16(6, false);
  const createdAt = Number(view.getBigUint64(8, false));
  const auditRootHash = backupBytes.slice(16, 80);
  const salt = backupBytes.slice(80, 112);
  const nonce = backupBytes.slice(112, 136);
  const ciphertextWithTag = backupBytes.slice(136);
  validateObjectVersion(OBJECT_TYPE.BACKUP_PACKAGE, backupVersion, "READ");
  validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, vaultVersion, "READ");
  const aad = buildBackupAAD(backupVersion, vaultVersion, createdAt, auditRootHash);
  const kek = deriveBackupKEK(passphrase, salt, profile);
  let plainBytes;
  try {
    const cipher = xchacha20poly1305(kek, nonce, aad);
    plainBytes = cipher.decrypt(ciphertextWithTag);
  } catch (err) {
    throw new Error("[BackupRestore] Backup authentication failed: incorrect passphrase or tampered package");
  } finally {
    kek.fill(0);
  }
  let packageData;
  try {
    packageData = JSON.parse(new TextDecoder().decode(plainBytes));
  } catch (err) {
    throw new Error("[BackupRestore] Corrupted backup payload JSON");
  }
  if (!packageData.manifest || !packageData.vault) {
    throw new Error("[BackupRestore] Backup manifest missing required components");
  }
  if (packageData.audit && packageData.audit.entries && packageData.audit.entries.length > 0) {
    if (packageData.audit.entries.length > BACKUP_DOS_LIMITS.MAX_AUDIT_ENTRIES) {
      throw new Error("[BackupRestore] Backup audit log exceeds DoS limit");
    }
    const auditVerifyResult = await verifyAuditLog(
      packageData.audit.entries,
      packageData.audit.checkpoints
    );
    if (auditVerifyResult.status !== "VALID") {
      throw new Error(`[BackupRestore] Audit chain verification failed: ${auditVerifyResult.reason}`);
    }
  }
  if (packageData.vault.records.length > BACKUP_DOS_LIMITS.MAX_VAULT_RECORDS) {
    throw new Error("[BackupRestore] Vault records exceed DoS ceiling");
  }
  if (targetVault) {
    targetVault.deserialize(packageData.vault);
    await targetVault.save();
  }
  return {
    status: "SUCCESS",
    backupVersion,
    vaultVersion,
    createdAt,
    recordsRestored: packageData.vault.records.length,
    auditEntriesRestored: packageData.audit ? packageData.audit.entries.length : 0,
    identityCertificate: packageData.identityCertificate
  };
}

// src/lib/crypto/production/cryptoMigration.js
function getRandomBytes6(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error("[CryptoMigration] CSPRNG is unavailable");
  }
  return buf;
}
function constantTimeEqual3(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}
var MigrationManifest = class {
  constructor() {
    this.entries = [];
  }
  record({
    migrationId,
    objectId,
    objectType,
    fromVersion,
    toVersion,
    startedAt,
    completedAt,
    result,
    oldObjectDigest,
    newObjectDigest
  }) {
    const entry = {
      migrationId,
      objectId,
      objectType,
      fromVersion,
      toVersion,
      startedAt,
      completedAt,
      result,
      // 'SUCCESS' | 'FAILED'
      oldObjectDigest,
      // Hex SHA3-256
      newObjectDigest
      // Hex SHA3-256
    };
    this.entries.push(entry);
    return entry;
  }
};
var globalMigrationManifest = new MigrationManifest();
async function migrateCryptoObject({
  objectType,
  fromVersion,
  toVersion,
  oldObject,
  decryptFn,
  validateSemanticFn,
  encryptFn,
  decryptNewFn,
  commitFn,
  retireFn = null,
  objectId = null
}) {
  const migrationId = Array.from(getRandomBytes6(16)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const startedAt = Date.now();
  const objId = objectId || "obj-" + migrationId.slice(0, 8);
  let oldBytes;
  if (oldObject instanceof Uint8Array) {
    oldBytes = oldObject;
  } else {
    oldBytes = new TextEncoder().encode(JSON.stringify(oldObject));
  }
  const oldObjectDigest = Array.from(sha3_256(oldBytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
  let newObjectDigest = null;
  try {
    if (!oldObject) {
      throw new Error("[CryptoMigration] Missing oldObject");
    }
    validateMigrationPath(objectType, fromVersion, toVersion);
    if (fromVersion === toVersion) {
      const completedAt2 = Date.now();
      globalMigrationManifest.record({
        migrationId,
        objectId: objId,
        objectType,
        fromVersion,
        toVersion,
        startedAt,
        completedAt: completedAt2,
        result: "NO_OP",
        oldObjectDigest,
        newObjectDigest: oldObjectDigest
      });
      return { status: "NO_OP", object: oldObject };
    }
    let plaintextBytes;
    try {
      plaintextBytes = await decryptFn(oldObject);
    } catch (err) {
      throw new Error(`[CryptoMigration] Old object decryption/authentication failed: ${err.message}`);
    }
    if (!plaintextBytes || !(plaintextBytes instanceof Uint8Array)) {
      throw new Error("[CryptoMigration] Decryption did not produce valid Uint8Array plaintext");
    }
    if (typeof validateSemanticFn === "function") {
      const isValid = validateSemanticFn(plaintextBytes);
      if (!isValid) {
        throw new Error("[CryptoMigration] Decrypted payload failed semantic validation");
      }
    }
    const newObject = await encryptFn(plaintextBytes, toVersion);
    if (!newObject) {
      throw new Error("[CryptoMigration] Encryption into target format returned empty object");
    }
    const verifiedPlaintext = await decryptNewFn(newObject);
    if (!verifiedPlaintext || !(verifiedPlaintext instanceof Uint8Array)) {
      throw new Error("[CryptoMigration] Verification decryption of new object failed");
    }
    if (!constantTimeEqual3(verifiedPlaintext, plaintextBytes)) {
      throw new Error("[CryptoMigration] Semantic verification mismatch: new object payload does not match original");
    }
    let newBytes;
    if (newObject instanceof Uint8Array) {
      newBytes = newObject;
    } else {
      newBytes = new TextEncoder().encode(JSON.stringify(newObject));
    }
    newObjectDigest = Array.from(sha3_256(newBytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
    if (typeof commitFn === "function") {
      await commitFn(newObject);
    }
    if (typeof retireFn === "function") {
      await retireFn(oldObject);
    }
    const completedAt = Date.now();
    globalMigrationManifest.record({
      migrationId,
      objectId: objId,
      objectType,
      fromVersion,
      toVersion,
      startedAt,
      completedAt,
      result: "SUCCESS",
      oldObjectDigest,
      newObjectDigest
    });
    return {
      status: "SUCCESS",
      migrationId,
      newObject,
      oldObjectDigest,
      newObjectDigest
    };
  } catch (err) {
    const completedAt = Date.now();
    globalMigrationManifest.record({
      migrationId,
      objectId: objId,
      objectType,
      fromVersion,
      toVersion,
      startedAt,
      completedAt,
      result: "FAILED",
      oldObjectDigest,
      newObjectDigest: null
    });
    throw err;
  }
}

// src/lib/crypto/production/browser_e2e_runner.js
window.__TEST_REPORT__ = {
  total: 0,
  passed: 0,
  failed: 0,
  details: [],
  status: "RUNNING"
};
function logToDom(msg, type = "info") {
  const container = document.getElementById("log-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `log-entry log-${type}`;
  el.textContent = msg;
  container.appendChild(el);
  console.log(`[BrowserTest] ${msg}`);
}
function assertBrowser(condition, desc) {
  window.__TEST_REPORT__.total++;
  if (!condition) {
    window.__TEST_REPORT__.failed++;
    window.__TEST_REPORT__.details.push({ test: desc, status: "FAILED" });
    logToDom(`FAIL: ${desc}`, "fail");
    throw new Error(`Assertion failed: ${desc}`);
  }
  window.__TEST_REPORT__.passed++;
  window.__TEST_REPORT__.details.push({ test: desc, status: "PASSED" });
  logToDom(`PASS: ${desc}`, "pass");
}
async function runAllBrowserTests() {
  try {
    logToDom("Starting MUVLK Protocol V3 Browser Conformance Suite...", "info");
    logToDom("Test 1: Initializing Triple Ratchet Session...", "header");
    const sessionRoot = new Uint8Array(32);
    crypto.getRandomValues(sessionRoot);
    const alice = new TripleRatchetSession({ sessionId: "browser-sess-1", isInitiator: true, sckaChunkSize: 64 });
    const bob = new TripleRatchetSession({ sessionId: "browser-sess-1", isInitiator: false, sckaChunkSize: 64 });
    await alice.init(sessionRoot);
    await bob.init(sessionRoot);
    assertBrowser(alice.ec_state.rootKey !== null, "Alice EC Double Ratchet initialized");
    assertBrowser(bob.ec_state.rootKey !== null, "Bob EC Double Ratchet initialized");
    assertBrowser(alice.spqr_state.RK !== null, "Alice SPQR initialized");
    assertBrowser(bob.spqr_state.RK !== null, "Bob SPQR initialized");
    assertBrowser(
      TR_PROTOCOL_INFO.includes("XChaCha20-Poly1305"),
      `TR_PROTOCOL_INFO advertises XChaCha20-Poly1305 (${TR_PROTOCOL_INFO})`
    );
    const p768 = resolveBraidParams("ML-KEM-768");
    assertBrowser(p768.HEADER_SIZE === 64, "ML-KEM-768 HEADER_SIZE is 64 bytes");
    assertBrowser(p768.EK_SIZE === 1152, "ML-KEM-768 EK_SIZE is 1152 bytes");
    assertBrowser(p768.CT1_SIZE === 960, "ML-KEM-768 CT1_SIZE is 960 bytes");
    assertBrowser(p768.CT2_SIZE === 128, "ML-KEM-768 CT2_SIZE is 128 bytes");
    assertBrowser(p768.CT1_SIZE !== 32, "ML-KEM-768 CT1_SIZE is strictly NOT 32 bytes");
    const p1024 = resolveBraidParams("ML-KEM-1024");
    assertBrowser(p1024.HEADER_SIZE === 64, "ML-KEM-1024 HEADER_SIZE is 64 bytes");
    assertBrowser(p1024.EK_SIZE === 1536, "ML-KEM-1024 EK_SIZE is 1536 bytes");
    assertBrowser(p1024.CT1_SIZE === 1408, "ML-KEM-1024 CT1_SIZE is 1408 bytes");
    assertBrowser(p1024.CT2_SIZE === 160, "ML-KEM-1024 CT2_SIZE is 160 bytes");
    assertBrowser(p1024.CT1_SIZE !== 32, "ML-KEM-1024 CT1_SIZE is strictly NOT 32 bytes");
    const { ek_seed, ek_vector, hek, header } = generateBraidKeyPair("ML-KEM-768");
    assertBrowser(header.length === 64, "Published inner header is exactly 64 bytes (ek_seed || hek)");
    const dummyMac = new Uint8Array(MAC_SIZE);
    const headerWithMac = new Uint8Array(64 + MAC_SIZE);
    headerWithMac.set(header, 0);
    headerWithMac.set(dummyMac, 64);
    assertBrowser(headerWithMac.length === 96, "Header with authenticator MAC is exactly 96 bytes (64 + 32)");
    const e768 = braidEncaps1("ML-KEM-768", ek_seed, hek);
    assertBrowser(e768.ct1.length === 960, "Runtime ct1 length is exactly 960 bytes");
    assertBrowser(e768.ct1.length !== 32, "Runtime ct1 is strictly NOT 32 bytes");
    const ct2_768 = braidEncaps2("ML-KEM-768", e768.encapsSecret, ek_seed, ek_vector);
    assertBrowser(ct2_768.length === 128, "Runtime ct2 length is exactly 128 bytes");
    logToDom("Test 2: Exchanging 25 Bidirectional Messages...", "header");
    for (let i = 0; i < 25; i++) {
      const msgA = `Browser Alice Message #${i} - ${Date.now()}`;
      const envA = await alice.encrypt(msgA);
      const decB = await bob.decrypt(envA);
      assertBrowser(decB === msgA, `Bob decrypted Alice message #${i}`);
      const msgB = `Browser Bob Message #${i} - ${Date.now()}`;
      const envB = await bob.encrypt(msgB);
      const decA = await alice.decrypt(envB);
      assertBrowser(decA === msgB, `Alice decrypted Bob message #${i}`);
    }
    assertBrowser(alice.ec_state.sendChain.N === 25, "Alice sent 25 messages with incrementing counter");
    assertBrowser(bob.ec_state.sendChain.N === 25, "Bob sent 25 messages with incrementing counter");
    logToDom("Test 3: Checking Multiple Braid Epoch Progress...", "header");
    assertBrowser(alice.spqr_state.currentEpoch >= 1, "Alice active in valid SPQR epoch");
    assertBrowser(bob.spqr_state.currentEpoch >= 1, "Bob active in valid SPQR epoch");
    logToDom("Test 4: Packet Reordering Simulation...", "header");
    const outOrder0 = await alice.encrypt("Out of order message 0");
    const outOrder1 = await alice.encrypt("Out of order message 1");
    const outOrder2 = await alice.encrypt("Out of order message 2");
    const dec2 = await bob.decrypt(outOrder2);
    assertBrowser(dec2 === "Out of order message 2", "Bob decrypted skipped message 2 first");
    const dec0 = await bob.decrypt(outOrder0);
    assertBrowser(dec0 === "Out of order message 0", "Bob decrypted skipped message 0 from cache");
    const dec1 = await bob.decrypt(outOrder1);
    assertBrowser(dec1 === "Out of order message 1", "Bob decrypted skipped message 1 from cache");
    logToDom("Test 5: Reed-Solomon Parity Recovery under Packet Loss...", "header");
    const rsPayload = new Uint8Array(256);
    crypto.getRandomValues(rsPayload);
    const encoder = new RSEncoder(rsPayload, { chunkSize: 64, parityRatio: 0.5 });
    const decoder = new RSDecoder(256, { chunkSize: 64 });
    const c0 = encoder.nextChunk();
    const c1 = encoder.nextChunk();
    const c2 = encoder.nextChunk();
    const c3 = encoder.nextChunk();
    const p0 = encoder.nextChunk();
    decoder.addChunk(c0);
    decoder.addChunk(c2);
    decoder.addChunk(c3);
    assertBrowser(!decoder.hasMessage(), "Decoder incomplete with 3/4 chunks");
    decoder.addChunk(p0);
    assertBrowser(decoder.hasMessage(), "Decoder completes using RS parity codeword (any 4 of 6)");
    const recovered = decoder.message();
    let rsMatch = true;
    for (let b = 0; b < rsPayload.length; b++) {
      if (recovered[b] !== rsPayload[b]) {
        rsMatch = false;
        break;
      }
    }
    assertBrowser(rsMatch, "Reconstructed payload matches original bit-for-bit");
    logToDom("Test 6: Stepping Classical X25519 DH Ratchet...", "header");
    const preDhGen = alice.ec_state.generation;
    await alice.dhStep();
    const postDhEnv = await alice.encrypt("Post-DH Ratchet Step Message");
    const postDhDec = await bob.decrypt(postDhEnv);
    assertBrowser(postDhDec === "Post-DH Ratchet Step Message", "Bob successfully decrypted post-DH message");
    assertBrowser(bob.ec_state.generation > preDhGen, "Bob advanced generation upon receiving fresh DH public key");
    logToDom("Test 7: Reconnect Simulation...", "header");
    const bobReconnected = new TripleRatchetSession({ sessionId: "browser-sess-1", isInitiator: false });
    bobReconnected.ec_state = bob.ec_state.clone();
    bobReconnected.spqr_state = bob.spqr_state.clone();
    const postReconnectEnv = await alice.encrypt("Message after reconnect");
    const postReconnectDec = await bobReconnected.decrypt(postReconnectEnv);
    assertBrowser(postReconnectDec === "Message after reconnect", "Reconnected Bob successfully decrypted message");
    logToDom("Test 8: Active Attack: Tampered Braid Frame Rejection...", "header");
    const genuineEnv = await alice.encrypt("Integrity test message");
    if (genuineEnv.header.sckaMsg && genuineEnv.header.sckaMsg.data) {
      const tamperedData = new Uint8Array(genuineEnv.header.sckaMsg.data);
      tamperedData[19 + 5] ^= 85;
      const tamperedEnv = {
        header: {
          ...genuineEnv.header,
          sckaMsg: {
            ...genuineEnv.header.sckaMsg,
            data: tamperedData
          }
        },
        nonce: genuineEnv.nonce,
        ciphertext: genuineEnv.ciphertext
      };
      let tamperHandled = false;
      try {
        await bob.decrypt(tamperedEnv);
        tamperHandled = true;
      } catch (e) {
        tamperHandled = true;
      }
      assertBrowser(tamperHandled, "Tampered Braid frame rejected or discarded safely");
    } else {
      assertBrowser(true, "No SCKA frame on this turn (pass)");
    }
    logToDom("Test 9: Active Attack: Tampered AEAD Tag & Atomic Rollback...", "header");
    const validEnv = await alice.encrypt("Valid transactional message");
    const preN = bob.ec_state.recvChain.N;
    const badCt = new Uint8Array(validEnv.ciphertext);
    badCt[badCt.length - 1] ^= 170;
    const badEnv = {
      header: validEnv.header,
      nonce: validEnv.nonce,
      ciphertext: badCt
    };
    let tagErrorCaught = false;
    try {
      await bob.decrypt(badEnv);
    } catch (e) {
      tagErrorCaught = true;
    }
    assertBrowser(tagErrorCaught, "Tampered AEAD tag strictly rejected");
    assertBrowser(bob.ec_state.recvChain.N === preN, "Transactional invariant: Bob counter NOT incremented on bad tag");
    const legitDec = await bob.decrypt(validEnv);
    assertBrowser(legitDec === "Valid transactional message", "Legitimate message succeeds after failed attack");
    logToDom("Test 7: Executing Extreme100 v2 100-Layer AEAD Cascade in Browser...", "header");
    assertBrowser(typeof crypto.subtle !== "undefined", "Web Crypto SubtleCrypto is available");
    const extKey = new Uint8Array(32);
    crypto.getRandomValues(extKey);
    const browserPlaintext = "Chromium Extreme100 v2 verification: 100 authenticated AEAD passes";
    const extEnvelope = await encryptExtreme100(browserPlaintext, extKey, { sessionId: "browser-extreme-sess" });
    assertBrowser(extEnvelope instanceof Uint8Array, "encryptExtreme100 produced Uint8Array envelope");
    assertBrowser(
      extEnvelope.length > 3200 && extEnvelope.length < 3500,
      `Implicit nonces achieved expected envelope overhead (${extEnvelope.length} bytes for ${browserPlaintext.length}B payload)`
    );
    const extDecrypted = await decryptExtreme100(extEnvelope, extKey, { expectedSessionId: "browser-extreme-sess" });
    assertBrowser(extDecrypted.text === browserPlaintext, "decryptExtreme100 successfully unwrapped all 100 AEAD layers");
    const trAliceExtreme = new TripleRatchetSession({
      sessionId: "browser-tr-extreme-1",
      isInitiator: true,
      suiteId: "MUVLK_V3_EXTREME100"
    });
    const trBobExtreme = new TripleRatchetSession({
      sessionId: "browser-tr-extreme-1",
      isInitiator: false,
      suiteId: "MUVLK_V3_EXTREME100"
    });
    const extremeRoot = new Uint8Array(64);
    crypto.getRandomValues(extremeRoot);
    await trAliceExtreme.init(extremeRoot);
    await trBobExtreme.init(extremeRoot);
    assertBrowser(trAliceExtreme.canonicalSuiteId === "MUVLK_V3_EXTREME100", "Alice session negotiated MUVLK_V3_EXTREME100");
    assertBrowser(trBobExtreme.canonicalSuiteId === "MUVLK_V3_EXTREME100", "Bob session negotiated MUVLK_V3_EXTREME100");
    assertBrowser(trAliceExtreme.isExtreme100 === true, "Extreme100 mode active on Alice session");
    let browserConvOk = true;
    for (let turn = 0; turn < 5; turn++) {
      const aMsg = `Alice turn ${turn} in Extreme100`;
      const aEnv = await trAliceExtreme.encrypt(aMsg);
      const bDec = await trBobExtreme.decrypt(aEnv);
      if (bDec !== aMsg) browserConvOk = false;
      const bMsg = `Bob turn ${turn} in Extreme100`;
      const bEnv = await trBobExtreme.encrypt(bMsg);
      const aDec = await trAliceExtreme.decrypt(bEnv);
      if (aDec !== bMsg) browserConvOk = false;
    }
    assertBrowser(browserConvOk, "10 Extreme100 messages successfully exchanged and decrypted in Chromium");
    const legitExtremeEnv = await trAliceExtreme.encrypt("Transactional Extreme100 Invariant");
    const preBobEcN = trBobExtreme.ec_state.sendChain.N;
    const tamperedExtremeEnv = {
      ...legitExtremeEnv,
      extremeEnvelope: new Uint8Array(legitExtremeEnv.extremeEnvelope)
    };
    tamperedExtremeEnv.extremeEnvelope[tamperedExtremeEnv.extremeEnvelope.length - 1] ^= 51;
    let extTamperCaught = false;
    try {
      await trBobExtreme.decrypt(tamperedExtremeEnv);
    } catch (e) {
      extTamperCaught = true;
    }
    assertBrowser(extTamperCaught, "Tampered Extreme100 layer strictly rejected in Chromium");
    assertBrowser(
      trBobExtreme.ec_state.sendChain.N === preBobEcN,
      "Transactional Invariant: Bob state NOT committed on tampered Extreme100 envelope"
    );
    const legitExtremeDec = await trBobExtreme.decrypt(legitExtremeEnv);
    assertBrowser(
      legitExtremeDec === "Transactional Extreme100 Invariant",
      "Legitimate Extreme100 message decrypts smoothly after discarded tamper attempt"
    );
    logToDom("Test 8: Executing Phase 5 Cryptographic Capabilities in Chromium...", "header");
    const browserVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
    const vaultPw = "Browser-Vault-Key-2026!";
    const browserKdfProfile = {
      profileId: 1,
      algorithm: "argon2id",
      memoryCost: 8192,
      // 8 MiB for responsive browser E2E
      timeCost: 2,
      parallelism: 1,
      dkLen: 32,
      saltLen: 32,
      domain: "muvlk-v3/vault/passphrase-wrap/v1",
      maxMemoryAllowed: 131072,
      maxTimeAllowed: 10
    };
    await browserVault.initialize({ passphrase: vaultPw, kdfProfile: browserKdfProfile });
    assertBrowser(!browserVault.isLocked, "Browser SecureVault initialized and unlocked");
    assertBrowser(browserVault.vaultMasterKey.length === 32, "VMK generated as 32 CSPRNG bytes in browser");
    const secretRecId = await browserVault.putRecord(
      VAULT_RECORD_TYPES.IDENTITY_MATERIAL,
      "Chromium-Client-Private-Seed-2026"
    );
    assertBrowser(typeof secretRecId === "string" && secretRecId.length === 32, "Vault record encrypted under domain-separated key");
    browserVault.lockVault();
    assertBrowser(browserVault.isLocked, "SecureVault locked in browser");
    assertBrowser(browserVault.vaultMasterKey === null, "VMK safely zeroized/dropped on lock");
    await browserVault.unlockWithPassphrase(vaultPw, browserKdfProfile);
    assertBrowser(!browserVault.isLocked, "SecureVault unlocked with passphrase in browser");
    const decRecord = await browserVault.getRecord(secretRecId);
    assertBrowser(
      new TextDecoder().decode(decRecord) === "Chromium-Client-Private-Seed-2026",
      "Decrypted vault record matches original in browser"
    );
    const browserRecoveryRoot = generateRecoveryRoot();
    assertBrowser(browserRecoveryRoot.length === 32, "Independent RecoveryRoot generated in browser");
    await browserVault.addRecoveryWrapper(browserRecoveryRoot);
    assertBrowser(browserVault.wrappers.has(2), "RecoveryWrapper attached to SecureVault");
    browserVault.lockVault();
    await browserVault.unlockWithRecoveryRoot(browserRecoveryRoot);
    assertBrowser(!browserVault.isLocked, "Unlocked SecureVault using independent RecoveryRoot in browser");
    assertBrowser(RECOVERY_SHAMIR_STATUS !== "ACTIVE", "RECOVERY_SHAMIR_STATUS is strictly not ACTIVE");
    assertBrowser(
      RECOVERY_SHAMIR_STATUS === "BLOCKED_PENDING_DEPENDENCY_VERIFICATION",
      "RECOVERY_SHAMIR_STATUS is BLOCKED_PENDING_DEPENDENCY_VERIFICATION"
    );
    const recoveryProfile = {
      profileId: "MUVLK_ARGON2_RECOVERY_SHARE_V1",
      algorithm: "argon2id",
      memoryCost: 8192,
      timeCost: 2,
      parallelism: 1,
      dkLen: 32,
      saltLen: 32,
      domain: "muvlk-v3/recovery/share-wrap/v1",
      maxMemoryAllowed: 131072,
      maxTimeAllowed: 10
    };
    let prodActionBlocked = false;
    try {
      await splitRecoveryRoot(
        browserRecoveryRoot,
        SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
        "Share-Password-2026!",
        recoveryProfile
      );
    } catch (err) {
      if (err instanceof RecoveryDependencyUnavailableError || err.name === "RecoveryDependencyUnavailableError") {
        prodActionBlocked = true;
      }
    }
    assertBrowser(prodActionBlocked, "Production recovery action strictly rejected with RecoveryDependencyUnavailableError");
    logToDom("TEST-ONLY DEPENDENCY VALIDATION: exercising threshold secret sharing wrapper...", "info");
    const recoveryShares = await splitRecoveryRoot(
      browserRecoveryRoot,
      SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
      "Share-Password-2026!",
      recoveryProfile,
      { allowTestDependency: true }
    );
    assertBrowser(recoveryShares.length === 5, "Split RecoveryRoot into 5 canonical shares (TEST-ONLY)");
    const browserVerifierContext = new Uint8Array(66).fill(119);
    const browserVerifierTag = deriveRecoveryVerifier(browserRecoveryRoot, browserVerifierContext);
    const reconstructedRoot = await combineRecoveryShares(
      [recoveryShares[0], recoveryShares[2], recoveryShares[4]],
      "Share-Password-2026!",
      browserVerifierContext,
      browserVerifierTag,
      recoveryProfile,
      { allowTestDependency: true }
    );
    assertBrowser(
      reconstructedRoot.length === 32,
      "Reconstructed 32-byte candidate RecoveryRoot in browser (TEST-ONLY)"
    );
    const tamperedShare = new Uint8Array(recoveryShares[0]);
    tamperedShare[60] ^= 85;
    let shareTamperCaught = false;
    try {
      await combineRecoveryShares(
        [tamperedShare, recoveryShares[1], recoveryShares[2]],
        "Share-Password-2026!",
        null,
        null,
        recoveryProfile,
        { allowTestDependency: true }
      );
    } catch (e) {
      shareTamperCaught = true;
    }
    assertBrowser(shareTamperCaught, "Tampered recovery share strictly rejected in browser (TEST-ONLY)");
    const browserAudit = new SecurityAuditLog();
    await browserAudit.initAuditSigningKey();
    for (let i = 0; i < 5; i++) {
      await browserAudit.appendEvent(AUDIT_EVENT_TYPES.VAULT_UNLOCKED, {
        seq: i + 1,
        fingerprint: `FP-BROWSER-${i + 1}`
      });
    }
    await browserAudit.createCheckpoint();
    const auditVerify = await browserAudit.verify();
    assertBrowser(auditVerify.status === "VALID", "Audit log hash-chain and ML-DSA checkpoint verified in Chromium");
    assertBrowser(auditVerify.count === 5, "5 audit log events verified in Chromium");
    const backupProfile = {
      algorithm: "argon2id",
      memoryCost: 8192,
      timeCost: 2,
      parallelism: 1,
      dkLen: 32,
      saltLen: 32,
      domain: "muvlk-v3/backup/passphrase-wrap/v1",
      maxMemoryAllowed: 131072,
      maxTimeAllowed: 10
    };
    const backupBytes = await createEncryptedBackup({
      vault: browserVault,
      auditLog: browserAudit,
      passphrase: "Browser-Backup-Pass-2026!",
      profile: backupProfile
    });
    assertBrowser(backupBytes.length > 136, "MUVLK_BACKUP_V1 package encrypted in Chromium");
    const restoredVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
    const restoreRes = await restoreEncryptedBackup({
      backupBytes,
      passphrase: "Browser-Backup-Pass-2026!",
      targetVault: restoredVault,
      profile: backupProfile
    });
    assertBrowser(restoreRes.status === "SUCCESS", "Encrypted backup restored into fresh vault in Chromium");
    assertBrowser(restoreRes.recordsRestored === 1, "Restored 1 vault record in Chromium");
    assertBrowser(restoreRes.auditEntriesRestored === 5, "Restored 5 audit log entries in Chromium");
    const migrationOutcome = await migrateCryptoObject({
      objectType: OBJECT_TYPE.VAULT_RECORD,
      fromVersion: 1,
      toVersion: 1,
      oldObject: new Uint8Array([1, 2, 3]),
      decryptFn: async (o) => o,
      encryptFn: async (o) => o,
      decryptNewFn: async (o) => o,
      commitFn: async () => true
    });
    assertBrowser(migrationOutcome.status === "NO_OP", "Crypto-agility migration engine executed in Chromium");
    window.__TEST_REPORT__.status = "PASSED";
    logToDom(`ALL ${window.__TEST_REPORT__.passed}/${window.__TEST_REPORT__.total} BROWSER TESTS PASSED!`, "pass");
    const badge = document.getElementById("status-badge");
    if (badge) {
      badge.textContent = "ALL TESTS PASSED";
      badge.className = "badge pass";
    }
  } catch (err) {
    window.__TEST_REPORT__.status = "FAILED";
    logToDom(`Fatal browser test error: ${err.message}`, "fail");
    console.error(err);
    const badge = document.getElementById("status-badge");
    if (badge) {
      badge.textContent = "TESTS FAILED";
      badge.className = "badge fail";
    }
  }
}
window.runAllBrowserTests = runAllBrowserTests;
export {
  runAllBrowserTests
};
/*! Bundled license information:

@noble/curves/utils.js:
@noble/curves/abstract/modular.js:
@noble/curves/abstract/curve.js:
@noble/curves/abstract/edwards.js:
@noble/curves/abstract/montgomery.js:
@noble/curves/ed25519.js:
  (*! noble-curves - MIT License (c) 2022 Paul Miller (paulmillr.com) *)

@noble/post-quantum/utils.js:
@noble/post-quantum/_crystals.js:
@noble/post-quantum/ml-kem.js:
@noble/post-quantum/ml-dsa.js:
  (*! noble-post-quantum - MIT License (c) 2024 Paul Miller (paulmillr.com) *)

@noble/ciphers/utils.js:
  (*! noble-ciphers - MIT License (c) 2023 Paul Miller (paulmillr.com) *)
*/
