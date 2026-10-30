'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import ProductIcon from '@/components/ProductIcon';
import './checkout.css';

const labels = { PENDING: 'Awaiting payment', SUBMITTED: 'Under review', PAID: 'Plan active', REJECTED: 'Rejected' };
export default function PaymentPage() {
  const { orderId } = useParams(), router = useRouter();
  const [order, setOrder] = useState(null), [transactionId, setTransactionId] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    let active = true, pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch('/api/v1/billing/order?orderId=' + encodeURIComponent(orderId), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (response.status === 401) { router.replace('/developer'); return; }
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Payment could not be loaded.');
        if (active) {
          const progress = { PENDING: 0, SUBMITTED: 1, PAID: 2, REJECTED: 2 };
          setOrder(current => current?.orderId === data.order.orderId && progress[current.status] > progress[data.order.status] ? current : data.order);
          setLoadError('');
        }
      } catch (e) { if (active) setLoadError(e.name === 'TypeError' ? 'Could not reach the website. Please try again.' : e.message); }
      finally { pending = false; }
    }
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [orderId, router]);
  async function confirm(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/v1/billing/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId, transactionId: transactionId.trim() }), signal: AbortSignal.timeout(15000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Payment could not be submitted.');
      setOrder(data.order);
    } catch (e) { setError(['TypeError', 'TimeoutError'].includes(e.name) ? 'Could not submit your payment. Please check your connection and try again.' : e.message); }
    finally { setBusy(false); }
  }
  return <div className="developer-page"><AppNav section="Developers"/><main className="payment-page">
    <Link href="/console" className="product-text-button"><ProductIcon name="chevron" size={15}/>Back to workspace</Link>
    <div className="payment-heading"><span className="section-kicker">COMPLETE YOUR PAYMENT</span><h1>{order?.status === 'PAID' ? 'Your plan is active.' : 'Confirm your plan.'}</h1><p>Enter your transaction ID after paying.</p></div>
    {(error || loadError) && <div className="product-alert" role="alert">{error || loadError}</div>}
    {!order ? <p className="muted">{loadError ? 'Return to your workspace to view your payments.' : 'Loading payment...'}</p> : <div className="payment-grid">
      <section className="payment-card payment-summary"><div className="section-title"><h2>{order.planId === 'business' ? 'Business' : 'Developer'} plan</h2><span className={'status-pill ' + (order.status === 'PAID' ? 'success' : '')}>{labels[order.status]}</span></div>
        <div className="payment-price">${order.amount}<span>{order.currency} / {order.interval === 'year' ? 'Yearly' : 'Monthly'}</span></div>
        <dl><div><dt>Order</dt><dd><code>{order.orderId}</code></dd></div><div><dt>Payment method</dt><dd>{order.methodName}</dd></div></dl>
        <h3>Account instructions</h3><p className="payment-account">{order.paymentInstructions}</p>
        <p className="payment-hint"><ProductIcon name="shield" size={17}/>Your plan activates after the administrator confirms your payment.</p>
      </section>
      <section className="payment-card">
        {order.status === 'PENDING' ? <form className="product-form payment-form" onSubmit={confirm}>
          <h2>Payment details</h2><p>Only the transaction ID is required.</p>
          <label htmlFor="transaction-id">Transaction ID <span>(required)</span></label><input id="transaction-id" value={transactionId} onChange={event => setTransactionId(event.target.value)} maxLength={100} required autoComplete="off" placeholder="Enter your payment transaction ID"/>
          <button className="product-button" disabled={busy || !transactionId.trim()}>{busy ? 'Submitting...' : 'Confirm payment'}<ProductIcon name="arrow" size={16}/></button>
        </form> : <div className="payment-result" aria-live="polite"><ProductIcon name={order.status === 'PAID' ? 'check' : 'clock'} size={32}/><h2>{order.status === 'PAID' ? 'Payment approved' : order.status === 'REJECTED' ? 'Payment rejected' : 'Payment request submitted'}</h2><p>{order.status === 'PAID' ? 'Your plan is active. Open your workspace to create API keys.' : order.status === 'REJECTED' ? order.reviewReason : 'Your payment ID has been sent to the administrator. We will message your WhatsApp number after your plan is activated.'}</p><p>Transaction ID: <strong>{order.transactionId}</strong></p><Link href="/console" className="product-button">Open workspace<ProductIcon name="arrow" size={16}/></Link></div>}
      </section>
    </div>}
  </main></div>;
}
