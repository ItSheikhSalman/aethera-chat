const { ml_kem1024 } = require('./node_modules/@noble/post-quantum/ml-kem.js');
const { ml_dsa87 } = require('./node_modules/@noble/post-quantum/ml-dsa.js');
const { slh_dsa_sha2_256s } = require('./node_modules/@noble/post-quantum/slh-dsa.js');
const crypto = require('crypto');

async function main() {
  console.log('=== ML-KEM-1024 ===');
  const kemSeed = crypto.getRandomValues(new Uint8Array(64));
  const kemKp = ml_kem1024.keygen(kemSeed);
  console.log('keygen result type:', typeof kemKp, 'isArray:', Array.isArray(kemKp));
  if (kemKp.publicKey) {
    console.log('pk size:', kemKp.publicKey.length, 'sk size:', kemKp.secretKey.length);
    const eseed = crypto.getRandomValues(new Uint8Array(32));
    const enc = ml_kem1024.encapsulate(kemKp.publicKey, eseed);
    console.log('enc type:', typeof enc, 'keys:', Object.keys(enc));
    if (enc.cipherText) {
      console.log('ct size:', enc.cipherText.length, 'ss size:', enc.sharedSecret.length);
      const dec = ml_kem1024.decapsulate(enc.cipherText, kemKp.secretKey);
      console.log('dec ss size:', dec.length, 'match:', Buffer.from(enc.sharedSecret).equals(Buffer.from(dec)));
    } else {
      console.log('ct size:', enc[0]?.length, 'ss size:', enc[1]?.length);
    }
  } else {
    // Array style API
    const [pk, sk] = kemKp;
    console.log('pk size:', pk.length, 'sk size:', sk.length);
    const eseed = crypto.getRandomValues(new Uint8Array(32));
    const enc = ml_kem1024.encapsulate(pk, eseed);
    const [ct, ss] = enc;
    console.log('ct size:', ct.length, 'ss size:', ss.length);
    const ss2 = ml_kem1024.decapsulate(ct, sk);
    console.log('dec ss size:', ss2.length, 'match:', Buffer.from(ss).equals(Buffer.from(ss2)));
  }
  
  console.log('\n=== ML-DSA-87 ===');
  const dsaSeed = crypto.getRandomValues(new Uint8Array(32));
  const dsaKp = ml_dsa87.keygen(dsaSeed);
  console.log('keygen type:', typeof dsaKp, 'isArray:', Array.isArray(dsaKp));
  let dsa_pk, dsa_sk;
  if (dsaKp.publicKey) {
    dsa_pk = dsaKp.publicKey;
    dsa_sk = dsaKp.secretKey;
  } else {
    [dsa_pk, dsa_sk] = dsaKp;
  }
  console.log('pk size:', dsa_pk.length, 'sk size:', dsa_sk.length);
  const msg = new TextEncoder().encode('test message for ML-DSA-87');
  const sig = ml_dsa87.sign(dsa_sk, msg);
  console.log('sig size:', sig.length);
  const valid = ml_dsa87.verify(dsa_pk, msg, sig);
  console.log('verify:', valid);
  const badmsg = new TextEncoder().encode('tampered message for ML-DSA-87');
  const invalid = ml_dsa87.verify(dsa_pk, badmsg, sig);
  console.log('verify bad msg:', invalid);
  
  console.log('\n=== SLH-DSA-SHA2-256s ===');
  const slhSeed = crypto.getRandomValues(new Uint8Array(96));
  console.log('Starting SLH-DSA keygen... (may take a while)');
  const t0 = Date.now();
  const slhKp = slh_dsa_sha2_256s.keygen(slhSeed);
  console.log('keygen time:', Date.now() - t0, 'ms');
  let slh_pk, slh_sk;
  if (slhKp.publicKey) {
    slh_pk = slhKp.publicKey;
    slh_sk = slhKp.secretKey;
  } else {
    [slh_pk, slh_sk] = slhKp;
  }
  console.log('pk size:', slh_pk.length, 'sk size:', slh_sk.length);
  const t1 = Date.now();
  const slhSig = slh_dsa_sha2_256s.sign(slh_sk, msg);
  console.log('sign time:', Date.now() - t1, 'ms', 'sig size:', slhSig.length);
  const t2 = Date.now();
  const slhValid = slh_dsa_sha2_256s.verify(slh_pk, msg, slhSig);
  console.log('verify time:', Date.now() - t2, 'ms', 'valid:', slhValid);
}

main().catch(console.error);
