'use client';

import { useState } from 'react';
import styles from './MessagingComparison.module.css';

const columns = ['Getting started', 'Message privacy', 'Conversation tools', 'Best fit', 'Developer integration'];
const services = [
  {
    name: 'Muvlk',
    integration: ['Embed a room or build a chat interface with the SDK.', '/docs/quickstart'],
    cells: ['Open a browser invite and enter a display name. Guests can also join with a room code.',
      'V3 room chat combines X25519 and ML-KEM at setup and encrypts each message with XChaCha20-Poly1305. Direct SDK chat uses libsodium boxes and supports optional ciphertext history.',
      ['Voice and video calls', 'Files and screen sharing', 'Room passwords, guest approval and locks'],
      'A private meeting with guests, or a room embedded in your own website.'],
    sources: [['Room and SDK guides', '/docs'], ['Encryption details', '#room-cryptography']],
  },
  {
    name: 'WhatsApp',
    integration: ['WhatsApp Business Platform connects a business with WhatsApp users.', 'https://developers.facebook.com/docs/whatsapp/'],
    cells: ['Use a registered WhatsApp account to message contacts and groups.',
      'Personal messages and calls are end-to-end encrypted. Disappearing messages are optional.',
      ['Group conversations', 'Voice and video calls', 'Call links and scheduled calls'],
      'Everyday conversations with people who already use WhatsApp.'],
    sources: [['Privacy', 'https://www.whatsapp.com/privacy'], ['Calling', 'https://www.whatsapp.com/calling']],
  },
  {
    name: 'Facebook / Messenger',
    integration: ['Messenger Platform supports conversations with a Facebook Page.', 'https://developers.facebook.com/docs/messenger-platform/'],
    cells: ['Open a conversation in Messenger or through Facebook messaging.',
      'Personal chats and calls use end-to-end encryption by default. Meta documents secure storage for chat history.',
      ['Voice and video calls', 'Photo and voice messages', 'Message editing'],
      'Continuing personal conversations with Facebook and Messenger contacts.'],
    sources: [['Personal chats', 'https://about.fb.com/news/2023/12/default-end-to-end-encryption-on-messenger/'], ['Privacy', 'https://www.messenger.com/privacy']],
  },
  {
    name: 'Instagram DMs',
    integration: ['The Instagram API supports messaging for professional accounts.', 'https://developers.facebook.com/docs/instagram-platform/'],
    cells: ['Start in the Instagram inbox. Group chats can share a QR invite.',
      'Check Instagram Help for the current encryption policy on DMs.',
      ['Message translation', 'Scheduled DMs and pinned content', 'Music sharing'],
      'Sharing posts and planning with people you follow on Instagram.'],
    sources: [['DM features', 'https://about.fb.com/news/2025/02/new-instagram-dm-features-stay-connected/'], ['Encryption policy', 'https://help.instagram.com/491565145294150']],
  },
  {
    name: 'Telegram',
    integration: ['The Bot API connects your backend to a Telegram bot.', 'https://core.telegram.org/bots/api'],
    cells: ['Use a Telegram account for direct chats, groups and channels.',
      'Cloud chats sync across devices. One-to-one Secret Chats use end-to-end encryption and are specific to the devices involved.',
      ['Cloud history across devices', 'Groups and broadcast channels', 'Secret Chat timers'],
      'Communities, broadcasts and conversations you want available across devices.'],
    sources: [['Messaging FAQ', 'https://telegram.org/faq'], ['Client API', 'https://github.com/tdlib/td']],
  },
  {
    name: 'X Chat',
    integration: ['The X API exposes Direct Message endpoints for authorized accounts.', 'https://docs.x.com/x-api/direct-messages/manage/introduction'],
    cells: ['Use the chat surface associated with your X account.',
      'The linked X API guide describes messaging operations. It does not establish encryption coverage for individual chats.',
      ['One-to-one Direct Messages', 'Group conversations', 'Authorized DM API'],
      'Moving a conversation with an X contact into private messages.'],
    sources: [['Chat', 'https://chat.x.com'], ['DM API', 'https://docs.x.com/x-api/direct-messages/manage/introduction']],
  },
  {
    name: 'Signal',
    integration: ['Signal publishes protocol specifications and libraries for developers.', 'https://signal.org/docs/'],
    cells: ['Register with a phone number. An optional username lets others reach you without sharing that number.',
      'Messages and calls use end-to-end encryption by default with the open-source Signal Protocol.',
      ['Private groups', 'Voice and video calls', 'Photos, voice messages and files'],
      'Ongoing private conversations with contacts who use Signal.'],
    sources: [['Features', 'https://signal.org/'], ['Usernames', 'https://signal.org/blog/phone-number-privacy-usernames/']],
  },
];

function ServiceValue({ service, index }) {
  if (index === columns.length - 1) {
    return <>{service.integration[0]} <a href={service.integration[1]} aria-label={service.name + ' developer guide'}>Developer guide</a></>;
  }
  const cell = service.cells[index];
  return Array.isArray(cell) ? <ul className={styles.tools}>{cell.map(tool => <li key={tool}>{tool}</li>)}</ul> : cell;
}

function Sources({ service }) {
  return <div className={styles.sources}>{service.sources.map(([label, url]) =>
    <a key={url} href={url} aria-label={service.name + ' ' + label}>{label}</a>)}</div>;
}

export default function MessagingComparison() {
  const [otherName, setOtherName] = useState(services[1].name);
  const pair = [services[0], services.find(service => service.name === otherName)];
  return <section className={styles.section} aria-labelledby="messaging-comparison">
    <h2 id="messaging-comparison">Compare messaging services</h2>
    <p className={styles.intro}>Muvlk lets a guest open a private room with a link and a display name. See how that fits alongside apps built around contacts, inboxes and communities.</p>
    <table className={styles.table} role="table" aria-labelledby="messaging-comparison">
      <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Service</th>{columns.map(col => <th key={col} role="columnheader" scope="col">{col}</th>)}</tr></thead>
      <tbody role="rowgroup">{services.map(service => <tr key={service.name} role="row">
        <th scope="row" role="rowheader">{service.name}<Sources service={service}/></th>
        {columns.map((column, index) => <td key={column} role="cell"><ServiceValue service={service} index={index}/></td>)}
      </tr>)}</tbody>
    </table>
    <div className={styles.picker}>
      <label>Compare Muvlk with<select value={otherName} onChange={event => setOtherName(event.target.value)}>
        {services.slice(1).map(service => <option key={service.name}>{service.name}</option>)}
      </select></label>
      <table className={styles.pair}><caption>Muvlk and {otherName}</caption>
        <thead><tr>{pair.map(service => <th key={service.name} scope="col">{service.name}</th>)}</tr></thead>
        {columns.map((column, index) => <tbody key={column}><tr><th colSpan={2} scope="rowgroup">{column}</th></tr>
          <tr>{pair.map(service => <td key={service.name}><ServiceValue service={service} index={index}/></td>)}</tr></tbody>)}
        <tbody><tr><th colSpan={2} scope="rowgroup">Sources</th></tr>
          <tr>{pair.map(service => <td key={service.name}><Sources service={service}/></td>)}</tr></tbody>
      </table>
    </div>
  </section>;
}
