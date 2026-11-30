import record from '../../public/verification/484f62b.json';
import cryptoRecord from '../../public/verification/crypto-484f62b.json';
import styles from './SecurityVerification.module.css';

export default function SecurityVerification() {
  const revision = record.testedCommit.slice(0, 7);
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(record.completedAt));
  const passed = record.steps.filter(step => step.passed).length;
  return <section className={styles.section} id="security-verification" aria-labelledby="security-verification-title">
    <header>
      <h2 id="security-verification-title">Security verification</h2>
      <p className={styles.lead}>{passed} of {record.steps.length} integration checks passed.</p>
      <p>We tested an isolated production build with two developer accounts, two websites and real browser peers.</p>
      <p className={styles.metadata}><time dateTime={record.completedAt}>{date}</time><span>Commit <code>{revision}</code></span></p>
      <a className={styles.download} href={'/verification/' + revision + '.json'} download>Download verification record (JSON)</a>
      <div><a className={styles.download} href="/verification/crypto-484f62b.json" download>Download crypto test results (JSON)</a></div>
    </header>
    <div>
      <dl className={styles.results}>
        <div><dt>V3 room protocol</dt><dd>{cryptoRecord.v3.passed} local checks passed, covering the handshake, message encryption and identity verification.</dd></div>
        <div><dt>Extreme100 engine</dt><dd>{cryptoRecord.extreme100.passed} local checks passed, including 1,000 randomized encrypt-and-decrypt round trips. Every message came back intact.</dd></div>
        {record.observations.map(item => <div key={item.title}>
        <dt>{item.title}</dt><dd>{item.result}</dd>
      </div>)}</dl>
      <details className={styles.review}><summary>Scanner results and coverage</summary>
        <p>Semgrep checked {record.semgrep.files} source files with {record.semgrep.rules} rules. All {record.semgrep.checks} checks completed with {record.semgrep.matches} remaining matches.</p>
        <p>ZAP flagged one medium-risk policy setting that allows inline styles. Nuclei's missing-headers template reported no matches across three recorded HTTP responses.</p>
        <p>These results cover the listed revision. Hosted device grants and calls over public networks require separate tests.</p>
      </details>
    </div>
  </section>;
}
