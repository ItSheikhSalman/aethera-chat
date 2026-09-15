// ==============================================================================
// MUVLK PROTOCOL V3: SYSTEMATIC CAUCHY REED-SOLOMON ERASURE CODING OVER GF(2^16)
// Supporting ML-KEM Braid Sparse Continuous Key Agreement (SCKA) Chunking
//
// Implements:
//  - Finite field GF(2^16) arithmetic using primitive polynomial 0x1100B
//  - Strictly disjoint X and Y sets for non-singular Cauchy matrix construction
//  - Systematic (K + M, K) Maximum Distance Separable (MDS) encoding
//  - Exact reconstruction from ANY K received source or parity chunks
//  - Stateful Encode / Decode API adhering to published Braid specification
//  - Bounded memory footprint, strict epoch/object type validation
// ==============================================================================

const PRIMITIVE_POLY = 0x1100B; // x^16 + x^12 + x^3 + x + 1
const GF_SIZE = 65536;
const GF_ORDER = 65535;

// Precomputed logarithm and exponential lookup tables for GF(2^16)
const expTable = new Uint16Array(GF_SIZE * 2);
const logTable = new Uint16Array(GF_SIZE);

let _tablesInitialized = false;

export function initGF16Tables() {
  if (_tablesInitialized) return;
  let val = 1;
  for (let i = 0; i < GF_ORDER; i++) {
    expTable[i] = val;
    expTable[i + GF_ORDER] = val;
    logTable[val] = i;
    val <<= 1;
    if (val & 0x10000) val ^= PRIMITIVE_POLY;
  }
  _tablesInitialized = true;
}

// Auto-initialize tables on module import
initGF16Tables();

export function gf16Mul(a, b) {
  if (a === 0 || b === 0) return 0;
  return expTable[logTable[a] + logTable[b]];
}

export function gf16Div(a, b) {
  if (b === 0) throw new Error('[ErasureCoding] Division by zero in GF(2^16)');
  if (a === 0) return 0;
  return expTable[logTable[a] - logTable[b] + GF_ORDER];
}

export function gf16Inv(a) {
  if (a === 0) throw new Error('[ErasureCoding] Multiplicative inversion of zero in GF(2^16)');
  return expTable[GF_ORDER - logTable[a]];
}

/**
 * Validate that the GF(2^16) lookup tables cycle through all 65,535 non-zero elements
 * and satisfy all field axioms (multiplicative inverse, identity, commutativity).
 */
export function verifyGF16FieldAxioms() {
  initGF16Tables();
  if (logTable[1] !== 0) return false;
  if (expTable[0] !== 1) return false;

  const seen = new Uint8Array(GF_SIZE);
  for (let i = 0; i < GF_ORDER; i++) {
    const e = expTable[i];
    if (e === 0 || seen[e]) return false;
    seen[e] = 1;
  }

  // Spot-check algebraic identities
  const testVals = [1, 2, 7, 255, 1024, 32767, 54321, 65534];
  for (const x of testVals) {
    if (gf16Mul(x, gf16Inv(x)) !== 1) return false;
    if (gf16Mul(x, 1) !== x) return false;
    if (gf16Mul(x, 0) !== 0) return false;
  }
  return true;
}

/**
 * Construct systematic Cauchy generator matrix of dimension (K + M) x K over GF(2^16).
 * Top K rows: Identity matrix I_K (systematic source chunks).
 * Bottom M rows: Cauchy matrix C_M,K where C[m, j] = 1 / (x_m ^ y_j).
 *
 * DISJOINT ELEMENT SETS:
 *  x_m = m               (0 <= m < 32768, bit 15 = 0)
 *  y_j = 0x8000 ^ j      (0 <= j < 32768, bit 15 = 1)
 * Since bit 15 always differs, (x_m ^ y_j) >= 0x8000 > 0 for ALL (m, j).
 * The denominator can NEVER be zero, guaranteeing all Cauchy elements are well-defined.
 */
