import Link from 'next/link';
import styles from './QuickstartPaths.module.css';

export default function QuickstartPaths() {
  return <section aria-label="Choose an integration" className={styles.paths}>
    <div><h2>Embed a ready-made room</h2><p>Use Muvlk's chat and call interface on your site.</p>
      <ol><li><Link href="/docs/rooms#create-a-room">Backend: create a room</Link> for an authorized conversation.</li>
        <li><Link href="/docs/rooms#embedding">Browser: display the room</Link> using the returned embed URL.</li>
        <li>Open the same room as two different users and send a message each way.</li></ol>
    </div>
    <div><h2>Build your own chat</h2><p>Use the SDK with your interface and account system.</p>
      <ol><li><Link href="#register-and-install">Register your website</Link> and install the SDK.</li>
        <li><Link href="#backend-authorization">Backend: authorize the device</Link> after checking conversation membership.</li>
        <li><Link href="#browser-client-contract">Browser: connect the client</Link> and <Link href="#connect-two-authorized-devices">verify a two-user exchange</Link>.</li></ol>
    </div>
  </section>;
}
