import ProductIcon from './ProductIcon';
import styles from './RoomGuide.module.css';

const features = [
  ['users', 'Guest access', 'Join in a browser with a room link or a six-character code. Each guest chooses a display name.'],
  ['message', 'Encrypted chat', 'Send messages to people in the room. Standard room chat lasts for the session.'],
  ['video', 'Voice and video', 'Start a call when you want to talk. Your browser asks for microphone and camera access.'],
  ['screen', 'Screen and file sharing', 'Present a window, share a screen or send a file to someone already in the room.'],
  ['shield', 'Host controls', 'Set a room password, approve guests as they arrive or lock the room after everyone joins.'],
  ['code', 'Website integration', 'Embed a room or build your own chat with the SDK. Manage website origins and backend credentials in your developer account.'],
];

export default function RoomGuide() {
  return <div className={styles.guide}>
    <section className={styles.why} aria-labelledby="why-muvlk">
      <div><h2 id="why-muvlk">Why Muvlk?</h2>
        <p>For a client call or a quick conversation, you can invite someone directly into a private room. Guests can talk, share a screen and exchange files without signing up.</p>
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
  </div>;
}
