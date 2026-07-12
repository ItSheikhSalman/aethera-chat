'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { generateRoomCode } from '@/lib/utils';
import {
  AetheraLogo,
  LockIcon,
  ChatIcon,
  VideoIcon,
  MicIcon,
  ClipIcon,
  ReportIcon,
  UsersIcon
} from './Icons';

export default function LandingPage() {
  const router = useRouter();
  const canvasRef = useRef(null);

  // Particle animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    let animId;
    let particles = [];

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }

    resize();
    window.addEventListener('resize', resize);

    // Create particles
    for (let i = 0; i < 65; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        size: Math.random() * 2 + 0.5,
        opacity: Math.random() * 0.3 + 0.1,
      });
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particles.forEach((p, i) => {
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(108, 92, 231, ${p.opacity})`;
        ctx.fill();

        // Draw connections
        for (let j = i + 1; j < particles.length; j++) {
          const dx = p.x - particles[j].x;
          const dy = p.y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 160) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = `rgba(108, 92, 231, ${0.07 * (1 - dist / 160)})`;
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        }
      });

      animId = requestAnimationFrame(draw);
    }

    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleCreateRoom = () => {
    const code = generateRoomCode();
    router.push(`/chat?action=create&room=${code}`);
  };

  const handleJoinRoom = () => {
    router.push('/chat?action=join');
  };

  return (
    <div className="landing-page">
      <canvas ref={canvasRef} className="particles-canvas" />

      {/* Navigation */}
      <nav className="nav">
        <div className="nav-logo">
          <div className="logo-icon">
            <AetheraLogo size={18} />
          </div>
          <span className="logo-text">Aethera</span>
        </div>
        <div className="nav-links">
          <a href="#features">Features</a>
          <a href="#security">Security</a>
          <button className="btn btn-primary btn-sm" onClick={handleCreateRoom}>
            Start Chatting
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="hero">
        <div className="hero-badge">
          <span className="pulse-dot" />
          <LockIcon size={12} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
          End-to-End Encrypted
        </div>

        <h1>
          Private Conversations,
          <br />
          <span className="gradient-text">Zero Compromises</span>
        </h1>

        <p className="hero-subtitle">
          Fully encrypted peer-to-peer chat with video calls, file sharing, and
          audio calls. No database, no third-party services — your data never
          touches a server.
        </p>

        <div className="hero-actions">
          <button className="btn btn-primary btn-lg" onClick={handleCreateRoom} id="create-room-btn">
            <VideoIcon size={18} /> Create Room
          </button>
          <button className="btn btn-secondary btn-lg" onClick={handleJoinRoom} id="join-room-btn">
            <UsersIcon size={18} /> Join Room
          </button>
        </div>
      </section>

      {/* Stats */}
      <div className="stats-bar">
        <div className="stat-item">
          <div className="stat-value">256-bit</div>
          <div className="stat-label">AES-GCM Encryption</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">P2P</div>
          <div className="stat-label">Direct Connection</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">0</div>
          <div className="stat-label">Data Stored on Server</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">100%</div>
          <div className="stat-label">Free & Open</div>
        </div>
      </div>

      {/* Features */}
      <section className="features-section" id="features">
        <div className="section-label">Features</div>
        <h2 className="section-title">Everything You Need, Nothing You Don&apos;t</h2>

        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon">
              <ChatIcon size={24} />
            </div>
            <h3>Live Chat</h3>
            <p>
              Real-time encrypted messaging with typing indicators, read receipts,
              emoji support, and reply threads.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <VideoIcon size={24} />
            </div>
            <h3>Video Calls</h3>
            <p>
              Crystal-clear P2P video calls with camera toggle, microphone control,
              and screen sharing capabilities.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <MicIcon size={24} />
            </div>
            <h3>Audio Calls</h3>
            <p>
              High-quality P2P audio calls with animated visualizer and
              mute/speaker controls.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <ClipIcon size={24} />
            </div>
            <h3>File Sharing</h3>
            <p>
              Share images, videos, and documents directly peer-to-peer with
              progress tracking and inline previews.
            </p>
          </div>

          <div className="feature-card" id="security">
            <div className="feature-icon">
              <LockIcon size={24} />
            </div>
            <h3>E2E Encryption</h3>
            <p>
              ECDH key exchange with AES-256-GCM encryption. Every message gets a
              unique IV. Zero-knowledge architecture.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">
              <ReportIcon size={24} />
            </div>
            <h3>Chat Reports</h3>
            <p>
              Export your conversations as professional HTML or PDF reports with
              timestamps, usernames, and media.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="footer">
        <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          <AetheraLogo size={14} /> Aethera Chat — Your conversations, your control. No servers, no
          tracking, no compromises.
        </p>
        <div className="footer-links">
          <a href="#features">Features</a>
          <a href="#security">Security</a>
        </div>
      </footer>
    </div>
  );
}
