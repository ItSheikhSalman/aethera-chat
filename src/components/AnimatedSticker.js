'use client';

import React from 'react';
import TeamSticker from './TeamSticker';

/**
 * AnimatedSticker
 * High-performance vector animated stickers inspired by Telegram.
 * 100% vector SVG + GPU-accelerated CSS animations.
 * Instant load, zero external network dependency, ultra crisp at any resolution.
 */
export default function AnimatedSticker({ id, size = 100, className = '' }) {
  if (id?.startsWith('work_')) return <TeamSticker id={id} size={size}/>;
  const containerStyle = {
    width: size,
    height: size,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    userSelect: 'none',
  };

  switch (id) {
    // -------------------------------------------------------------
    // BONGO CAT
    // -------------------------------------------------------------
    case 'bongo_cat':
      return (
        <div style={containerStyle} className={`animated-sticker stk-bongo-cat ${className}`}>
          <svg viewBox="0 0 120 100" width={size} height={size * 0.83}>
            <defs>
              <linearGradient id="catTable" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#78350f" />
                <stop offset="100%" stopColor="#451a03" />
              </linearGradient>
              <linearGradient id="bongoDrum" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes leftPawTap {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-16px) rotate(-6deg); }
              }
              @keyframes rightPawTap {
                0%, 100% { transform: translateY(-16px) rotate(6deg); }
                50% { transform: translateY(0); }
              }
              @keyframes catHeadBob {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(3px); }
              }
              @keyframes catEarWiggle {
                0%, 100% { transform: rotate(0deg); }
                50% { transform: rotate(-4deg); }
              }
              .cat-head-group { animation: catHeadBob 0.3s infinite ease-in-out; transform-origin: center bottom; }
              .cat-left-paw { animation: leftPawTap 0.28s infinite cubic-bezier(0.4, 0, 0.2, 1); transform-origin: 30px 45px; }
              .cat-right-paw { animation: rightPawTap 0.28s infinite cubic-bezier(0.4, 0, 0.2, 1); transform-origin: 90px 45px; }
            `}</style>
            {/* Table */}
            <rect x="10" y="68" width="100" height="26" rx="6" fill="url(#catTable)" />
            {/* Drums */}
            <ellipse cx="40" cy="68" rx="16" ry="7" fill="url(#bongoDrum)" stroke="#78350f" strokeWidth="2" />
            <ellipse cx="80" cy="68" rx="16" ry="7" fill="url(#bongoDrum)" stroke="#78350f" strokeWidth="2" />
            {/* Cat Body & Head */}
            <g className="cat-head-group">
              {/* Ears */}
              <polygon points="34,26 22,8 44,16" fill="#f8fafc" stroke="#334155" strokeWidth="2.5" strokeLinejoin="round" />
              <polygon points="33,23 26,12 40,17" fill="#f43f5e" />
              <polygon points="86,26 98,8 76,16" fill="#f8fafc" stroke="#334155" strokeWidth="2.5" strokeLinejoin="round" />
              <polygon points="87,23 94,12 80,17" fill="#f43f5e" />
              {/* Head */}
              <ellipse cx="60" cy="40" rx="36" ry="28" fill="#f8fafc" stroke="#334155" strokeWidth="2.5" />
              {/* Cheeks */}
              <circle cx="36" cy="44" r="5" fill="#fda4af" opacity="0.6" />
              <circle cx="84" cy="44" r="5" fill="#fda4af" opacity="0.6" />
              {/* Closed Happy Eyes */}
              <path d="M42 36 Q47 31 52 36" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
              <path d="M68 36 Q73 31 78 36" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
              {/* Nose & Mouth */}
              <path d="M57 44 Q60 48 63 44" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M55 46 Q60 52 65 46" fill="none" stroke="#f43f5e" strokeWidth="2" strokeLinecap="round" />
            </g>
            {/* Left Paw */}
            <g className="cat-left-paw">
              <ellipse cx="40" cy="62" rx="9" ry="7" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
            </g>
            {/* Right Paw */}
            <g className="cat-right-paw">
              <ellipse cx="80" cy="62" rx="9" ry="7" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PEPE CHILL (COFFEE)
    // -------------------------------------------------------------
    case 'pepe_chill':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pepe-chill ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes steamRise1 {
                0% { opacity: 0; transform: translateY(0) scaleX(1); }
                50% { opacity: 0.8; transform: translateY(-12px) scaleX(1.3); }
                100% { opacity: 0; transform: translateY(-24px) scaleX(0.8); }
              }
              @keyframes steamRise2 {
                0% { opacity: 0; transform: translateY(0) scaleX(0.8); }
                50% { opacity: 0.9; transform: translateY(-15px) scaleX(1.4); }
                100% { opacity: 0; transform: translateY(-28px) scaleX(1); }
              }
              @keyframes pepeBreathe {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-3px); }
              }
              @keyframes pepeBlink {
                0%, 94%, 100% { transform: scaleY(1); }
                97% { transform: scaleY(0.1); }
              }
              .pepe-breathe { animation: pepeBreathe 2.4s infinite ease-in-out; }
              .pepe-eye { animation: pepeBlink 3.8s infinite; transform-origin: center; }
              .steam-1 { animation: steamRise1 1.8s infinite linear; }
              .steam-2 { animation: steamRise2 2.1s infinite linear 0.6s; }
            `}</style>
            <g className="pepe-breathe">
              {/* Cozy Hoodie */}
              <path d="M25 90 Q60 70 95 90 L95 115 L25 115 Z" fill="#2563eb" stroke="#1d4ed8" strokeWidth="2" />
              {/* Pepe Head */}
              <ellipse cx="60" cy="56" rx="38" ry="32" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
              {/* Frog Cheeks */}
              <ellipse cx="32" cy="62" rx="10" ry="14" fill="#22c55e" />
              <ellipse cx="88" cy="62" rx="10" ry="14" fill="#22c55e" />
              {/* Left Eye */}
              <ellipse cx="42" cy="34" rx="14" ry="12" fill="#fff" stroke="#15803d" strokeWidth="2.5" />
              <ellipse className="pepe-eye" cx="44" cy="35" rx="5" ry="5" fill="#1e293b" />
              {/* Right Eye */}
              <ellipse cx="78" cy="34" rx="14" ry="12" fill="#fff" stroke="#15803d" strokeWidth="2.5" />
              <ellipse className="pepe-eye" cx="76" cy="35" rx="5" ry="5" fill="#1e293b" />
              {/* Relaxed Smile Lips */}
              <path d="M34 68 Q60 84 86 68" fill="#ef4444" stroke="#b91c1c" strokeWidth="2.5" />
              <path d="M36 68 Q60 74 84 68" fill="none" stroke="#15803d" strokeWidth="2" />
            </g>
            {/* Coffee Cup */}
            <g transform="translate(68, 70)">
              <rect x="0" y="8" width="30" height="28" rx="5" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
              <path d="M30 14 C36 14 36 24 30 24" fill="none" stroke="#64748b" strokeWidth="2.5" />
              <ellipse cx="15" cy="8" rx="14" ry="4" fill="#78350f" />
              {/* Animated Steam */}
              <path className="steam-1" d="M10 4 Q8 -4 12 -12" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
              <path className="steam-2" d="M20 4 Q24 -6 18 -16" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PEPE RAVE / PARTY
    // -------------------------------------------------------------
    case 'pepe_rave':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pepe-rave ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes raveHeadBob {
                0%, 100% { transform: translateY(0) rotate(-4deg); }
                50% { transform: translateY(-8px) rotate(4deg); }
              }
              @keyframes neonGlasses {
                0% { fill: #06b6d4; stroke: #38bdf8; filter: drop-shadow(0 0 6px #06b6d4); }
                50% { fill: #ec4899; stroke: #f472b6; filter: drop-shadow(0 0 8px #ec4899); }
                100% { fill: #06b6d4; stroke: #38bdf8; filter: drop-shadow(0 0 6px #06b6d4); }
              }
              @keyframes confettiSparkle {
                0%, 100% { opacity: 0.3; transform: scale(0.8); }
                50% { opacity: 1; transform: scale(1.3); }
              }
              .rave-group { animation: raveHeadBob 0.38s infinite ease-in-out; transform-origin: 60px 100px; }
              .neon-shades { animation: neonGlasses 1.2s infinite ease-in-out; }
              .spark-1 { animation: confettiSparkle 0.6s infinite ease-in-out; }
              .spark-2 { animation: confettiSparkle 0.7s infinite ease-in-out 0.2s; }
            `}</style>
            {/* Background Party Sparks */}
            <circle className="spark-1" cx="20" cy="24" r="4" fill="#facc15" />
            <polygon className="spark-2" points="100,20 104,28 96,28" fill="#ec4899" />
            <circle className="spark-1" cx="106" cy="70" r="3" fill="#a855f7" />
            <polygon className="spark-2" points="16,74 22,76 18,82" fill="#06b6d4" />
            {/* Rave Pepe */}
            <g className="rave-group">
              <path d="M25 88 Q60 68 95 88 L95 116 L25 116 Z" fill="#8b5cf6" stroke="#6d28d9" strokeWidth="2" />
              <ellipse cx="60" cy="56" rx="38" ry="32" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
              <ellipse cx="32" cy="62" rx="10" ry="14" fill="#22c55e" />
              <ellipse cx="88" cy="62" rx="10" ry="14" fill="#22c55e" />
              {/* Big Rave Sunglasses */}
              <g>
                <polygon className="neon-shades" points="26,30 56,30 52,48 30,48" strokeWidth="2" />
                <polygon className="neon-shades" points="64,30 94,30 90,48 68,48" strokeWidth="2" />
                <line x1="56" y1="38" x2="64" y2="38" stroke="#1e293b" strokeWidth="3" />
                {/* Neon Lens Reflection lines */}
                <line x1="32" y1="36" x2="48" y2="44" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
                <line x1="70" y1="36" x2="86" y2="44" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
              </g>
              {/* Big Grin */}
              <path d="M34 68 Q60 90 86 68" fill="#ef4444" stroke="#b91c1c" strokeWidth="2.5" />
              <path d="M38 70 Q60 76 82 70" fill="none" stroke="#fff" strokeWidth="3" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PEPE SMUG
    // -------------------------------------------------------------
    case 'pepe_smug':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pepe-smug ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes smugNod {
                0%, 100% { transform: translateY(0) rotate(0deg); }
                50% { transform: translateY(-4px) rotate(2deg); }
              }
              @keyframes toothGlint {
                0%, 70% { opacity: 0; transform: scale(0) rotate(0); }
                80% { opacity: 1; transform: scale(1.4) rotate(45deg); }
                95%, 100% { opacity: 0; transform: scale(0) rotate(90deg); }
              }
              .smug-group { animation: smugNod 1.6s infinite ease-in-out; transform-origin: 60px 100px; }
              .tooth-glint { animation: toothGlint 2.2s infinite ease-in-out; transform-origin: 78px 66px; }
            `}</style>
            <g className="smug-group">
              <path d="M25 88 Q60 68 95 88 L95 116 L25 116 Z" fill="#334155" stroke="#1e293b" strokeWidth="2" />
              <ellipse cx="60" cy="56" rx="38" ry="32" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
              {/* Half-lidded Smug Eyes */}
              <ellipse cx="42" cy="36" rx="14" ry="12" fill="#fff" stroke="#15803d" strokeWidth="2.5" />
              <ellipse cx="43" cy="38" rx="4" ry="4" fill="#0f172a" />
              <path d="M28 32 Q42 38 56 32" fill="#4ade80" stroke="#15803d" strokeWidth="2" />
              <ellipse cx="78" cy="36" rx="14" ry="12" fill="#fff" stroke="#15803d" strokeWidth="2.5" />
              <ellipse cx="77" cy="38" rx="4" ry="4" fill="#0f172a" />
              <path d="M64 30 Q78 36 92 30" fill="#4ade80" stroke="#15803d" strokeWidth="2" />
              {/* Smug Asymmetrical Smile */}
              <path d="M38 72 Q60 74 84 62" fill="none" stroke="#15803d" strokeWidth="3" strokeLinecap="round" />
              <path d="M66 66 Q76 72 84 62" fill="#ef4444" stroke="#b91c1c" strokeWidth="2" />
              {/* Gold Tooth */}
              <rect x="74" y="63" width="5" height="5" rx="1" fill="#facc15" stroke="#b45309" strokeWidth="1" />
              {/* Star Glint on Tooth */}
              <g className="tooth-glint">
                <path d="M78 60 L80 66 L86 66 L81 70 L83 76 L78 72 L73 76 L75 70 L70 66 L76 66 Z" fill="#fef08a" />
              </g>
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PEPE CRYING (WATERFALL TEARS)
    // -------------------------------------------------------------
    case 'pepe_crying':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pepe-crying ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes tearDrop1 {
                0% { opacity: 0; transform: translateY(0) scaleY(0.6); }
                40% { opacity: 1; transform: translateY(16px) scaleY(1.2); }
                100% { opacity: 0; transform: translateY(38px) scaleY(1.6); }
              }
              @keyframes tearDrop2 {
                0% { opacity: 0; transform: translateY(0) scaleY(0.6); }
                40% { opacity: 1; transform: translateY(18px) scaleY(1.3); }
                100% { opacity: 0; transform: translateY(40px) scaleY(1.7); }
              }
              @keyframes pepeQuiver {
                0%, 100% { transform: translateY(0); }
                25% { transform: translateY(1.5px) rotate(-0.5deg); }
                75% { transform: translateY(-1.5px) rotate(0.5deg); }
              }
              .pepe-quiver { animation: pepeQuiver 0.22s infinite ease-in-out; }
              .tear-stream-left { animation: tearDrop1 0.7s infinite linear; }
              .tear-stream-right { animation: tearDrop2 0.7s infinite linear 0.35s; }
            `}</style>
            <g className="pepe-quiver">
              <path d="M25 88 Q60 68 95 88 L95 116 L25 116 Z" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
              <ellipse cx="60" cy="56" rx="38" ry="32" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
              {/* Huge sad watery eyes */}
              <ellipse cx="42" cy="38" rx="15" ry="14" fill="#67e8f9" stroke="#15803d" strokeWidth="2.5" />
              <circle cx="44" cy="36" r="6" fill="#0f172a" />
              <circle cx="40" cy="33" r="3" fill="#fff" />
              <ellipse cx="78" cy="38" rx="15" ry="14" fill="#67e8f9" stroke="#15803d" strokeWidth="2.5" />
              <circle cx="76" cy="36" r="6" fill="#0f172a" />
              <circle cx="80" cy="33" r="3" fill="#fff" />
              {/* Quivering sad mouth */}
              <path d="M36 78 Q60 64 84 78" fill="#ef4444" stroke="#b91c1c" strokeWidth="2.5" />
              {/* Tears streaming down */}
              <g className="tear-stream-left">
                <path d="M38 52 C34 65 30 75 36 88 C40 78 44 65 40 52 Z" fill="#38bdf8" opacity="0.85" />
              </g>
              <g className="tear-stream-right">
                <path d="M82 52 C86 65 90 75 84 88 C80 78 76 65 80 52 Z" fill="#38bdf8" opacity="0.85" />
              </g>
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PEPE HACKER (MATRIX)
    // -------------------------------------------------------------
    case 'pepe_hacker':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pepe-hacker ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes matrixScroll {
                0% { stroke-dashoffset: 0; }
                100% { stroke-dashoffset: 40; }
              }
              @keyframes typingHands {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-4px); }
              }
              .matrix-rain { stroke-dasharray: 4, 8; animation: matrixScroll 0.8s infinite linear; }
              .pepe-hands { animation: typingHands 0.18s infinite ease-in-out; }
            `}</style>
            {/* Matrix Rain in Background */}
            <line className="matrix-rain" x1="20" y1="0" x2="20" y2="80" stroke="#22c55e" strokeWidth="2" opacity="0.6" />
            <line className="matrix-rain" x1="45" y1="0" x2="45" y2="80" stroke="#22c55e" strokeWidth="2" opacity="0.8" />
            <line className="matrix-rain" x1="75" y1="0" x2="75" y2="80" stroke="#22c55e" strokeWidth="2" opacity="0.7" />
            <line className="matrix-rain" x1="100" y1="0" x2="100" y2="80" stroke="#22c55e" strokeWidth="2" opacity="0.5" />
            {/* Hacker Hoodie */}
            <path d="M15 95 Q60 55 105 95 L105 120 L15 120 Z" fill="#020617" stroke="#22c55e" strokeWidth="2" />
            <ellipse cx="60" cy="62" rx="34" ry="28" fill="#4ade80" stroke="#15803d" strokeWidth="2" />
            {/* Green Terminal Glow on Face */}
            <ellipse cx="60" cy="62" rx="30" ry="24" fill="#15803d" opacity="0.25" />
            {/* Focused Eyes with Matrix Reflection */}
            <ellipse cx="44" cy="48" rx="12" ry="9" fill="#000" stroke="#22c55e" strokeWidth="2" />
            <rect x="38" y="44" width="12" height="2" fill="#22c55e" />
            <rect x="40" y="48" width="8" height="2" fill="#22c55e" />
            <ellipse cx="76" cy="48" rx="12" ry="9" fill="#000" stroke="#22c55e" strokeWidth="2" />
            <rect x="70" y="44" width="12" height="2" fill="#22c55e" />
            <rect x="72" y="48" width="8" height="2" fill="#22c55e" />
            {/* Determined smirk */}
            <path d="M42 74 Q60 82 78 72" fill="none" stroke="#15803d" strokeWidth="2.5" />
            {/* Laptop Keyboard & Hands */}
            <rect x="25" y="98" width="70" height="14" rx="3" fill="#0f172a" stroke="#22c55e" strokeWidth="2" />
            <g className="pepe-hands">
              <ellipse cx="44" cy="94" rx="8" ry="5" fill="#4ade80" stroke="#15803d" strokeWidth="1.5" />
              <ellipse cx="76" cy="94" rx="8" ry="5" fill="#4ade80" stroke="#15803d" strokeWidth="1.5" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PEPE LOVE (HEART)
    // -------------------------------------------------------------
    case 'pepe_love':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pepe-love ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes heartBounceScale {
                0%, 100% { transform: scale(1); }
                50% { transform: scale(1.22); filter: drop-shadow(0 0 10px #f43f5e); }
              }
              @keyframes floatLoveMini {
                0% { opacity: 0; transform: translateY(0) scale(0.6); }
                50% { opacity: 1; transform: translateY(-16px) scale(1); }
                100% { opacity: 0; transform: translateY(-32px) scale(0.8); }
              }
              .pepe-big-heart { animation: heartBounceScale 0.85s infinite ease-in-out; transform-origin: 60px 85px; }
              .mini-heart-1 { animation: floatLoveMini 1.6s infinite linear; }
              .mini-heart-2 { animation: floatLoveMini 1.6s infinite linear 0.8s; }
            `}</style>
            <path d="M25 88 Q60 68 95 88 L95 116 L25 116 Z" fill="#ec4899" opacity="0.3" />
            <ellipse cx="60" cy="50" rx="36" ry="30" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
            {/* Blushing cheeks */}
            <circle cx="34" cy="56" r="7" fill="#f43f5e" opacity="0.6" />
            <circle cx="86" cy="56" r="7" fill="#f43f5e" opacity="0.6" />
            {/* Heart Eyes */}
            <path d="M34 36 C34 30 42 30 44 36 C46 30 54 30 54 36 C54 44 44 48 44 48 C44 48 34 44 34 36 Z" fill="#e11d48" />
            <path d="M66 36 C66 30 74 30 76 36 C78 30 86 30 86 36 C86 44 76 48 76 48 C76 48 66 44 66 36 Z" fill="#e11d48" />
            {/* Kissy Smile */}
            <path d="M54 62 Q60 66 66 62" fill="none" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
            {/* Big Heart in Hands */}
            <g className="pepe-big-heart">
              <path d="M40 76 C40 64 56 64 60 74 C64 64 80 64 80 76 C80 92 60 102 60 102 C60 102 40 92 40 76 Z" fill="#e11d48" stroke="#9f1239" strokeWidth="2" />
            </g>
            {/* Floating Mini Hearts */}
            <path className="mini-heart-1" d="M20 30 C20 26 26 26 28 30 C30 26 36 26 36 30 C36 36 28 40 28 40 C28 40 20 36 20 30 Z" fill="#fb7185" />
            <path className="mini-heart-2" d="M88 24 C88 20 94 20 96 24 C98 20 104 20 104 24 C104 30 96 34 96 34 C96 34 88 30 88 24 Z" fill="#f43f5e" />
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // ROCKET TO THE MOON
    // -------------------------------------------------------------
    case 'rocket_moon':
      return (
        <div style={containerStyle} className={`animated-sticker stk-rocket-moon ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <defs>
              <linearGradient id="rocketBody" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="60%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>
              <linearGradient id="flameGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="40%" stopColor="#f97316" />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes rocketVibrate {
                0%, 100% { transform: translate(0, 0) rotate(0deg); }
                25% { transform: translate(-1.5px, 1.5px) rotate(-1deg); }
                75% { transform: translate(1.5px, -1px) rotate(1deg); }
              }
              @keyframes flameBlast {
                0%, 100% { transform: scaleY(1) scaleX(1); }
                50% { transform: scaleY(1.4) scaleX(0.9); }
              }
              @keyframes starsPass {
                0% { transform: translateY(-20px); opacity: 0; }
                50% { opacity: 1; }
                100% { transform: translateY(40px); opacity: 0; }
              }
              .rocket-ship { animation: rocketVibrate 0.15s infinite linear; transform-origin: center; }
              .thruster-flame { animation: flameBlast 0.18s infinite ease-in-out; transform-origin: 60px 88px; }
              .star-fast { animation: starsPass 0.6s infinite linear; }
            `}</style>
            {/* Speed Stars */}
            <circle className="star-fast" cx="30" cy="30" r="2" fill="#fff" />
            <circle className="star-fast" cx="90" cy="40" r="2.5" fill="#facc15" style={{ animationDelay: '0.2s' }} />
            <circle className="star-fast" cx="20" cy="70" r="1.5" fill="#38bdf8" style={{ animationDelay: '0.4s' }} />
            {/* Thruster Flames */}
            <g className="thruster-flame">
              <polygon points="50,88 70,88 60,118" fill="url(#flameGrad)" />
              <polygon points="54,88 66,88 60,106" fill="#fff" />
            </g>
            {/* Rocket Body */}
            <g className="rocket-ship">
              {/* Fins */}
              <polygon points="44,72 26,88 44,84" fill="#ef4444" />
              <polygon points="76,72 94,88 76,84" fill="#ef4444" />
              {/* Fuselage */}
              <path d="M60 12 C46 36 44 68 44 86 L76 86 C76 68 74 36 60 12 Z" fill="url(#rocketBody)" stroke="#475569" strokeWidth="1.5" />
              {/* Red Nose Cone */}
              <path d="M60 12 C52 26 48 36 48 40 L72 40 C72 36 68 26 60 12 Z" fill="#ef4444" />
              {/* Porthole Window */}
              <circle cx="60" cy="52" r="10" fill="#38bdf8" stroke="#0284c7" strokeWidth="2.5" />
              <circle cx="58" cy="50" r="3" fill="#fff" opacity="0.9" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // FIRE STORM
    // -------------------------------------------------------------
    case 'fire_storm':
      return (
        <div style={containerStyle} className={`animated-sticker stk-fire-storm ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <defs>
              <linearGradient id="outerFlame" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#dc2626" />
                <stop offset="60%" stopColor="#ea580c" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
              <linearGradient id="innerFlame" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#f97316" />
                <stop offset="80%" stopColor="#fef08a" />
                <stop offset="100%" stopColor="#ffffff" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes flameWiggle1 {
                0%, 100% { transform: scale(1) skewX(0deg); }
                33% { transform: scale(1.05, 0.95) skewX(-4deg); }
                66% { transform: scale(0.96, 1.06) skewX(4deg); }
              }
              @keyframes flameWiggle2 {
                0%, 100% { transform: scale(1) skewX(0deg); }
                50% { transform: scale(1.1, 0.9) skewX(6deg); }
              }
              @keyframes sparkFly {
                0% { opacity: 0; transform: translateY(0) scale(0.5); }
                40% { opacity: 1; }
                100% { opacity: 0; transform: translateY(-40px) scale(1.2); }
              }
              .flame-layer-1 { animation: flameWiggle1 0.45s infinite ease-in-out; transform-origin: 60px 105px; }
              .flame-layer-2 { animation: flameWiggle2 0.35s infinite ease-in-out; transform-origin: 60px 105px; }
              .spark-rise-1 { animation: sparkFly 0.9s infinite linear; }
              .spark-rise-2 { animation: sparkFly 0.7s infinite linear 0.3s; }
            `}</style>
            {/* Sparks */}
            <circle className="spark-rise-1" cx="42" cy="50" r="3" fill="#facc15" />
            <circle className="spark-rise-2" cx="78" cy="40" r="2.5" fill="#f97316" />
            <circle className="spark-rise-1" cx="60" cy="25" r="2" fill="#fff" />
            {/* Outer Flame */}
            <path className="flame-layer-1" d="M60 10 C65 30 80 40 85 55 C92 70 88 95 75 105 C60 115 35 110 30 95 C25 80 35 65 42 55 C46 48 48 30 60 10 Z" fill="url(#outerFlame)" />
            {/* Inner Core Flame */}
            <path className="flame-layer-2" d="M60 40 C65 52 75 60 76 74 C78 88 68 100 60 102 C52 100 44 88 46 74 C47 62 55 52 60 40 Z" fill="url(#innerFlame)" />
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // 100 ON FIRE
    // -------------------------------------------------------------
    case 'hundred_fire':
      return (
        <div style={containerStyle} className={`animated-sticker stk-hundred-fire ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes hundredPulse {
                0%, 100% { transform: scale(1); filter: drop-shadow(0 0 4px #ef4444); }
                50% { transform: scale(1.08); filter: drop-shadow(0 0 14px #f59e0b); }
              }
              @keyframes flamesDancing {
                0%, 100% { transform: scaleY(1); }
                50% { transform: scaleY(1.3); }
              }
              .hundred-group { animation: hundredPulse 0.6s infinite ease-in-out; transform-origin: center; }
              .flame-sparkle { animation: flamesDancing 0.3s infinite ease-in-out; transform-origin: bottom; }
            `}</style>
            <g className="flame-sparkle" opacity="0.8">
              <polygon points="30,50 35,32 40,50" fill="#f59e0b" />
              <polygon points="60,40 66,20 72,40" fill="#ef4444" />
              <polygon points="85,46 92,26 98,46" fill="#f97316" />
            </g>
            <g className="hundred-group">
              <text x="60" y="76" fontSize="56" fontWeight="900" fontFamily="sans-serif" fill="#ef4444" stroke="#991b1b" strokeWidth="2" textAnchor="middle" letterSpacing="-2">
                100
              </text>
              {/* Double underline */}
              <line x1="20" y1="88" x2="100" y2="88" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
              <line x1="22" y1="97" x2="98" y2="97" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // VIBING DOGE
    // -------------------------------------------------------------
    case 'doge_vibe':
      return (
        <div style={containerStyle} className={`animated-sticker stk-doge-vibe ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes dogeHeadBob {
                0%, 100% { transform: translateY(0) rotate(-5deg); }
                50% { transform: translateY(-6px) rotate(5deg); }
              }
              @keyframes dogeGlassesGlint {
                0%, 100% { opacity: 0.6; }
                50% { opacity: 1; }
              }
              .doge-group { animation: dogeHeadBob 0.45s infinite ease-in-out; transform-origin: 60px 100px; }
              .doge-glint { animation: dogeGlassesGlint 0.9s infinite ease-in-out; }
            `}</style>
            <g className="doge-group">
              {/* Gold Chain */}
              <path d="M30 90 Q60 115 90 90" fill="none" stroke="#facc15" strokeWidth="7" strokeDasharray="6 4" strokeLinecap="round" />
              <circle cx="60" cy="104" r="8" fill="#eab308" stroke="#a16207" strokeWidth="1.5" />
              <text x="60" y="108" fontSize="9" fontWeight="bold" textAnchor="middle" fill="#713f12">Ð</text>
              {/* Shiba Head */}
              <ellipse cx="60" cy="56" rx="38" ry="32" fill="#f59e0b" stroke="#b45309" strokeWidth="2.5" />
              {/* Shiba Ears */}
              <polygon points="26,35 20,8 45,22" fill="#f59e0b" stroke="#b45309" strokeWidth="2.5" strokeLinejoin="round" />
              <polygon points="26,30 24,14 40,24" fill="#fde68a" />
              <polygon points="94,35 100,8 75,22" fill="#f59e0b" stroke="#b45309" strokeWidth="2.5" strokeLinejoin="round" />
              <polygon points="94,30 96,14 80,24" fill="#fde68a" />
              {/* White muzzle cheeks */}
              <ellipse cx="60" cy="66" rx="20" ry="16" fill="#fef3c7" />
              <ellipse cx="34" cy="64" rx="10" ry="12" fill="#fef3c7" />
              <ellipse cx="86" cy="64" rx="10" ry="12" fill="#fef3c7" />
              {/* Black Nose & Smile */}
              <ellipse cx="60" cy="62" rx="6" ry="4" fill="#1e293b" />
              <path d="M54 68 Q60 74 66 68" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
              {/* Cool Thug Life Sunglasses */}
              <rect x="26" y="42" width="30" height="14" fill="#0f172a" rx="2" />
              <rect x="64" y="42" width="30" height="14" fill="#0f172a" rx="2" />
              <line x1="56" y1="46" x2="64" y2="46" stroke="#0f172a" strokeWidth="3" />
              <polygon className="doge-glint" points="30,44 42,44 34,54 28,54" fill="#fff" />
              <polygon className="doge-glint" points="68,44 80,44 72,54 66,54" fill="#fff" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // ZEN CAPYBARA
    // -------------------------------------------------------------
    case 'capybara_zen':
      return (
        <div style={containerStyle} className={`animated-sticker stk-capybara ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes orangeBob {
                0%, 100% { transform: translateY(0) rotate(0deg); }
                50% { transform: translateY(-4px) rotate(6deg); }
              }
              @keyframes waterRipples {
                0% { transform: scaleX(0.9); opacity: 0.4; }
                50% { transform: scaleX(1.1); opacity: 0.9; }
                100% { transform: scaleX(0.9); opacity: 0.4; }
              }
              .zen-orange { animation: orangeBob 1.2s infinite ease-in-out; transform-origin: 60px 24px; }
              .water-ripple { animation: waterRipples 2s infinite ease-in-out; transform-origin: center; }
            `}</style>
            {/* Water Bath */}
            <rect x="10" y="85" width="100" height="30" rx="8" fill="#0284c7" opacity="0.75" />
            <ellipse className="water-ripple" cx="60" cy="85" rx="45" ry="6" fill="#38bdf8" />
            {/* Capybara Head */}
            <rect x="34" y="32" width="52" height="54" rx="20" fill="#a16207" stroke="#78350f" strokeWidth="2.5" />
            {/* Ears */}
            <circle cx="34" cy="38" r="7" fill="#78350f" />
            <circle cx="86" cy="38" r="7" fill="#78350f" />
            {/* Snout */}
            <rect x="42" y="58" width="36" height="26" rx="10" fill="#78350f" />
            {/* Closed zen eyes */}
            <line x1="38" y1="48" x2="48" y2="48" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
            <line x1="72" y1="48" x2="82" y2="48" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
            {/* Nostrils */}
            <ellipse cx="54" cy="72" rx="2.5" ry="3" fill="#0f172a" />
            <ellipse cx="66" cy="72" rx="2.5" ry="3" fill="#0f172a" />
            {/* Bouncing Orange on Head */}
            <g className="zen-orange">
              <circle cx="60" cy="22" r="10" fill="#ea580c" stroke="#c2410c" strokeWidth="1.5" />
              <path d="M60 12 Q64 8 66 10" fill="none" stroke="#15803d" strokeWidth="2" strokeLinecap="round" />
              <ellipse cx="65" cy="11" rx="3" ry="1.5" fill="#22c55e" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // TELEGRAM DUCK
    // -------------------------------------------------------------
    case 'telegram_duck':
      return (
        <div style={containerStyle} className={`animated-sticker stk-duck ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes duckWaddle {
                0%, 100% { transform: rotate(-4deg); }
                50% { transform: rotate(4deg); }
              }
              @keyframes wingFlap {
                0%, 100% { transform: rotate(0deg); }
                50% { transform: rotate(-16deg); }
              }
              .duck-waddle { animation: duckWaddle 0.5s infinite ease-in-out; transform-origin: 60px 105px; }
              .duck-wing { animation: wingFlap 0.4s infinite ease-in-out; transform-origin: 35px 65px; }
            `}</style>
            <g className="duck-waddle">
              {/* Sailor Hat */}
              <ellipse cx="58" cy="24" rx="22" ry="5" fill="#1e293b" />
              <path d="M44 24 L48 10 L68 10 L72 24 Z" fill="#f8fafc" stroke="#1e293b" strokeWidth="1.5" />
              <circle cx="58" cy="16" r="3" fill="#3b82f6" />
              {/* Body */}
              <ellipse cx="60" cy="74" rx="34" ry="26" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
              {/* Head */}
              <circle cx="58" cy="42" r="24" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
              {/* Winking Eye */}
              <circle cx="48" cy="38" r="4" fill="#0f172a" />
              <circle cx="47" cy="36" r="1.5" fill="#fff" />
              <path d="M66 40 Q72 36 78 40" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
              {/* Orange Bill */}
              <path d="M72 44 Q90 48 84 56 Q70 56 66 52 Z" fill="#f97316" stroke="#c2410c" strokeWidth="2" />
              {/* Animated Wing */}
              <g className="duck-wing">
                <ellipse cx="36" cy="72" rx="14" ry="10" fill="#eab308" stroke="#ca8a04" strokeWidth="2" />
              </g>
              {/* Feet */}
              <ellipse cx="48" cy="100" rx="8" ry="4" fill="#f97316" />
              <ellipse cx="72" cy="100" rx="8" ry="4" fill="#f97316" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // MIND BLOWN
    // -------------------------------------------------------------
    case 'mind_blown':
      return (
        <div style={containerStyle} className={`animated-sticker stk-mind-blown ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes cosmicSpin {
                0% { transform: rotate(0deg) scale(0.9); }
                50% { transform: rotate(180deg) scale(1.15); }
                100% { transform: rotate(360deg) scale(0.9); }
              }
              @keyframes headLidLift {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-10px) rotate(-6deg); }
              }
              .galaxy-cloud { animation: cosmicSpin 4s infinite linear; transform-origin: 60px 36px; }
              .head-lid { animation: headLidLift 0.6s infinite ease-in-out; transform-origin: 30px 45px; }
            `}</style>
            {/* Cosmic Explosion / Galaxy */}
            <g className="galaxy-cloud">
              <circle cx="60" cy="36" r="26" fill="url(#cosmicGrad)" opacity="0.8" />
              <path d="M40 20 Q60 50 80 20 Q50 60 40 20" fill="#a855f7" opacity="0.6" />
              <circle cx="48" cy="28" r="3" fill="#facc15" />
              <circle cx="74" cy="32" r="4" fill="#38bdf8" />
              <circle cx="62" cy="18" r="2.5" fill="#f43f5e" />
            </g>
            <defs>
              <radialGradient id="cosmicGrad">
                <stop offset="0%" stopColor="#ec4899" />
                <stop offset="50%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="transparent" />
              </radialGradient>
            </defs>
            {/* Face Bottom Half */}
            <path d="M30 52 C30 84 90 84 90 52 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
            {/* Shocked Eyes */}
            <circle cx="46" cy="60" r="8" fill="#fff" stroke="#ca8a04" strokeWidth="2" />
            <circle cx="46" cy="60" r="3" fill="#0f172a" />
            <circle cx="74" cy="60" r="8" fill="#fff" stroke="#ca8a04" strokeWidth="2" />
            <circle cx="74" cy="60" r="3" fill="#0f172a" />
            {/* Open Gasp Mouth */}
            <ellipse cx="60" cy="74" rx="8" ry="6" fill="#7f1d1d" />
            {/* Top of Head Lifting Off */}
            <g className="head-lid">
              <path d="M28 50 C28 32 92 32 92 50 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // HEART BEAT
    // -------------------------------------------------------------
    case 'heart_beat':
      return (
        <div style={containerStyle} className={`animated-sticker stk-heart-beat ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <defs>
              <linearGradient id="heartGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fb7185" />
                <stop offset="50%" stopColor="#f43f5e" />
                <stop offset="100%" stopColor="#be123c" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes pulseWave {
                0%, 100% { transform: scale(1); filter: drop-shadow(0 0 6px #f43f5e); }
                14% { transform: scale(1.22); filter: drop-shadow(0 0 18px #f43f5e); }
                28% { transform: scale(1.06); }
                42% { transform: scale(1.26); filter: drop-shadow(0 0 22px #e11d48); }
                70% { transform: scale(1); }
              }
              @keyframes ecgLine {
                0% { stroke-dashoffset: 80; }
                100% { stroke-dashoffset: 0; }
              }
              .pulse-heart { animation: pulseWave 1.1s infinite cubic-bezier(0.2, 0.8, 0.4, 1); transform-origin: center; }
              .ecg-anim { stroke-dasharray: 80; animation: ecgLine 1.1s infinite linear; }
            `}</style>
            <g className="pulse-heart">
              <path d="M60 30 C45 8 15 18 15 50 C15 80 60 106 60 106 C60 106 105 80 105 50 C105 18 75 8 60 30 Z" fill="url(#heartGrad)" stroke="#9f1239" strokeWidth="2" />
              {/* ECG Pulse Overlay */}
              <polyline className="ecg-anim" points="25,58 45,58 52,42 60,74 68,52 75,58 95,58" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // MONEY RAIN
    // -------------------------------------------------------------
    case 'money_rain':
      return (
        <div style={containerStyle} className={`animated-sticker stk-money-rain ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes billFall1 {
                0% { opacity: 0; transform: translateY(-20px) rotate(-15deg); }
                30% { opacity: 1; }
                100% { opacity: 0; transform: translateY(70px) rotate(20deg); }
              }
              @keyframes billFall2 {
                0% { opacity: 0; transform: translateY(-20px) rotate(15deg); }
                30% { opacity: 1; }
                100% { opacity: 0; transform: translateY(70px) rotate(-25deg); }
              }
              .falling-bill-1 { animation: billFall1 1.4s infinite linear; }
              .falling-bill-2 { animation: billFall2 1.4s infinite linear 0.7s; }
            `}</style>
            {/* Falling Banknotes */}
            <g className="falling-bill-1">
              <rect x="25" y="10" width="28" height="15" rx="2" fill="#22c55e" stroke="#15803d" strokeWidth="1.5" />
              <circle cx="39" cy="17" r="3" fill="#86efac" />
            </g>
            <g className="falling-bill-2">
              <rect x="68" y="10" width="30" height="16" rx="2" fill="#22c55e" stroke="#15803d" strokeWidth="1.5" />
              <circle cx="83" cy="18" r="3" fill="#86efac" />
            </g>
            {/* Main Money Bag */}
            <path d="M40 50 C40 38 80 38 80 50 C95 62 98 100 85 108 C70 114 50 114 35 108 C22 100 25 62 40 50 Z" fill="#15803d" stroke="#14532d" strokeWidth="2.5" />
            {/* Bag Ties */}
            <rect x="52" y="44" width="16" height="6" rx="2" fill="#facc15" />
            {/* Dollar Sign */}
            <text x="60" y="86" fontSize="36" fontWeight="bold" fontFamily="sans-serif" fill="#facc15" textAnchor="middle">
              $
            </text>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // DIAMOND HANDS
    // -------------------------------------------------------------
    case 'diamond_hands':
      return (
        <div style={containerStyle} className={`animated-sticker stk-diamond ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <defs>
              <linearGradient id="diamondGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#e0f2fe" />
                <stop offset="40%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes diamondShimmer {
                0%, 100% { transform: scale(1) rotate(0); filter: drop-shadow(0 0 8px #38bdf8); }
                50% { transform: scale(1.1) rotate(2deg); filter: drop-shadow(0 0 20px #7dd3fc); }
              }
              @keyframes sparkleSpin {
                0% { transform: scale(0) rotate(0); opacity: 0; }
                50% { transform: scale(1.3) rotate(90deg); opacity: 1; }
                100% { transform: scale(0) rotate(180deg); opacity: 0; }
              }
              .diamond-poly { animation: diamondShimmer 1.4s infinite ease-in-out; transform-origin: 60px 48px; }
              .sparkle-star { animation: sparkleSpin 1.8s infinite ease-in-out; transform-origin: 35px 25px; }
            `}</style>
            {/* Sparkle */}
            <path className="sparkle-star" d="M35 15 L38 23 L46 25 L38 27 L35 35 L32 27 L24 25 L32 23 Z" fill="#fff" />
            {/* Big Diamond */}
            <g className="diamond-poly">
              <polygon points="36,36 84,36 100,56 60,88 20,56" fill="url(#diamondGrad)" stroke="#bae6fd" strokeWidth="2" />
              <polyline points="36,36 60,88 84,36" fill="none" stroke="#fff" strokeWidth="1.5" opacity="0.6" />
              <polyline points="20,56 100,56" stroke="#fff" strokeWidth="1.5" opacity="0.7" />
              <polygon points="50,36 70,36 60,56" fill="#fff" opacity="0.4" />
            </g>
            {/* Two Hands Holding Below */}
            <ellipse cx="38" cy="92" rx="14" ry="8" fill="#facc15" stroke="#ca8a04" strokeWidth="2" transform="rotate(-20 38 92)" />
            <ellipse cx="82" cy="92" rx="14" ry="8" fill="#facc15" stroke="#ca8a04" strokeWidth="2" transform="rotate(20 82 92)" />
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // CYBER BOT AI
    // -------------------------------------------------------------
    case 'cyber_bot':
      return (
        <div style={containerStyle} className={`animated-sticker stk-cyber-bot ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <defs>
              <linearGradient id="metalGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="50%" stopColor="#334155" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes visorLaserSweep {
                0%, 100% { transform: translateX(-24px); }
                50% { transform: translateX(24px); }
              }
              @keyframes antennaBlink {
                0%, 100% { fill: #ef4444; filter: drop-shadow(0 0 6px #ef4444); }
                50% { fill: #22c55e; filter: drop-shadow(0 0 8px #22c55e); }
              }
              .laser-sweep { animation: visorLaserSweep 1s infinite ease-in-out alternate; }
              .bot-antenna { animation: antennaBlink 0.8s infinite; }
            `}</style>
            {/* Antenna */}
            <line x1="60" y1="28" x2="60" y2="12" stroke="#64748b" strokeWidth="3" />
            <circle className="bot-antenna" cx="60" cy="10" r="5" fill="#ef4444" />
            {/* Bot Head */}
            <rect x="26" y="28" width="68" height="60" rx="14" fill="url(#metalGrad)" stroke="#64748b" strokeWidth="2.5" />
            {/* Ear Bolts */}
            <rect x="18" y="46" width="8" height="24" rx="3" fill="#64748b" />
            <rect x="94" y="46" width="8" height="24" rx="3" fill="#64748b" />
            {/* Visor Screen */}
            <rect x="34" y="42" width="52" height="20" rx="6" fill="#0f172a" stroke="#0ea5e9" strokeWidth="1.5" />
            {/* Laser Line Scanning */}
            <g clipPath="url(#visorClip)">
              <line className="laser-sweep" x1="60" y1="42" x2="60" y2="62" stroke="#00f2fe" strokeWidth="4" />
            </g>
            <clipPath id="visorClip">
              <rect x="34" y="42" width="52" height="20" rx="6" />
            </clipPath>
            {/* Speaker Grid Mouth */}
            <line x1="42" y1="74" x2="78" y2="74" stroke="#0ea5e9" strokeWidth="2.5" strokeDasharray="3 3" />
            <line x1="46" y1="79" x2="74" y2="79" stroke="#0ea5e9" strokeWidth="2" strokeDasharray="3 3" />
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // LASER EYES
    // -------------------------------------------------------------
    case 'laser_eyes':
      return (
        <div style={containerStyle} className={`animated-sticker stk-laser-eyes ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes laserBeams {
                0%, 100% { stroke-width: 4; opacity: 0.8; filter: drop-shadow(0 0 6px #ef4444); }
                50% { stroke-width: 8; opacity: 1; filter: drop-shadow(0 0 16px #f43f5e); }
              }
              .laser-beam { animation: laserBeams 0.12s infinite ease-in-out; }
            `}</style>
            {/* Emoji Face */}
            <circle cx="60" cy="60" r="38" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
            {/* Fierce Eyebrows */}
            <line x1="34" y1="44" x2="52" y2="52" stroke="#713f12" strokeWidth="4" strokeLinecap="round" />
            <line x1="86" y1="44" x2="68" y2="52" stroke="#713f12" strokeWidth="4" strokeLinecap="round" />
            {/* Burning Red Eyes */}
            <circle cx="45" cy="56" r="8" fill="#ef4444" stroke="#991b1b" strokeWidth="2" />
            <circle cx="75" cy="56" r="8" fill="#ef4444" stroke="#991b1b" strokeWidth="2" />
            {/* Powerful Laser Beams Firing Out */}
            <line className="laser-beam" x1="45" y1="56" x2="-20" y2="56" stroke="#f43f5e" strokeLinecap="round" />
            <line className="laser-beam" x1="75" y1="56" x2="140" y2="56" stroke="#f43f5e" strokeLinecap="round" />
            {/* Gritted Teeth */}
            <rect x="44" y="74" width="32" height="12" rx="4" fill="#fff" stroke="#713f12" strokeWidth="2" />
            <line x1="52" y1="74" x2="52" y2="86" stroke="#713f12" strokeWidth="1.5" />
            <line x1="60" y1="74" x2="60" y2="86" stroke="#713f12" strokeWidth="1.5" />
            <line x1="68" y1="74" x2="68" y2="86" stroke="#713f12" strokeWidth="1.5" />
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // CHEERS TOAST (BEER)
    // -------------------------------------------------------------
    case 'beer_cheers':
      return (
        <div style={containerStyle} className={`animated-sticker stk-beer-cheers ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes leftMugClink {
                0%, 100% { transform: rotate(0); }
                50% { transform: rotate(18deg) translate(8px, -4px); }
              }
              @keyframes rightMugClink {
                0%, 100% { transform: rotate(0); }
                50% { transform: rotate(-18deg) translate(-8px, -4px); }
              }
              @keyframes foamSplash {
                0%, 100% { opacity: 0; transform: scale(0.6); }
                50% { opacity: 1; transform: scale(1.3); }
              }
              .left-mug { animation: leftMugClink 0.65s infinite cubic-bezier(0.34, 1.56, 0.64, 1); transform-origin: 30px 90px; }
              .right-mug { animation: rightMugClink 0.65s infinite cubic-bezier(0.34, 1.56, 0.64, 1); transform-origin: 90px 90px; }
              .splash-dot { animation: foamSplash 0.65s infinite ease-in-out; }
            `}</style>
            {/* Foam Splash Dots */}
            <circle className="splash-dot" cx="60" cy="36" r="4" fill="#fff" />
            <circle className="splash-dot" cx="54" cy="28" r="3" fill="#fff" />
            <circle className="splash-dot" cx="66" cy="30" r="3" fill="#fff" />
            {/* Left Mug */}
            <g className="left-mug">
              <rect x="25" y="48" width="28" height="42" rx="4" fill="#f59e0b" stroke="#d97706" strokeWidth="2" />
              <path d="M25 58 C15 58 15 78 25 78" fill="none" stroke="#d97706" strokeWidth="4" strokeLinecap="round" />
              {/* Foam Head */}
              <ellipse cx="39" cy="48" rx="16" ry="6" fill="#fff" />
            </g>
            {/* Right Mug */}
            <g className="right-mug">
              <rect x="67" y="48" width="28" height="42" rx="4" fill="#f59e0b" stroke="#d97706" strokeWidth="2" />
              <path d="M95 58 C105 58 105 78 95 78" fill="none" stroke="#d97706" strokeWidth="4" strokeLinecap="round" />
              <ellipse cx="81" cy="48" rx="16" ry="6" fill="#fff" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PIZZA SLICE MELT
    // -------------------------------------------------------------
    case 'pizza_melt':
      return (
        <div style={containerStyle} className={`animated-sticker stk-pizza-melt ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes cheeseDripAnim {
                0%, 100% { transform: scaleY(1); }
                50% { transform: scaleY(1.4); }
              }
              .cheese-drip { animation: cheeseDripAnim 1.2s infinite ease-in-out; transform-origin: 60px 85px; }
            `}</style>
            {/* Crust */}
            <path d="M22 28 Q60 16 98 28 L94 36 Q60 26 26 36 Z" fill="#b45309" stroke="#78350f" strokeWidth="1.5" />
            {/* Cheese Triangle */}
            <polygon points="26,34 94,34 60,98" fill="#fbbf24" stroke="#d97706" strokeWidth="2" />
            {/* Pepperonis */}
            <circle cx="50" cy="48" r="7" fill="#dc2626" stroke="#991b1b" strokeWidth="1.5" />
            <circle cx="70" cy="54" r="6.5" fill="#dc2626" stroke="#991b1b" strokeWidth="1.5" />
            <circle cx="60" cy="74" r="5.5" fill="#dc2626" stroke="#991b1b" strokeWidth="1.5" />
            {/* Melting Cheese Strings */}
            <g className="cheese-drip">
              <path d="M56 94 Q60 114 62 94" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" />
              <circle cx="60" cy="112" r="3" fill="#fbbf24" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // SPOOKY GHOST
    // -------------------------------------------------------------
    case 'spooky_ghost':
      return (
        <div style={containerStyle} className={`animated-sticker stk-ghost ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes ghostHover {
                0%, 100% { transform: translateY(0) rotate(-3deg); }
                50% { transform: translateY(-10px) rotate(3deg); }
              }
              .ghost-float { animation: ghostHover 1.8s infinite ease-in-out; filter: drop-shadow(0 6px 14px rgba(168, 85, 247, 0.4)); }
            `}</style>
            <g className="ghost-float">
              {/* Ghost Body */}
              <path d="M35 55 C35 30 85 30 85 55 C85 75 90 92 82 92 C74 92 72 84 66 84 C60 84 58 92 50 92 C42 92 40 84 34 84 C28 84 28 92 24 92 C20 92 35 75 35 55 Z" fill="#f8fafc" stroke="#c084fc" strokeWidth="2.5" />
              {/* Cute Winking Face */}
              <circle cx="48" cy="52" r="4.5" fill="#1e1b4b" />
              <circle cx="72" cy="52" r="4.5" fill="#1e1b4b" />
              <ellipse cx="60" cy="62" rx="4" ry="5" fill="#1e1b4b" />
              {/* Rosy Cheeks */}
              <circle cx="42" cy="58" r="4" fill="#f472b6" opacity="0.6" />
              <circle cx="78" cy="58" r="4" fill="#f472b6" opacity="0.6" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // MAGIC UNICORN
    // -------------------------------------------------------------
    case 'magic_unicorn':
      return (
        <div style={containerStyle} className={`animated-sticker stk-unicorn ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes unicornGlow {
                0%, 100% { filter: drop-shadow(0 0 4px #ec4899); }
                50% { filter: drop-shadow(0 0 14px #a855f7); }
              }
              @keyframes hornSparkle {
                0%, 100% { transform: rotate(0deg); opacity: 0.7; }
                50% { transform: rotate(180deg); opacity: 1; }
              }
              .unicorn-head { animation: unicornGlow 2s infinite ease-in-out; }
              .sparkle-horn { animation: hornSparkle 2s infinite linear; transform-origin: 40px 14px; }
            `}</style>
            <g className="unicorn-head">
              {/* Rainbow Mane */}
              <path d="M30 45 C15 65 10 95 30 105 C35 85 45 65 50 50 Z" fill="#f43f5e" />
              <path d="M38 48 C25 68 20 95 40 105 C45 85 52 68 56 52 Z" fill="#38bdf8" />
              <path d="M46 50 C35 70 30 95 50 105 C55 85 60 70 64 54 Z" fill="#a855f7" />
              {/* Head */}
              <path d="M45 42 C45 35 70 30 85 45 C98 56 102 75 88 82 L65 78 C52 76 45 60 45 42 Z" fill="#ffffff" stroke="#e2e8f0" strokeWidth="2" />
              {/* Ears */}
              <polygon points="50,42 42,20 62,32" fill="#fff" stroke="#e2e8f0" strokeWidth="2" />
              <polygon points="50,38 46,26 58,32" fill="#f472b6" />
              {/* Golden Spiral Horn */}
              <polygon points="65,30 40,14 74,24" fill="#facc15" stroke="#eab308" strokeWidth="1.5" />
              {/* Star on Horn */}
              <path className="sparkle-horn" d="M40 8 L42 12 L46 14 L42 16 L40 20 L38 16 L34 14 L38 12 Z" fill="#fef08a" />
              {/* Eye with Eyelashes */}
              <circle cx="75" cy="52" r="4.5" fill="#3b82f6" />
              <path d="M78 48 L84 46" stroke="#1e293b" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M80 50 L86 50" stroke="#1e293b" strokeWidth="1.5" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // PANDA NOM (BAMBOO)
    // -------------------------------------------------------------
    case 'panda_nom':
      return (
        <div style={containerStyle} className={`animated-sticker stk-panda ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes chewBamboo {
                0%, 100% { transform: rotate(0deg); }
                50% { transform: rotate(8deg); }
              }
              .bamboo-stick { animation: chewBamboo 0.5s infinite ease-in-out; transform-origin: 75px 75px; }
            `}</style>
            {/* Black Ears */}
            <circle cx="34" cy="34" r="14" fill="#0f172a" />
            <circle cx="86" cy="34" r="14" fill="#0f172a" />
            {/* White Face */}
            <ellipse cx="60" cy="62" rx="38" ry="32" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
            {/* Black Eye Patches */}
            <ellipse cx="44" cy="56" rx="10" ry="12" fill="#0f172a" transform="rotate(-15 44 56)" />
            <circle cx="45" cy="54" r="3.5" fill="#fff" />
            <ellipse cx="76" cy="56" rx="10" ry="12" fill="#0f172a" transform="rotate(15 76 56)" />
            <circle cx="75" cy="54" r="3.5" fill="#fff" />
            {/* Cute Nose & Mouth */}
            <ellipse cx="60" cy="68" rx="5" ry="3.5" fill="#0f172a" />
            <path d="M56 73 Q60 77 64 73" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
            {/* Chewing Bamboo Shoot */}
            <g className="bamboo-stick">
              <rect x="65" y="70" width="35" height="7" rx="3" fill="#22c55e" stroke="#15803d" strokeWidth="1.5" />
              <line x1="78" y1="70" x2="78" y2="77" stroke="#15803d" strokeWidth="1.5" />
              <line x1="88" y1="70" x2="88" y2="77" stroke="#15803d" strokeWidth="1.5" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // GIGACHAD FLEX
    // -------------------------------------------------------------
    case 'chad_flex':
      return (
        <div style={containerStyle} className={`animated-sticker stk-chad ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes flexBicep {
                0%, 100% { transform: scale(1); }
                50% { transform: scale(1.12); }
              }
              .chad-arm { animation: flexBicep 0.7s infinite ease-in-out; transform-origin: 60px 75px; }
            `}</style>
            {/* Golden Crown */}
            <polygon points="46,24 54,34 60,20 66,34 74,24 72,40 48,40" fill="#facc15" stroke="#ca8a04" strokeWidth="1.5" />
            {/* Flexed Arm */}
            <g className="chad-arm">
              {/* Forearm & Fist */}
              <circle cx="78" cy="46" r="12" fill="#f59e0b" stroke="#b45309" strokeWidth="2" />
              {/* Bicep Muscle */}
              <ellipse cx="56" cy="64" rx="22" ry="18" fill="#f59e0b" stroke="#b45309" strokeWidth="2.5" />
              {/* Vein */}
              <path d="M46 62 Q56 56 64 64" fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
              {/* Muscle Peak */}
              <path d="M42 66 Q56 46 70 66" fill="none" stroke="#d97706" strokeWidth="2" />
              {/* Muscle Sparkle */}
              <polygon points="56,42 58,47 63,48 58,50 56,55 54,50 49,48 54,47" fill="#fff" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // LIGHTNING VOLTAGE
    // -------------------------------------------------------------
    case 'lightning_volt':
      return (
        <div style={containerStyle} className={`animated-sticker stk-lightning ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes boltFlash {
                0%, 100% { transform: scale(1); filter: drop-shadow(0 0 6px #facc15); }
                50% { transform: scale(1.15); filter: drop-shadow(0 0 24px #38bdf8); }
              }
              .bolt-strike { animation: boltFlash 0.25s infinite ease-in-out; transform-origin: center; }
            `}</style>
            <g className="bolt-strike">
              <polygon points="68,10 26,62 58,62 50,110 94,54 62,54" fill="#facc15" stroke="#f59e0b" strokeWidth="2.5" />
              <polygon points="66,16 34,60 58,60 52,98 84,56 62,56" fill="#fff" opacity="0.6" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // SHIELD GUARD (E2E)
    // -------------------------------------------------------------
    case 'shield_guard':
      return (
        <div style={containerStyle} className={`animated-sticker stk-shield ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <defs>
              <linearGradient id="shieldBg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#4338ca" />
                <stop offset="100%" stopColor="#6366f1" />
              </linearGradient>
            </defs>
            <style>{`
              @keyframes shieldPulse {
                0%, 100% { filter: drop-shadow(0 0 8px #6366f1); }
                50% { filter: drop-shadow(0 0 20px #818cf8); }
              }
              .shield-body { animation: shieldPulse 1.6s infinite ease-in-out; }
            `}</style>
            <g className="shield-body">
              <path d="M60 16 L92 30 C92 72 60 104 60 104 C60 104 28 72 28 30 Z" fill="url(#shieldBg)" stroke="#818cf8" strokeWidth="3" />
              {/* Padlock */}
              <rect x="48" y="54" width="24" height="20" rx="4" fill="#facc15" stroke="#ca8a04" strokeWidth="1.5" />
              <path d="M52 54 L52 44 C52 38 68 38 68 44 L68 54" fill="none" stroke="#facc15" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="60" cy="62" r="2.5" fill="#713f12" />
              <line x1="60" y1="64" x2="60" y2="68" stroke="#713f12" strokeWidth="2" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // EVIL SKULL LAUGH
    // -------------------------------------------------------------
    case 'skull_laugh':
      return (
        <div style={containerStyle} className={`animated-sticker stk-skull ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes jawChomp {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(8px); }
              }
              .skull-jaw { animation: jawChomp 0.28s infinite ease-in-out; }
            `}</style>
            {/* Skull Top */}
            <path d="M30 50 C30 24 90 24 90 50 C90 68 82 72 74 72 L46 72 C38 72 30 68 30 50 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2.5" />
            {/* Dark Eye Sockets */}
            <ellipse cx="46" cy="48" rx="8" ry="10" fill="#0f172a" />
            <ellipse cx="74" cy="48" rx="8" ry="10" fill="#0f172a" />
            <polygon points="60,56 56,64 64,64" fill="#0f172a" />
            {/* Moving Lower Jaw */}
            <g className="skull-jaw">
              <rect x="44" y="74" width="32" height="18" rx="4" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
              <line x1="52" y1="74" x2="52" y2="86" stroke="#64748b" strokeWidth="2" />
              <line x1="60" y1="74" x2="60" y2="86" stroke="#64748b" strokeWidth="2" />
              <line x1="68" y1="74" x2="68" y2="86" stroke="#64748b" strokeWidth="2" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // POPCORN DRAMA
    // -------------------------------------------------------------
    case 'popcorn_drama':
      return (
        <div style={containerStyle} className={`animated-sticker stk-popcorn ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes popKernel1 {
                0%, 100% { transform: translateY(0) scale(1); }
                50% { transform: translateY(-16px) rotate(20deg) scale(1.2); }
              }
              @keyframes popKernel2 {
                0%, 100% { transform: translateY(0) scale(1); }
                50% { transform: translateY(-20px) rotate(-30deg) scale(1.25); }
              }
              .pop-1 { animation: popKernel1 0.5s infinite ease-in-out; }
              .pop-2 { animation: popKernel2 0.6s infinite ease-in-out 0.2s; }
            `}</style>
            {/* Popping Kernels */}
            <circle className="pop-1" cx="42" cy="34" r="7" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.5" />
            <circle className="pop-2" cx="72" cy="30" r="8" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.5" />
            <circle className="pop-1" cx="58" cy="22" r="7.5" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.5" />
            {/* Popcorn Box */}
            <polygon points="32,48 88,48 78,106 42,106" fill="#ef4444" stroke="#b91c1c" strokeWidth="2" />
            {/* White Stripes */}
            <polygon points="43,48 53,48 50,106 44,106" fill="#fff" />
            <polygon points="67,48 77,48 70,106 64,106" fill="#fff" />
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // DJ TURNTABLE
    // -------------------------------------------------------------
    case 'dj_turntable':
      return (
        <div style={containerStyle} className={`animated-sticker stk-dj ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes vinylSpin {
                0% { transform: rotate(0deg); }
                100% { transform: rotate(360deg); }
              }
              @keyframes eqBounce {
                0%, 100% { transform: scaleY(0.4); }
                50% { transform: scaleY(1.2); }
              }
              .vinyl-disc { animation: vinylSpin 2s infinite linear; transform-origin: 52px 64px; }
              .eq-bar { animation: eqBounce 0.4s infinite ease-in-out; transform-origin: bottom; }
            `}</style>
            {/* DJ Deck Base */}
            <rect x="15" y="25" width="90" height="75" rx="10" fill="#0f172a" stroke="#3b82f6" strokeWidth="2" />
            {/* Vinyl Record */}
            <g className="vinyl-disc">
              <circle cx="52" cy="64" r="28" fill="#1e293b" stroke="#334155" strokeWidth="2" />
              <circle cx="52" cy="64" r="18" fill="none" stroke="#475569" strokeWidth="1" strokeDasharray="4 2" />
              <circle cx="52" cy="64" r="10" fill="#ec4899" />
              <circle cx="52" cy="64" r="3" fill="#fff" />
            </g>
            {/* Tone Arm */}
            <line x1="88" y1="36" x2="68" y2="58" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
            <circle cx="88" cy="36" r="4" fill="#cbd5e1" />
            {/* Equalizer Bars */}
            <g transform="translate(86, 75)">
              <rect className="eq-bar" x="0" y="-18" width="3" height="18" fill="#22c55e" />
              <rect className="eq-bar" x="5" y="-18" width="3" height="18" fill="#eab308" style={{ animationDelay: '0.15s' }} />
              <rect className="eq-bar" x="10" y="-18" width="3" height="18" fill="#ef4444" style={{ animationDelay: '0.3s' }} />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // DISCO BALL
    // -------------------------------------------------------------
    case 'disco_ball':
      return (
        <div style={containerStyle} className={`animated-sticker stk-disco ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes discoSparkle {
                0%, 100% { filter: drop-shadow(0 0 8px #a855f7); transform: rotate(-3deg); }
                50% { filter: drop-shadow(0 0 20px #06b6d4); transform: rotate(3deg); }
              }
              .disco-ball-group { animation: discoSparkle 1.8s infinite ease-in-out; transform-origin: 60px 10px; }
            `}</style>
            <g className="disco-ball-group">
              <line x1="60" y1="0" x2="60" y2="28" stroke="#94a3b8" strokeWidth="2" />
              <circle cx="60" cy="58" r="30" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="2" />
              <line x1="30" y1="58" x2="90" y2="58" stroke="#64748b" strokeWidth="1" />
              <line x1="34" y1="46" x2="86" y2="46" stroke="#64748b" strokeWidth="1" />
              <line x1="34" y1="70" x2="86" y2="70" stroke="#64748b" strokeWidth="1" />
              <line x1="60" y1="28" x2="60" y2="88" stroke="#64748b" strokeWidth="1" />
              <line x1="48" y1="32" x2="48" y2="84" stroke="#64748b" strokeWidth="1" />
              <line x1="72" y1="32" x2="72" y2="84" stroke="#64748b" strokeWidth="1" />
              {/* Colorful light beams */}
              <polygon points="60,58 10,110 30,120" fill="#ec4899" opacity="0.3" />
              <polygon points="60,58 90,120 110,110" fill="#06b6d4" opacity="0.3" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // TROPHY CHAMPION
    // -------------------------------------------------------------
    case 'trophy_champ':
      return (
        <div style={containerStyle} className={`animated-sticker stk-trophy ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes trophyShine {
                0%, 100% { filter: drop-shadow(0 0 6px #facc15); transform: scale(1); }
                50% { filter: drop-shadow(0 0 18px #f59e0b); transform: scale(1.06); }
              }
              .trophy-body { animation: trophyShine 1.4s infinite ease-in-out; transform-origin: center; }
            `}</style>
            <g className="trophy-body">
              {/* Cup */}
              <path d="M38 28 L82 28 C82 58 60 74 60 74 C60 74 38 58 38 28 Z" fill="#facc15" stroke="#b45309" strokeWidth="2.5" />
              {/* Handles */}
              <path d="M38 36 C22 36 22 56 38 60" fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round" />
              <path d="M82 36 C98 36 98 56 82 60" fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round" />
              {/* Stem & Base */}
              <rect x="56" y="74" width="8" height="16" fill="#eab308" stroke="#b45309" strokeWidth="1.5" />
              <rect x="42" y="90" width="36" height="14" rx="3" fill="#78350f" stroke="#451a03" strokeWidth="2" />
              {/* Star on Cup */}
              <polygon points="60,40 62,46 68,46 63,50 65,56 60,52 55,56 57,50 52,46 58,46" fill="#fff" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // SAD RAIN CLOUD
    // -------------------------------------------------------------
    case 'rain_cloud':
      return (
        <div style={containerStyle} className={`animated-sticker stk-rain-cloud ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes rainFall {
                0% { transform: translateY(0); opacity: 0; }
                40% { opacity: 1; }
                100% { transform: translateY(24px); opacity: 0; }
              }
              .rain-drop { animation: rainFall 0.8s infinite linear; }
            `}</style>
            {/* Cloud */}
            <path d="M35 60 C25 60 20 48 28 40 C28 26 50 20 60 30 C68 22 88 26 88 40 C98 46 95 60 85 60 Z" fill="#64748b" stroke="#475569" strokeWidth="2.5" />
            {/* Sad Eyes */}
            <circle cx="48" cy="46" r="3" fill="#0f172a" />
            <circle cx="70" cy="46" r="3" fill="#0f172a" />
            <path d="M54 54 Q59 50 64 54" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
            {/* Rain Drops */}
            <g className="rain-drop">
              <line x1="38" y1="72" x2="34" y2="84" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            <g className="rain-drop" style={{ animationDelay: '0.25s' }}>
              <line x1="58" y1="72" x2="54" y2="84" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            <g className="rain-drop" style={{ animationDelay: '0.5s' }}>
              <line x1="78" y1="72" x2="74" y2="84" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      );

    // -------------------------------------------------------------
    // KO KNOCKOUT (DIZZY)
    // -------------------------------------------------------------
    case 'dizzy_ko':
    default:
      return (
        <div style={containerStyle} className={`animated-sticker stk-dizzy ${className}`}>
          <svg viewBox="0 0 120 120" width={size} height={size}>
            <style>{`
              @keyframes spiralRotate {
                0% { transform: rotate(0deg); }
                100% { transform: rotate(360deg); }
              }
              @keyframes starsOrbit {
                0% { transform: rotate(0deg); }
                100% { transform: rotate(-360deg); }
              }
              .spiral-eye { animation: spiralRotate 2s infinite linear; transform-origin: center; }
              .stars-orbit { animation: starsOrbit 3s infinite linear; transform-origin: 60px 58px; }
            `}</style>
            {/* Face */}
            <circle cx="60" cy="60" r="38" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
            {/* Orbiting Stars */}
            <g className="stars-orbit">
              <polygon points="60,14 62,20 68,20 63,24 65,30 60,26 55,30 57,24 52,20 58,20" fill="#f59e0b" />
              <polygon points="60,102 62,96 68,96 63,92 65,86 60,90 55,86 57,92 52,96 58,96" fill="#f59e0b" />
            </g>
            {/* Spiral Eyes */}
            <g transform="translate(46, 52)">
              <circle className="spiral-eye" cx="0" cy="0" r="8" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeDasharray="6 3" />
            </g>
            <g transform="translate(74, 52)">
              <circle className="spiral-eye" cx="0" cy="0" r="8" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeDasharray="6 3" />
            </g>
            {/* Wobbly Mouth */}
            <path d="M46 76 Q54 70 60 76 Q66 82 74 76" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>
      );
  }
}
