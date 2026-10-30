'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ProductIcon from './ProductIcon';

const statusLabel = { PENDING: 'Awaiting payment', SUBMITTED: 'Under review', PAID: 'Approved', REJECTED: 'Rejected' };

export default function PlanPicker({ authed = false, onAccountChange }) {
  const router = useRouter();
  const [data, setData] = useState(null), [interval, setInterval] = useState('month');
  const [methodId, setMethodId] = useState(''), [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const response = await fetch('/api/v1/billing/plans', { cache: 'no-store' });
      if (!response.ok) throw new Error('Plans could not be loaded.');
      const next = await response.json();
      setData(next);
      setError('');
      setMethodId(current => next.methods.some(method => method.id === current) ? current : next.methods[0]?.id || '');
      onAccountChange?.();
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, [authed]);

  async function select(planId) {
    setBusy(planId); setError('');
    try {
      const response = await fetch('/api/v1/billing/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, interval, methodId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      router.push(result.paymentUrl);
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  function openOrder(order) {
    router.push('/checkout/' + order.orderId);
  }

  return <section id="plans" className="plan-section">
    <div className="section-title">
      <div><span className="section-kicker">GROW AT YOUR PACE</span><h2>A plan for what you're building.</h2><p>Submit your payment ID on the website. Your plan starts after WhatsApp approval.</p></div>
      <div className="period-switch" aria-label="Billing period">
        {['month', 'year'].map(value => <button key={value} aria-pressed={interval === value} onClick={() => setInterval(value)}>{value === 'month' ? 'Monthly' : 'Yearly'}</button>)}
      </div>
    </div>
    {error && <div role="alert" className="product-alert">{error}</div>}
    {!data && <p className="muted">Loading plans...</p>}
    <div className="plan-grid">
      {data?.plans.map(plan => <article key={plan.id} className={'plan-card ' + (plan.id === 'business' ? 'plan-business' : '')}>
        <div className="plan-title"><ProductIcon name={plan.id === 'business' ? 'building' : 'code'} size={23}/><span>{plan.name}</span></div>
        <p>{plan.tagline}</p>
        <div className="plan-price">${plan.pricing?.[interval]?.priceUsdt ?? plan.priceUsdt}<span>USD / {interval === 'year' ? '365 days' : '30 days'}</span></div>
        <ul>{[`${plan.apiKeyQuota} active API keys`, 'Private room API', 'Video, voice and screen sharing', 'Manage your plan through WhatsApp'].map(feature =>
          <li key={feature}><ProductIcon name="check" size={16}/>{feature}</li>)}
        </ul>
        {authed
          ? <button className="product-button" disabled={Boolean(busy) || !data.paymentsConfigured || !methodId} onClick={() => select(plan.id)}>{busy === plan.id ? 'Preparing order...' : 'Choose ' + plan.name}<ProductIcon name="arrow" size={16}/></button>
          : <a href="#sign-in" className="product-button secondary">Sign in to choose<ProductIcon name="arrow" size={16}/></a>}
      </article>)}
    </div>
    {data?.paymentsConfigured
      ? <div className="payment-method"><label htmlFor="payment-method">Payment method</label><select id="payment-method" value={methodId} onChange={e => setMethodId(e.target.value)}>{data.methods.map(method => <option key={method.id} value={method.id}>{method.name}</option>)}</select></div>
      : data && <div className="payment-note"><ProductIcon name="clock" size={17}/><p>Paid plans will be available when the operator connects payment details and a review administrator.</p></div>}
    {authed && <div className="orders-section">
      <div className="section-title"><h3>Payment history</h3><button className="product-text-button" onClick={load}><ProductIcon name="refresh" size={15}/>Refresh status</button></div>
      {data?.orders?.length ? <div className="product-table-wrap"><table className="product-table">
        <thead><tr><th>Order</th><th>Plan</th><th>Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>{data.orders.map(order => <tr key={order.orderId}>
          <td><code>{order.orderId}</code><small>{new Date(order.createdAt).toLocaleDateString()}</small></td>
          <td>{order.planId}</td><td>${order.amount} {order.currency}</td>
          <td><span className={'status-pill ' + (order.status === 'PAID' ? 'success' : '')}>{statusLabel[order.status] || order.status}</span>{order.reviewReason && <small>{order.reviewReason}</small>}</td>
          <td><button className="product-text-button" onClick={() => openOrder(order)}>View payment</button></td>
        </tr>)}</tbody>
      </table></div> : <div className="table-empty"><ProductIcon name="card" size={25}/><p>No payments yet. Your orders and review status will appear here.</p></div>}
    </div>}
  </section>;
}
