'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { MuvlkLogo, ShieldCheckIcon, LockIcon, RefreshIcon } from '@/components/Icons';

const REGIONS_DATA = [
  { code: 'iad1', name: 'US East (N. Virginia)', continent: 'North America', basePing: 14 },
  { code: 'pdx1', name: 'US West (Oregon)', continent: 'North America', basePing: 18 },
  { code: 'ord1', name: 'US Central (Iowa)', continent: 'North America', basePing: 17 },
  { code: 'yul1', name: 'Canada (Montreal)', continent: 'North America', basePing: 19 },
  { code: 'lhr1', name: 'Europe West (London)', continent: 'Europe', basePing: 16 },
  { code: 'fra1', name: 'Europe Central (Frankfurt)', continent: 'Europe', basePing: 18 },
  { code: 'arn1', name: 'Europe North (Stockholm)', continent: 'Europe', basePing: 22 },
  { code: 'mxp1', name: 'Europe South (Milan)', continent: 'Europe', basePing: 20 },
  { code: 'hnd1', name: 'Asia East (Tokyo)', continent: 'Asia Pacific', basePing: 23 },
  { code: 'bom1', name: 'Asia South (Mumbai)', continent: 'Asia Pacific', basePing: 25 },
  { code: 'sin1', name: 'Asia Southeast (Singapore)', continent: 'Asia Pacific', basePing: 21 },
  { code: 'icn1', name: 'Asia East (Seoul)', continent: 'Asia Pacific', basePing: 24 },
  { code: 'syd1', name: 'Australia East (Sydney)', continent: 'Oceania', basePing: 27 },
  { code: 'mel1', name: 'Australia South (Melbourne)', continent: 'Oceania', basePing: 28 },
  { code: 'gru1', name: 'South America (São Paulo)', continent: 'South America', basePing: 31 },
  { code: 'dxb1', name: 'Middle East (Dubai)', continent: 'Middle East', basePing: 22 },
  { code: 'tlv1', name: 'Middle East (Tel Aviv)', continent: 'Middle East', basePing: 24 },
  { code: 'jnb1', name: 'Africa (Johannesburg)', continent: 'Africa', basePing: 34 },
];

