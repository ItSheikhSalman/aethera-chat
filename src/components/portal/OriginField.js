import { useId, useState } from 'react';
import { validSdkBrowserOrigin } from '@/lib/sdkOrigins.mjs';
import styles from './OriginField.module.css';

export default function OriginField({ label, origins = [], review = false }) {
  const id = useId();
  const [draft, setDraft] = useState(() => origins.join('\n'));
  const entries = [...new Set(draft.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
  const valid = entries.length > 0 && entries.length <= 8 && entries.every(validSdkBrowserOrigin);
  const groups = [
    ['Added', entries.filter(value => !origins.includes(value))],
    ['Kept', origins.filter(value => entries.includes(value))],
    ['Removed', origins.filter(value => !entries.includes(value))],
  ];
  return <>
    <label htmlFor={id}>{label}</label>
    <textarea id={id} name="origins" rows={3} maxLength={2048} required value={draft}
      onChange={event => setDraft(event.target.value)} placeholder="https://your-website.example" aria-describedby={id + '-hint'} />
    <small id={id + '-hint'}>One exact origin per line, up to eight. Use HTTPS for public sites or HTTP loopback for local development.</small>
    {review && <section className={styles.preview} aria-label="Origin changes">
      <strong>After saving</strong>
      {valid ? <dl>{groups.filter(([, values]) => values.length).map(([title, values]) => <div key={title}>
        <dt>{title}</dt><dd>{values.map(value => <code key={value}>{value}</code>)}</dd>
      </div>)}</dl> : <p>Enter a valid origin list to preview the change.</p>}
    </section>}
  </>;
}
