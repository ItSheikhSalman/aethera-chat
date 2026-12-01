import ProductIcon from './ProductIcon';
import styles from './RoomGuide.module.css';

const features = [
  ['users', 'Guest access', 'Join in a browser with a room link or a six-character code. Each guest chooses a display name.'],
  ['message', 'Encrypted chat', 'Each V3 message gets a fresh key. The recipient checks its authentication tag before displaying the text.'],
  ['video', 'Voice and video', 'Start a call when you want to talk. Your browser asks for microphone and camera access.'],
  ['screen', 'Screen and file sharing', 'Present a window, share a screen or send a file to someone already in the room.'],
  ['shield', 'Host controls', 'Set a room password, approve guests as they arrive or lock the room after everyone joins.'],
  ['key', 'Post-quantum room setup', 'V3 peers agree on a shared secret using X25519 and ML-KEM. The room shows which suite they negotiated.'],
  ['code', 'Website integration', 'Embed a room or build your own chat with the SDK. Manage website origins and backend credentials in your developer account.'],
];

export default function RoomGuide() {
  return <div className={styles.guide}>
    <section className={styles.why} aria-labelledby="why-muvlk">
      <div><h2 id="why-muvlk">Why Muvlk?</h2>
        <p>Send a client a private room link. They can talk, share a screen and exchange files in their browser without signing up. For V3 chat, the two browsers establish keys using both classical and post-quantum cryptography.</p>
        <a className={styles.link} href="#room-cryptography">See how room encryption works</a>
      </div>
      <div><h3>How a room works</h3>
        <ol className={styles.steps}>
          <li><strong>Create your room.</strong> Enter a display name and choose whether guests need a password or your approval.</li>
          <li><strong>Share the invite.</strong> Send the link or room code to the people you want to join.</li>
          <li><strong>Meet in the browser.</strong> Start in chat, then turn on audio, video or screen sharing when you need it.</li>
        </ol>
      </div>
    </section>
    <section aria-labelledby="room-features"><h2 id="room-features">Muvlk features</h2>
      <ul className={styles.features}>{features.map(([icon, name, detail]) => <li key={name}>
        <ProductIcon name={icon} size={20}/><div><h3>{name}</h3><p>{detail}</p></div>
      </li>)}</ul>
    </section>
    <section className={styles.crypto} aria-labelledby="room-cryptography">
      <header><h2 id="room-cryptography">Inside room encryption</h2>
        <p>Follow a V3 message from the sender's browser to the recipient's screen.</p></header>
      <div className={styles.protocol}>
        <dl className={styles.timeline}>
          <div><dt>Both browsers agree on a secret</dt><dd>Both V3 suites combine X25519 with a post-quantum key exchange. Standard uses ML-KEM-768. Maximum PQ uses ML-KEM-1024. A SHA3-512 digest ties the keys to the handshake transcript.</dd></div>
          <div><dt>The sender encrypts the text</dt><dd>The sending browser advances two key chains, combines their outputs with HKDF-SHA-512 and seals the message with XChaCha20-Poly1305.</dd></div>
          <div><dt>The recipient verifies and opens it</dt><dd>The receiving browser derives the matching message key and checks the authentication tag. It displays the text only after that check succeeds.</dd></div>
          <div><dt>Recognize a returning identity</dt><dd>The optional identity system uses ML-DSA-87 signatures and SLH-DSA-SHA2-256s for checkpoints. Verifying a contact still takes a trusted comparison of their fingerprint.</dd></div>
        </dl>
        <figure className={styles.cascade}>
          <figcaption><strong>Extreme100</strong><span>Separate cryptographic engine</span></figcaption>
          <div className={styles.layerCount}><b>100</b> authenticated layers</div>
          <div className={styles.layerGrid} aria-hidden="true">{Array.from({length: 100}, (_, index) => <i key={index}/>)}</div>
          <p className={styles.legend}>50 XChaCha20-Poly1305<br/>50 AES-256-GCM</p>
          <p>Extreme100 alternates the two ciphers, deriving a distinct key for each layer from one root. It accepts text and small binary objects up to 256 KiB. The room launcher uses the V3 message path described here. Calls and file streams use separate encryption paths.</p>
        </figure>
      </div>
      <details className={styles.libraries}><summary>Libraries and SDK encryption</summary>
        <p><code>@noble/post-quantum</code> implements ML-KEM and the two signature families. Muvlk uses <code>@noble/curves</code> for X25519, <code>@noble/ciphers</code> for XChaCha20-Poly1305, and <code>@noble/hashes</code> for hashing and key derivation. Extreme100 uses Web Crypto for AES-GCM.</p>
        <p>Direct SDK chat uses <code>libsodium-wrappers</code> with Curve25519 and XSalsa20-Poly1305 authenticated boxes. Its device proof uses Ed25519. The V3 handshake described above belongs to Muvlk rooms.</p>
      </details>
      <nav className={styles.references} aria-label="Encryption references"><a className={styles.link} href="/docs/security">Read the security guide</a><a className={styles.link} href="/verification/crypto-484f62b.json" download>Crypto tests for revision 484f62b (JSON)</a><a className={styles.link} href="#security-verification">Explore test results</a></nav>
    </section>
  </div>;
}