export function buildCauchyGeneratorMatrix(K, M) {
  if (K <= 0 || K > 32768) throw new Error(`[ErasureCoding] Invalid source chunk count K=${K}`);
  if (M <= 0 || M > 32768) throw new Error(`[ErasureCoding] Invalid parity chunk count M=${M}`);

  const totalRows = K + M;
  const matrix = new Array(totalRows);

  // Top K rows: Identity
  for (let i = 0; i < K; i++) {
    const row = new Uint16Array(K);
    row[i] = 1;
    matrix[i] = row;
  }

  // Bottom M rows: Cauchy
  for (let m = 0; m < M; m++) {
    const xm = m;
    const row = new Uint16Array(K);
    for (let j = 0; j < K; j++) {
      const yj = 0x8000 ^ j;
      const denom = xm ^ yj;
      row[j] = gf16Inv(denom);
    }
    matrix[K + m] = row;
  }

  return matrix;
}

/**
 * Invert a K x K submatrix in GF(2^16) using Gauss-Jordan elimination.
 * Throws if the submatrix is singular.
 */
export function invertMatrixGF16(mat, K) {
  const A = mat.map(row => new Uint16Array(row));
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
      throw new Error('[ErasureCoding] Singular matrix encountered in erasure decoding');
    }

    if (pivotRow !== c) {
      const tmpA = A[c]; A[c] = A[pivotRow]; A[pivotRow] = tmpA;
      const tmpI = I[c]; I[c] = I[pivotRow]; I[pivotRow] = tmpI;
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

// Braid Wire Object Types
export const BRAID_OBJECT_TYPE = Object.freeze({
  HDR: 1,
  EK: 2,
  CT1: 3,
  CT2: 4,
});

export const CHUNK_HEADER_SIZE = 19; // 1 + 8 + 2 + 2 + 2 + 4

/**
 * Systematic Cauchy Reed-Solomon Encoder.
 * Conforms to the stateful Braid encoder interface: encoder.next_chunk().
 */
export class RSEncoder {
  constructor(payload, options = {}) {
    if (typeof options === 'number') {
      options = { chunkSize: options };
    }
    const {
      chunkSize = 64,
      parityRatio = 0.5,
      epoch = 1,
      objectType = BRAID_OBJECT_TYPE.HDR,
    } = options;

    if (!(payload instanceof Uint8Array)) {
      throw new Error('[ErasureCoding] Payload must be a Uint8Array');
    }
    this.payload = new Uint8Array(payload);
    this.originalSize = this.payload.length;
    this.chunkSize = Math.max(16, chunkSize);
    // Ensure even chunk size for 16-bit word alignment
    if (this.chunkSize % 2 !== 0) this.chunkSize++;

    this.epoch = BigInt(epoch);
    this.objectType = objectType;

    // Number of 16-bit words per chunk
    this.wordsPerChunk = this.chunkSize / 2;

    // Determine source chunk count K
    this.K = Math.max(1, Math.ceil(this.originalSize / this.chunkSize));

    // Determine parity chunk count M (at least 1, scaled by parityRatio)
    this.M = Math.max(1, Math.ceil(this.K * parityRatio));
    this.totalCodewords = this.K + this.M;

    // Pad payload to exactly K * chunkSize
    const paddedLen = this.K * this.chunkSize;
    this.paddedPayload = new Uint8Array(paddedLen);
    this.paddedPayload.set(this.payload);

    // Convert source chunks into uint16 word arrays
    this.sourceWords = [];
    for (let i = 0; i < this.K; i++) {
      const slice = this.paddedPayload.subarray(i * this.chunkSize, (i + 1) * this.chunkSize);
      const words = new Uint16Array(this.wordsPerChunk);
      for (let w = 0; w < this.wordsPerChunk; w++) {
        words[w] = (slice[2 * w] << 8) | slice[2 * w + 1];
      }
      this.sourceWords.push(words);
    }

    // Build generator matrix
    this.genMatrix = buildCauchyGeneratorMatrix(this.K, this.M);

    // Precompute parity chunks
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

    // Serialize chunk: [header 19B][payload chunkSize B]
    const chunkBytes = new Uint8Array(CHUNK_HEADER_SIZE + this.chunkSize);
    const view = new DataView(chunkBytes.buffer, chunkBytes.byteOffset, chunkBytes.byteLength);

    chunkBytes[0] = this.objectType;
    view.setBigUint64(1, this.epoch, false);
    view.setUint16(9, idx, false);
    view.setUint16(11, this.K, false);
    view.setUint16(13, this.M, false);
    view.setUint32(15, this.originalSize, false);

    // Write words in big-endian
    for (let w = 0; w < this.wordsPerChunk; w++) {
      const word = words[w];
      chunkBytes[CHUNK_HEADER_SIZE + 2 * w] = (word >> 8) & 0xff;
      chunkBytes[CHUNK_HEADER_SIZE + 2 * w + 1] = word & 0xff;
    }

    return chunkBytes;
  }

  next_chunk() {
    return this.nextChunk();
  }

  hasSentAllSource() {
    return this.nextChunkIndex >= this.K;
  }
}

/**
 * Systematic Cauchy Reed-Solomon Decoder.
 * Conforms to the stateful Braid decoder interface:
 *  decoder.add_chunk(chunk), decoder.has_message(), decoder.message().
 *
 * Recovers the exact original payload as soon as ANY K valid codewords arrive.
 */
export class RSDecoder {
  constructor(expectedSize, options = {}) {
    if (typeof options === 'number') {
      options = { chunkSize: options };
    }
    const {
      chunkSize = 64,
      epoch = 1,
      objectType = BRAID_OBJECT_TYPE.HDR,
    } = options;

    this.expectedSize = expectedSize;
    this.chunkSize = Math.max(16, chunkSize);
    if (this.chunkSize % 2 !== 0) this.chunkSize++;

    this.epoch = BigInt(epoch);
    this.objectType = objectType;

    this.wordsPerChunk = this.chunkSize / 2;
    this.K = Math.max(1, Math.ceil(this.expectedSize / this.chunkSize));

    // Map: chunkIndex -> Uint16Array words
    this.receivedChunks = new Map();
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

    // Reject mismatched object type, epoch, or inconsistent parameters
    if (objType !== this.objectType) return false;
    if (epoch !== this.epoch) return false;
    if (K !== this.K) return false;
    if (origSize !== this.expectedSize) return false;
    if (idx >= K + M) return false;

    // Idempotent duplicate check
    if (this.receivedChunks.has(idx)) return false;

    const rawData = chunkBytes.subarray(CHUNK_HEADER_SIZE);
    if (rawData.length < this.chunkSize) return false;

    const words = new Uint16Array(this.wordsPerChunk);
    for (let w = 0; w < this.wordsPerChunk; w++) {
      words[w] = (rawData[2 * w] << 8) | rawData[2 * w + 1];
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

    // Optimization: Check if all K source chunks arrived directly
    let allSourcePresent = true;
    for (let i = 0; i < this.K; i++) {
      if (!this.receivedChunks.has(i)) {
        allSourcePresent = false;
        break;
      }
    }

    let recoveredWords;
    if (allSourcePresent) {
      // Direct concatenation without matrix inversion
      recoveredWords = [];
      for (let i = 0; i < this.K; i++) {
        recoveredWords.push(this.receivedChunks.get(i));
      }
    } else {
      // Select exactly K received chunks
      const selectedIndices = [];
      const selectedWordBlocks = [];
      for (const [idx, words] of this.receivedChunks.entries()) {
        selectedIndices.push(idx);
        selectedWordBlocks.push(words);
        if (selectedIndices.length === this.K) break;
      }

      // Build generator matrix for (K + M) x K
      // Find max index to determine M
      let maxIdx = 0;
      for (const idx of selectedIndices) {
        if (idx > maxIdx) maxIdx = idx;
      }
      const M = Math.max(1, maxIdx - this.K + 1);
      const genMatrix = buildCauchyGeneratorMatrix(this.K, M);

      // Extract K x K submatrix
      const submatrix = selectedIndices.map(idx => genMatrix[idx]);

      // Invert submatrix over GF(2^16)
      const invMatrix = invertMatrixGF16(submatrix, this.K);

      // Multiply inverse submatrix by received chunks to recover source chunks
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

    // Convert recovered words back to bytes
    const fullPadded = new Uint8Array(this.K * this.chunkSize);
    for (let i = 0; i < this.K; i++) {
      const words = recoveredWords[i];
      for (let w = 0; w < this.wordsPerChunk; w++) {
        const word = words[w];
        fullPadded[i * this.chunkSize + 2 * w] = (word >> 8) & 0xff;
        fullPadded[i * this.chunkSize + 2 * w + 1] = word & 0xff;
      }
    }

    this.reconstructedPayload = fullPadded.subarray(0, this.expectedSize);
    return this.reconstructedPayload;
  }
}