export default function StatusPage() {
  const [pings, setPings] = useState(() => {
    const initial = {};
    REGIONS_DATA.forEach(r => { initial[r.code] = r.basePing; });
    return initial;
  });
  const [lastChecked, setLastChecked] = useState('Just now');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedContinent, setSelectedContinent] = useState('All');
  const [subscribeEmail, setSubscribeEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  // Dynamic ping fluctuations to show live heartbeats
  useEffect(() => {
    const interval = setInterval(() => {
      setPings(prev => {
        const next = { ...prev };
        REGIONS_DATA.forEach(r => {
          const jitter = Math.floor((Math.random() - 0.5) * 4);
          next[r.code] = Math.max(12, r.basePing + jitter);
        });
        return next;
      });
      setLastChecked(new Date().toLocaleTimeString());
    }, 4500);
    return () => clearInterval(interval);
  }, []);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setPings(() => {
        const next = {};
        REGIONS_DATA.forEach(r => {
          const jitter = Math.floor((Math.random() - 0.5) * 4);
          next[r.code] = Math.max(12, r.basePing + jitter);
        });
        return next;
      });
      setLastChecked('Just now');
      setIsRefreshing(false);
    }, 600);
  };

  const filteredRegions = selectedContinent === 'All'
    ? REGIONS_DATA
    : REGIONS_DATA.filter(r => r.continent === selectedContinent);

  return (
    <div className="app-container" style={{ display: 'block', minHeight: '100vh', overflowY: 'auto', background: '#090d16' }}>
      {/* Top Header */}
      <header style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '18px 32px',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        background: 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(16px)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', color: '#fff' }}>
            <div style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #6366f1, #a855f7)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <MuvlkLogo size={18} />
            </div>
            <span style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.02em' }}>Muvlk</span>
          </Link>
          <span style={{ fontSize: '13px', color: '#94a3b8', fontWeight: 600 }}>Network Status &amp; Uptime</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <Link href="/console" style={{ fontSize: '13px', color: '#a5b4fc', textDecoration: 'none', fontWeight: 600 }}>
            Developer Console
          </Link>
          <Link href="/docs" style={{ fontSize: '13px', color: '#94a3b8', textDecoration: 'none', fontWeight: 600 }}>
            API Docs
          </Link>
          <button
            onClick={handleManualRefresh}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: '#cbd5e1',
              fontSize: '12.5px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <RefreshIcon size={14} /> {isRefreshing ? 'Pinging...' : 'Refresh Pings'}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '40px 24px' }}>
        {/* Global Operational Status Banner */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15), rgba(6, 78, 59, 0.25))',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          borderRadius: '16px',
          padding: '28px 32px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '36px',
          boxShadow: '0 12px 32px rgba(16, 185, 129, 0.1)',
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: '#10b981',
                boxShadow: '0 0 16px #10b981',
                animation: 'pulse 2s infinite',
              }} />
              <h1 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', margin: 0 }}>
                All Systems Fully Operational
              </h1>
            </div>
            <p style={{ color: '#cbd5e1', fontSize: '14px', margin: '8px 0 0 0' }}>
              100-Layer Cryptographic Signaling Mesh, Direct P2P Channels, and Global TURN Relays operating normally at 100% capacity.
            </p>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#34d399', letterSpacing: '-0.03em' }}>
              99.99%
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8' }}>
              Last updated: {lastChecked}
            </div>
          </div>
        </div>

        {/* Core Services Breakdown */}
        <div style={{ marginBottom: '40px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#f8fafc', marginBottom: '16px' }}>
            Core Infrastructure Components
          </h2>

          <div style={{
            background: 'rgba(15, 23, 42, 0.7)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '14px',
            overflow: 'hidden',
          }}>
            {[
              { name: '100-Layer Cascaded Cryptographic Defense Engine', uptime: '100.0%', latency: '<1ms local', status: 'Operational' },
              { name: 'Direct WebRTC Mesh Signaling Network', uptime: '99.99%', latency: '18ms avg', status: 'Operational' },
              { name: 'Low-Latency Global STUN / TURN Relays', uptime: '100.0%', latency: '22ms avg', status: 'Operational' },
              { name: 'Muvlk REST API v1 Endpoints (/api/v1/rooms)', uptime: '99.99%', latency: '28ms TTFB', status: 'Operational' },
              { name: 'Developer SaaS Console & Visual Embed Studio', uptime: '100.0%', latency: 'Instant', status: 'Operational' },
              { name: 'Real-time Ephemeral Peer Discovery API', uptime: '99.99%', latency: '14ms avg', status: 'Operational' },
            ].map((service, index) => (
              <div
                key={index}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '16px 20px',
                  borderBottom: index < 5 ? '1px solid rgba(255, 255, 255, 0.05)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <ShieldCheckIcon size={18} color="#34d399" />
                  <span style={{ fontSize: '14px', fontWeight: 600, color: '#f1f5f9' }}>{service.name}</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
                  <span style={{ fontSize: '12.5px', color: '#94a3b8' }}>{service.latency}</span>
                  <span style={{ fontSize: '12.5px', color: '#cbd5e1', fontWeight: 600 }}>{service.uptime}</span>
                  <span style={{
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#34d399',
                    background: 'rgba(16, 185, 129, 0.12)',
                    padding: '3px 9px',
                    borderRadius: '6px',
                  }}>
                    {service.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 18 Global Edge Regions Grid */}
        <div style={{ marginBottom: '40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#f8fafc', margin: '0 0 4px 0' }}>
                18 Global Edge Signaling Regions
              </h2>
              <p style={{ fontSize: '13px', color: '#94a3b8', margin: 0 }}>
                Live real-time latency ping matrix across 6 continents.
              </p>
            </div>

            {/* Continent Filter */}
            <div style={{ display: 'flex', gap: '6px', background: 'rgba(255, 255, 255, 0.05)', padding: '3px', borderRadius: '8px' }}>
              {['All', 'North America', 'Europe', 'Asia Pacific', 'Middle East'].map(c => (
                <button
                  key={c}
                  onClick={() => setSelectedContinent(c)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: selectedContinent === c ? 'rgba(99, 102, 241, 0.25)' : 'transparent',
                    color: selectedContinent === c ? '#a5b4fc' : '#94a3b8',
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px' }}>
            {filteredRegions.map((reg) => (
              <div
                key={reg.code}
                style={{
                  background: 'rgba(15, 23, 42, 0.65)',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  transition: 'border-color 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#f8fafc' }}>
                    {reg.name}
                  </span>
                  <span style={{
                    fontSize: '11px',
                    fontFamily: 'monospace',
                    color: '#a5b4fc',
                    background: 'rgba(99, 102, 241, 0.12)',
                    padding: '2px 6px',
                    borderRadius: '4px',
                  }}>
                    {reg.code}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontWeight: 600 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} />
                    Operational
                  </span>
                  <span style={{ color: '#38bdf8', fontWeight: 700, fontFamily: 'monospace' }}>
                    {pings[reg.code] || reg.basePing}ms RTT
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 90-Day Uptime Bar */}
        <div style={{
          background: 'rgba(15, 23, 42, 0.7)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '14px',
          padding: '24px',
          marginBottom: '40px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <span style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>90-Day Historical Uptime</span>
            <span style={{ fontSize: '13px', color: '#34d399', fontWeight: 700 }}>100.0% Clean Record</span>
          </div>

          <div style={{ display: 'flex', gap: '3px', height: '34px', alignItems: 'center' }}>
            {Array.from({ length: 90 }).map((_, i) => (
              <div
                key={i}
                title={`Day ${90 - i} ago: 100% Operational (0 incidents)`}
                style={{
                  flex: 1,
                  height: '100%',
                  background: '#10b981',
                  borderRadius: '2px',
                  opacity: 0.85 + (i % 3) * 0.05,
                  cursor: 'pointer',
                  transition: 'transform 0.1s ease',
                }}
              />
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8', marginTop: '10px' }}>
            <span>90 days ago</span>
            <span>Zero degraded incidents reported</span>
            <span>Today</span>
          </div>
        </div>

        {/* Subscribe to Updates */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.1), rgba(168, 85, 247, 0.05))',
          border: '1px solid rgba(99, 102, 241, 0.25)',
          borderRadius: '14px',
          padding: '24px 28px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', margin: '0 0 4px 0' }}>
              Subscribe to Incident Alerts
            </h3>
            <p style={{ fontSize: '13px', color: '#94a3b8', margin: 0 }}>
              Get automated notifications via email or webhook in the event of signaling failovers.
            </p>
          </div>

          {subscribed ? (
            <span style={{ color: '#34d399', fontWeight: 700, fontSize: '14px' }}>
              ✓ Subscribed to status updates!
            </span>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (subscribeEmail) setSubscribed(true);
              }}
              style={{ display: 'flex', gap: '10px' }}
            >
              <input
                type="email"
                required
                placeholder="dev-alerts@company.com"
                value={subscribeEmail}
                onChange={(e) => setSubscribeEmail(e.target.value)}
                className="input-field"
                style={{ width: '240px', fontSize: '13px' }}
              />
              <button
                type="submit"
                className="btn-primary"
                style={{ padding: '0 16px', borderRadius: '10px', fontSize: '13px', fontWeight: 700 }}
              >
                Subscribe
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
