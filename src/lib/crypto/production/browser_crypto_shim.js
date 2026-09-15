export function randomBytes(n) {
  const buf = new Uint8Array(n);
  window.crypto.getRandomValues(buf);
  return buf;
}

const TE = new TextEncoder();

export const Buffer = {
  from(arr, encoding) {
    let u;
    if (typeof arr === 'string') {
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
  },
};

if (typeof window !== 'undefined' && !window.Buffer) {
  window.Buffer = Buffer;
}

export default { randomBytes, Buffer };
