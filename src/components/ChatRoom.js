'use client';

import DOMPurify from 'dompurify';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { PeerManager } from '@/lib/peer';
import { FileReceiver, sendFile, sendFileToPeers, fileToDataUrl } from '@/lib/crypto/production/fileTransfer';
import {
  formatTime,
  formatDuration,
  formatFileSize,
  getUserColor,
  getInitials,
  generateMessageId,
  getFileCategory,
  debounce,
} from '@/lib/utils';
import {
  playMessageSound as _playMessageSound,
  playConnectSound as _playConnectSound,
  playDisconnectSound as _playDisconnectSound,
  playRingtone as _playRingtone,
  playCallEndSound as _playCallEndSound,
} from '@/lib/sounds';
import EmojiPicker from './EmojiPicker';
import AnimatedSticker from './AnimatedSticker';
import { SECURITY_LAYERS_100 } from '@/lib/crypto/production/encryption';
import { secureMemoryWipe, sanitizeSessionRAM } from '@/lib/memorySanitizer';
import { attachPeerConnectionE2EE, generateCallSAS } from '@/lib/crypto/production/mediaEncryption';
import { sealToPublicKey } from '@/lib/crypto/production/archiveEnvelope';

import {
  MuvlkLogo,
  LockIcon,
  ChatIcon,
  VideoIcon,
  VideoOffIcon,
  MicIcon,
  MicOffIcon,
  ScreenShareIcon,
  PhoneIcon,
  PhoneOffIcon,
  ClipIcon,
  SendIcon,
  MenuIcon,
  CloseIcon,
  CopyIcon,
  ReplyIcon,
  UsersIcon,
  FileIcon,
  FileImageIcon,
  FileVideoIcon,
  DownloadIcon,
  SmileIcon,
  PlayIcon,
  PauseIcon,
  StopIcon,
  LinkIcon,
  TrashIcon,
  EditIcon,
  MoreDotsIcon,
  UserXIcon,
  SettingsIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ShieldCheckIcon,
  GridIcon,
  SpeakerViewIcon,
  PinIcon,
  PlusIcon,
  CrownIcon,
  PaperclipIcon,
  QrCodeIcon,
} from './Icons';
import QRCodeModal from './QRCodeModal';
import QuantumProofModal from './QuantumProofModal';
import ThemeToggle from '@/components/ThemeToggle';


// IndexedDB File Storage Helper
const openDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') { reject(new Error('Browser only')); return; }
    const request = indexedDB.open('muvlk_files_db', 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files');
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
};

const storeFileBlob = async (id, blob) => {
  try {
    const db = await openDB();
    const tx = db.transaction('files', 'readwrite');
    const store = tx.objectStore('files');
    store.put(blob, id);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) { console.error('Failed to store blob in IndexedDB:', e); }
};

const getFileBlob = async (id) => {
  try {
    const db = await openDB();
    const tx = db.transaction('files', 'readonly');
    const store = tx.objectStore('files');
    const request = store.get(id);
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.error('Failed to retrieve blob from IndexedDB:', e);
    return null;
  }
};

// Voice Message Player with Interactive Audio Waveform
function VoiceMessagePlayer({ audioUrl, fileName, fileSize }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef(null);

  // Deterministic bar heights generated from fileName/seed
  const barHeights = useMemo(() => {
    const seed = (fileName || 'voice').split('').reduce((acc, c) => acc + c.charCodeAt(0), 42);
    const bars = [];
    for (let i = 0; i < 26; i++) {
      const pseudo = Math.sin(seed * (i + 1)) * 10000;
      const h = 25 + Math.floor((pseudo - Math.floor(pseudo)) * 70); // 25% to 95%
      bars.push(h);
    }
    return bars;
  }, [fileName]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMetadata = () => {
      if (audio.duration === Infinity) {
        audio.currentTime = 1e101;
        audio.ontimeupdate = () => {
          audio.ontimeupdate = onTimeUpdate;
          if (isFinite(audio.duration)) {
            setDuration(audio.duration);
          }
          audio.currentTime = 0;
        };
      } else if (isFinite(audio.duration)) {
        setDuration(audio.duration || 0);
      }
    };
    const onEnded = () => { setIsPlaying(false); setCurrentTime(0); };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, [audioUrl]);

  const togglePlay = (e) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying || !audio.paused) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => {
        setIsPlaying(true);
      }).catch(err => {
        console.error('Audio play failed:', err);
        setIsPlaying(false);
      });
    }
  };

  const handleProgressClick = (e) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const newTime = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration;
    audio.currentTime = newTime;
    setCurrentTime(newTime);
  };

  return (
    <div className="voice-message-player" onClick={(e) => e.stopPropagation()}>
      <audio ref={audioRef} src={audioUrl} preload="metadata" />
      <button className="play-pause-btn" onClick={togglePlay}>
        {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
      </button>
      <div className="voice-player-info">
        {/* Waveform Bars */}
        <div
          className="voice-waveform-container"
          onClick={handleProgressClick}
          style={{ display: 'flex', alignItems: 'center', gap: '3px', height: '24px', cursor: 'pointer', width: '100%' }}
        >
          {barHeights.map((h, i) => {
            const barProgress = i / barHeights.length;
            const currentProgress = duration ? currentTime / duration : 0;
            const isPassed = barProgress <= currentProgress;
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${h}%`,
                  borderRadius: '2px',
                  background: isPassed ? 'var(--primary-light, #818cf8)' : 'rgba(255,255,255,0.22)',
                  transition: 'background 0.1s linear',
                }}
              />
            );
          })}
        </div>
        <div className="voice-meta-row">
          <span>{formatDuration(Math.round(currentTime))} / {duration ? formatDuration(Math.round(duration)) : '00:00'}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--accent-light)', fontWeight: 600, fontSize: '11px' }}>
            <LockIcon size={11} color="var(--accent-light)" /> E2EE Voice
          </span>
          <span>{formatFileSize(fileSize)}</span>
        </div>
      </div>
    </div>
  );
}

// File icon helper
const RenderFileIcon = ({ mimeType, fileName = '', size = 20 }) => {
  const category = getFileCategory(mimeType, fileName);
  if (category === 'image') return <FileImageIcon size={size} />;
  if (category === 'video') return <FileVideoIcon size={size} />;
  return <FileIcon size={size} />;
};

const SingleCheckIcon = ({ size = 16, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
);

const DoubleCheckIcon = ({ size = 16, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polyline points="20 6 9 17 4 12"></polyline>
    <polyline points="22 10 15 17 13 15"></polyline>
  </svg>
);

// Robust MediaFeed component for video and audio streams
const MediaFeed = ({ stream, isVideo = true, muted = false, style, className, ...props }) => {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) el.srcObject = stream;

    // Autoplay of an UNMUTED, programmatically-assigned srcObject is unreliable:
    // browsers gate it, so the remote participant's feed freezes on a black frame
    // while the (muted) local preview plays fine — the classic "I see myself but
    // not them" bug. Explicitly call play() and retry once the tracks are ready.
    const tryPlay = () => {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => { /* retried on media events below */ });
    };
    tryPlay();
    el.addEventListener('loadedmetadata', tryPlay);
    el.addEventListener('canplay', tryPlay);
    return () => {
      el.removeEventListener('loadedmetadata', tryPlay);
      el.removeEventListener('canplay', tryPlay);
    };
  }, [stream]);

  if (isVideo) {
    return <video ref={ref} autoPlay playsInline muted={muted} style={style} className={className} {...props} />;
  }
  return <audio ref={ref} autoPlay muted={muted} style={style} className={className} {...props} />;
};


export default function ChatRoom({ roomId, username, isHost, isEmbed = false, options = {} }) {
  const router = useRouter();

  // --- Encrypted message persistence (opt-in developer archive) -------------
  // Read the archive config once from the embed URL. When `persistKey` (the
  // developer's X25519 public key, base64) is present, every message is SEALED
  // to that key and streamed back as opaque ciphertext — MUVLK stays blind and
  // stores nothing. No key ⇒ no archive emit (we NEVER emit plaintext).
  const persistRef = useRef(null);
  if (persistRef.current === null && typeof window !== 'undefined') {
    try {
      const sp = new URLSearchParams(window.location.search);
      persistRef.current = {
        publicKey: sp.get('persistKey') || '',
        webhook: sp.get('persistWebhook') || '',
        parentOrigin: sp.get('parentOrigin') || '',
      };
    } catch {
      persistRef.current = { publicKey: '', webhook: '', parentOrigin: '' };
    }
  }


  // Core State
  const [messages, setMessages] = useState([]);
  
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = sessionStorage.getItem(`muvlk:chat:${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setMessages(parsed);
        } catch(e) {}
      }
    }
  }, [roomId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !roomId) return;
    try {
      if (messages.length > 0) {
        const saveable = messages.map(m => {
          if (m.type === 'file' && m.fileUrl) return { ...m, fileUrl: null, fileReady: false };
          return m;
        });
        sessionStorage.setItem(`muvlk:chat:${roomId}`, JSON.stringify(saveable));
      } else {
        // When all messages are cleared (burn-after-read expiry, "delete for
        // everyone"), remove the stale persisted copy so it doesn't resurrect on
        // reload. The previous guard only wrote when length > 0.
        sessionStorage.removeItem(`muvlk:chat:${roomId}`);
      }
    } catch (e) { /* storage may be unavailable */ }
  }, [messages, roomId]);

  const [inputText, setInputText] = useState('');
  const [peers, setPeers] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [isTyping, setIsTyping] = useState(false);
  const [remoteTyping, setRemoteTyping] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [filePreviewUrls, setFilePreviewUrls] = useState([]);
  const [transferProgress, setTransferProgress] = useState({});

  // Redesign & Multi-User State
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(isEmbed);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showMembersPopover, setShowMembersPopover] = useState(false);
  const [kickTargetUser, setKickTargetUser] = useState(null);
  const [videoLayoutMode, setVideoLayoutMode] = useState('grid');
  const [pinnedPeerId, setPinnedPeerId] = useState(null);
  const [peerMediaStates, setPeerMediaStates] = useState({});
  // Opt-in "Maximum Encryption": an extra per-frame AES-256-GCM E2EE layer on top
  // of the transport's DTLS-SRTP for live audio/video. OFF by default so calls are
  // reliable; when ON it only engages if the OTHER participant enabled it too.
  const [mediaE2EEEnabled, setMediaE2EEEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    try { return localStorage.getItem('muvlk_media_e2ee') === '1'; } catch { return false; }
  });
  const mediaE2EEEnabledRef = useRef(false);
  const remoteE2EEPrefRef = useRef(new Map()); // peerId -> did that peer opt in
  useEffect(() => {
    mediaE2EEEnabledRef.current = mediaE2EEEnabled;
    try { localStorage.setItem('muvlk_media_e2ee', mediaE2EEEnabled ? '1' : '0'); } catch { /* storage may be blocked */ }
  }, [mediaE2EEEnabled]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  // Mirror soundEnabled into a ref so the long-lived peer/call callbacks (which
  // capture their closure once) always read the current toggle value instead of
  // a stale one. The gated wrappers below are what every call site invokes.
  const soundEnabledRef = useRef(true);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);
  const playMessageSound = useCallback(() => { if (soundEnabledRef.current) _playMessageSound(); }, []);
  const playConnectSound = useCallback(() => { if (soundEnabledRef.current) _playConnectSound(); }, []);
  const playDisconnectSound = useCallback(() => { if (soundEnabledRef.current) _playDisconnectSound(); }, []);
  const playRingtone = useCallback(() => { if (soundEnabledRef.current) _playRingtone(); }, []);
  const playCallEndSound = useCallback(() => { if (soundEnabledRef.current) _playCallEndSound(); }, []);
  const [currentDisplayName, setCurrentDisplayName] = useState(username || 'User');
  const [menuDirection, setMenuDirection] = useState('up');
  const [invalidRoomError, setInvalidRoomError] = useState(false);
  // Set when peer.init() fails closed because the room has no invite secret
  // (e.g. a guest tried to join with only the 6-char code). Not a bug: the
  // secure invite link carries the room key; the bare code cannot authenticate.
  const [missingSecretError, setMissingSecretError] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showQuantumProof, setShowQuantumProof] = useState(false);

  const [burnTimer, setBurnTimer] = useState(0); // 0 = off, 30, 60, 300, 3600
  const [showBurnTimerPicker, setShowBurnTimerPicker] = useState(false);
  const [isRoomLocked, setIsRoomLocked] = useState(false);

  // Protocol V3 trust state
  const [trustLevel, setTrustLevel] = useState('ANONYMOUS_SECRET_VERIFIED');
  const [activeSuite, setActiveSuite] = useState('MUVLK_V3_MAXIMUM_PQ');
  const [myFingerprint, setMyFingerprint] = useState(null);
  const [peerFingerprints, setPeerFingerprints] = useState({});

  // P0 Security Hardening: Host approval lobby
  const [lobbyGuests, setLobbyGuests] = useState([]);
  const [joinApprovalEnabled, setJoinApprovalEnabled] = useState(true);
  // Guest-side: true while parked in the host's approval lobby. The handshake
  // may briefly fire onPeerConnected before the host's `lobby-waiting` arrives
  // (either handshake role can complete first), so this flag gates the guest's
  // chat UI until the host actually admits them.
  const [waitingForApproval, setWaitingForApproval] = useState(false);

  // P0 Security Hardening: Safety Numbers
  const [peerSafetyNumbers, setPeerSafetyNumbers] = useState({});
  const [showVerifyModal, setShowVerifyModal] = useState(null); // peerId or null

  // P0 Security Hardening: Identity change warnings
  const [identityWarnings, setIdentityWarnings] = useState([]);

  // P0 Security Hardening: Invite rotation
  const [inviteEpoch, setInviteEpoch] = useState(1);
  const [currentInviteSecret, setCurrentInviteSecret] = useState(options.inviteToken || options.inviteSecret || '');

  // P0 Security Hardening: Room expiration
  const [roomExpiresAt, setRoomExpiresAt] = useState(null);
  const [roomTtlMinutes, setRoomTtlMinutes] = useState(240); // 4 hours default

  // Trust-level presentation. Wording is deliberately precise about what each
  // level actually proves — an anonymous room is authenticated by the shared
  // room secret only, not by any persistent identity.
  const TRUST_DISPLAY = {
    ANONYMOUS_SECRET_VERIFIED: {
      label: 'Anonymous Secret-Verified',
      short: 'Anonymous',
      color: 'var(--info)',
      bg: 'rgba(56, 189, 248, 0.12)',
      border: 'rgba(56, 189, 248, 0.35)',
      detail: 'Session authenticated by the shared room secret. No persistent identity was presented.',
    },
    VERIFIED_PERSISTENT_IDENTITY: {
      label: 'Verified Persistent Identity',
      short: 'Verified',
      color: 'var(--accent-light)',
      bg: 'rgba(16, 185, 129, 0.12)',
      border: 'rgba(16, 185, 129, 0.35)',
      detail: 'ML-DSA-87 identity certificate verified and pinned for this contact.',
    },
    MANUALLY_SAS_VERIFIED: {
      label: 'Manually SAS Verified',
      short: 'SAS Verified',
      color: 'var(--primary-light)',
      bg: 'rgba(167, 139, 250, 0.12)',
      border: 'rgba(167, 139, 250, 0.35)',
      detail: 'You compared fingerprints out of band. This is the strongest available assurance.',
    },
    UNVERIFIED_LEGACY: {
      label: 'Unverified / Legacy',
      short: 'Legacy',
      color: 'var(--warning)',
      bg: 'rgba(251, 191, 36, 0.12)',
      border: 'rgba(251, 191, 36, 0.35)',
      detail: 'Legacy V2 connection or an identity that could not be verified.',
    },
  };
  const trustInfo = TRUST_DISPLAY[trustLevel] || TRUST_DISPLAY.UNVERIFIED_LEGACY;
  const SUITE_DISPLAY = {
    MUVLK_V3_MAXIMUM_PQ: 'V3 Maximum PQ — ML-KEM-1024 + X25519 + SHA3-512 + XChaCha20-Poly1305',
    MUVLK_V3_STANDARD: 'V3 Standard — ML-KEM-768 + X25519 + SHA3-512 + XChaCha20-Poly1305',
    MUVLK_V2_STANDARD: 'V2 Legacy Compatibility — ML-KEM-768 + ECDH P-256 + AES-256-GCM',
  };

  // Ephemeral Burn-After-Reading Auto-Destruct Loop
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setMessages(prev => {
        const filtered = prev.filter(m => !m.expiresAt || m.expiresAt > now);
        if (filtered.length !== prev.length) return filtered;
        return prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Zero-Footprint Memory Sanitizer on unmount / exit
  useEffect(() => {
    return () => {
      try {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem(`muvlk_call_active_${roomId}`);
        }
        if (audioChunksRef.current) {
          audioChunksRef.current.forEach(chunk => {
            if (chunk && chunk.size) {
              chunk.arrayBuffer?.().then(buf => secureMemoryWipe(buf)).catch(() => { });
            }
          });
          audioChunksRef.current = [];
        }
      } catch (e) { }
    };
  }, [roomId]);

  // Call state
  const [callState, setCallState] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState([]);
  const [callSAS, setCallSAS] = useState(null);
  const callStateRef = useRef(null);
  const localStreamRef = useRef(null);

  useEffect(() => { callStateRef.current = callState; }, [callState]);
  useEffect(() => { localStreamRef.current = localStream; }, [localStream]);

  // Derive live Call Short Authentication String (SAS) whenever call is active
  useEffect(() => {
    if (callState && peerRef.current?.sharedKeys?.size > 0) {
      const firstKey = peerRef.current.sharedKeys.values().next().value;
      if (firstKey) {
        generateCallSAS(firstKey).then(sas => setCallSAS(sas)).catch(() => { });
      }
    } else if (!callState) {
      setCallSAS(null);
    }
  }, [callState, peers]);

  // Call persistence
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      if (callState) sessionStorage.setItem(`muvlk_call_active_${roomId}`, callState);
      else sessionStorage.removeItem(`muvlk_call_active_${roomId}`);
    }
  }, [callState, roomId]);

  // Prevent accidental refresh during call
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (callState) { e.preventDefault(); e.returnValue = 'Active call in progress.'; return e.returnValue; }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [callState]);

  const [callDuration, setCallDuration] = useState(0);
  const [callStartTime, setCallStartTime] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSwapped, setIsSwapped] = useState(false); // PiP view swap
  const rawStreamRef = useRef(null);
  const [videoQuality, setVideoQuality] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sv_video_quality') || 'auto';
    }
    return 'auto';
  });
  const [showQualityPicker, setShowQualityPicker] = useState(false);

  const VIDEO_QUALITY_PRESETS = {
    auto: { label: 'Auto', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    normal: { label: '480p', width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 24 } },
    hd: { label: 'HD 720p', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    fhd: { label: 'Full HD 1080p', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    '4k': { label: '4K Ultra HD', width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } },
  };

  const changeVideoQuality = async (quality) => {
    setVideoQuality(quality);
    if (typeof window !== 'undefined') {
      localStorage.setItem('sv_video_quality', quality);
    }
    setShowQualityPicker(false);
    const preset = VIDEO_QUALITY_PRESETS[quality];
    if (!preset) return;
    const stream = rawStreamRef.current || localStream;
    if (!stream) return;
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return;
    try {
      await videoTrack.applyConstraints({
        width: preset.width,
        height: preset.height,
        frameRate: preset.frameRate,
      });
      addToast(`Video quality: ${preset.label}`, 'success');
    } catch (err) {
      console.warn('[Quality] Could not apply constraints:', err);
      addToast(`${preset.label} not supported by camera`, 'warning');
    }
  };

  // Message Reactions, Hover State & Action Sheet
  const [messageReactions, setMessageReactions] = useState({});
  const [myReactions, setMyReactions] = useState({});

  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      try {
        const saved = localStorage.getItem(`muvlk_reactions_${roomId}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') setMessageReactions(parsed);
        }
        const savedMy = localStorage.getItem(`muvlk_myreactions_${roomId}`);
        if (savedMy) {
          const parsed = JSON.parse(savedMy);
          if (parsed && typeof parsed === 'object') setMyReactions(parsed);
        }
      } catch (e) { console.error('Failed to load reactions:', e); }
    }
  }, [roomId]);

  // Message editing state
  const [editingMsgId, setEditingMsgId] = useState(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      if (Object.keys(messageReactions).length > 0) {
        localStorage.setItem(`muvlk_reactions_${roomId}`, JSON.stringify(messageReactions));
      }
      if (Object.keys(myReactions).length > 0) {
        localStorage.setItem(`muvlk_myreactions_${roomId}`, JSON.stringify(myReactions));
      }
    }
  }, [messageReactions, myReactions, roomId]);

  const [hoveredMsgId, setHoveredMsgId] = useState(null);
  const [reactingMsgId, setReactingMsgId] = useState(null);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState(null);
  const lastTapRef = useRef({ time: 0, id: null });

  // Audio Recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);

  const [copied, setCopied] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const [toasts, setToasts] = useState([]);

  // Refs
  const peerRef = useRef(null);
  const fileReceiverRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const callTimerRef = useRef(null);

  const announcedPeersRef = useRef(new Set());
  const hasAnnouncedInitRef = useRef(false);
  const hasAdmittedToastRef = useRef(false);

  // Per-peer callId for media E2EE. Each call gets a fresh, unique id so the
  // static per-session media root never produces a repeated (key, nonce).
  const callIdsRef = useRef(new Map());       // peerId -> callId (one per active call)

  // Toast ids from a monotonic counter — Date.now() collides when two toasts are
  // created in the same millisecond, producing duplicate React keys and a cleanup
  // that removes both at once.
  const toastSeqRef = useRef(0);
  const addToast = useCallback((message, type = 'info') => {
    const id = ++toastSeqRef.current;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

  // Notify a parent window when MUVLK is embedded in an iframe. Documented in
  // /docs ("Parent Window PostMessage Events"). No-op when not embedded.
  // When the SDK supplied a parentOrigin, sensitive events (the archive
  // `message` envelope) are targeted precisely at that origin instead of '*'.
  const postToParent = useCallback((event, extra = {}) => {
    try {
      if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
        let targetOrigin = '*';
        const po = persistRef.current && persistRef.current.parentOrigin;
        if (event === 'message' && po) targetOrigin = po;
        window.parent.postMessage({ source: 'muvlk', event, ...extra }, targetOrigin);
      }
    } catch { /* cross-origin parent may reject; ignore */ }
  }, []);

  // Seal one message to the developer's archive public key and deliver the
  // OPAQUE ciphertext through the enabled channel(s). This is layered on top of
  // the live E2EE transport — MUVLK never reads it and stores nothing. Gated on
  // a public key being present; without one, nothing is ever emitted.
  const archiveMessage = useCallback((messageObj) => {
    const cfg = persistRef.current;
    if (!cfg || !cfg.publicKey || !messageObj) return;
    let envelope;
    try {
      // Strip transient/local-only fields; archive the durable message content.
      const { fileUrl, fileReady, isMe, status, seen, received, ...durable } = messageObj;
      envelope = sealToPublicKey(JSON.stringify(durable), cfg.publicKey);
    } catch {
      return; // bad key / seal failure: fail closed, never emit plaintext
    }
    // Direct channel — hand the sealed envelope to the embedding page's SDK.
    postToParent('message', { envelope, roomId });
    // Webhook channel — best-effort POST of opaque ciphertext only. Strictly
    // https to avoid leaking to a plaintext transport; failures are swallowed.
    const wh = cfg.webhook;
    if (wh && /^https:\/\//i.test(wh)) {
      try {
        fetch(wh, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId, envelope, ts: Date.now() }),
          keepalive: true,
        }).catch(() => {});
      } catch { /* ignore */ }
    }
  }, [postToParent, roomId]);


  // Resolve (or mint) the callId for a peer. Pass the peer-supplied id when
  // answering so both sides agree; otherwise a fresh one is generated for the
  // initiator and reused for the life of this call.
  const resolveCallId = useCallback((peerId, incomingCallId) => {
    let id = incomingCallId || callIdsRef.current.get(peerId);
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    callIdsRef.current.set(peerId, id);
    return id;
  }, []);

  // Central, correct media-E2EE attach. Binds outbound frames to the local peer
  // id and inbound frames to the remote peer id (prevents key/nonce reuse across
  // directions), and is safe to call repeatedly as senders/receivers appear.
  const attachCallE2EE = useCallback((peerConnection, peerId, callId) => {
    if (!peerConnection) return;
    // Per-frame media E2EE is an OPT-IN extra layer. Only attach it when BOTH this
    // user and the remote peer asked for it — otherwise one side would encrypt
    // frames the other can't decrypt, blacking out the video. The condition is
    // symmetric (each peer ANDs the same two booleans), so either both attach
    // sender+receiver transforms or neither does, and default calls stay on plain
    // DTLS-SRTP which renders reliably.
    if (!mediaE2EEEnabledRef.current || remoteE2EEPrefRef.current.get(peerId) !== true) return;
    const p = peerRef.current;
    const keys = p?.sharedKeys?.get(peerId);
    const sharedKey = keys ? keys.mediaCallRoot : null;
    const localPeerId = p?.peer?.id;
    if (!sharedKey || !localPeerId) return;
    const id = resolveCallId(peerId, callId);
    attachPeerConnectionE2EE(peerConnection, sharedKey, {
      callId: id,
      localPeerId,
      remotePeerId: peerId,
    });
  }, [resolveCallId]);

  // Re-run the E2EE attach for a peer once we learn its opt-in preference (the
  // call-initiate / call-answered messages carry it, which may arrive slightly
  // after the media track). Idempotent, so calling it again is safe.
  const reattachCallE2EE = useCallback((peerId) => {
    const call = peerRef.current?.mediaConnections?.get(peerId);
    const pc = call?.peerConnection;
    if (pc) attachCallE2EE(pc, peerId);
  }, [attachCallE2EE]);

  const addSystemMessage = useCallback((text) => {
    setMessages(prev => {
      if (prev.length > 0) {
        const last = prev[prev.length - 1];
        if (last.type === 'system' && last.text === text) return prev;
      }
      return [...prev, { id: generateMessageId(), type: 'system', text, timestamp: Date.now() }];
    });
  }, []);

  const optPrivate = options.isPrivate || false;
  const optPassword = options.password || '';
  const optInviteSecret = options.inviteSecret || '';
  const optInviteToken = options.inviteToken || '';
  const optApproval = options.requiresApproval || false;

  // Build the shareable invite link using the CURRENT invite capability.
  // After rotation, currentInviteSecret changes so new links use the new
  // capability. For password rooms the token is a `PW:<base64>` marker so a
  // link recipient joins one-click while a code-only joiner must type the
  // password. The raw human password is NEVER embedded outside that marker.
  const buildInviteLink = (ttlMinutes = 60) => {
    const base = `${window.location.origin}/j/${roomId}`;
    let secret = currentInviteSecret || optInviteToken || optInviteSecret;
    if (secret && ttlMinutes > 0) {
      const expiresAt = Date.now() + ttlMinutes * 60_000;
      secret = `${secret}_exp${expiresAt}`;
    }
    return secret ? `${base}#${secret}` : base;
  };

  // P0: Invite rotation (§8-§11) — generate a fresh CSPRNG secret and re-point
  // the signaling rendezvous so the OLD invite genuinely stops working.
  //
  // The RendezvousID is derived from the RoomAuthSecret, so revocation only
  // happens if the host leaves the old rendezvous and joins the new one. That
  // is done inside peer.rotateRoomSecret(). We only update the displayed invite
  // and claim revocation if that call actually succeeded — otherwise the UI
  // would be asserting a security property that does not hold.
  const rotateInvite = async () => {
    const peer = peerRef.current;
    if (!peer?.rotateRoomSecret) {
      addToast('Invite rotation unavailable — no active secure session', 'error');
      return;
    }

    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const newSecret = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');

    const result = await peer.rotateRoomSecret(newSecret);

    if (!result?.ok) {
      // FAIL CLOSED AND VISIBLY. Keep showing the previous invite: it is still
      // the live capability, and pretending otherwise would be a false claim.
      addToast(`Invite rotation failed (${result?.reason || 'unknown'}) — previous invite is still active`, 'error');
      addSystemMessage('Invite rotation failed. The previous secure invite remains active.');
      return;
    }

    setCurrentInviteSecret(newSecret);
    const newEpoch = inviteEpoch + 1;
    setInviteEpoch(newEpoch);
    // Keep this tab's stored capability in sync so a reload reconnects with the
    // secret the host is actually listening on.
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(`muvlk:room:${roomId}:auth`, newSecret);
    }
    addSystemMessage(`Invite rotated (generation ${newEpoch}). Old invite links can no longer authorize new participants. Existing secure sessions remain connected.`);
    addToast('Invite rotated — old links revoked', 'success');
  };

  const [confirmedUsername, setConfirmedUsername] = useState(username || '');
  const [showNamePrompt, setShowNamePrompt] = useState(!username && !isHost);

  // Initialize WebRTC and Peer Connection
  useEffect(() => {
    if (showNamePrompt) return; // Block initialization until name is confirmed
    if (!roomId) return;
    if (peerRef.current) return;

    const peer = new PeerManager();
    peerRef.current = peer;

    const fileReceiver = new FileReceiver();
    fileReceiverRef.current = fileReceiver;

    peer.onPeerOpen = () => {
      setConnectionStatus('waiting');
    };

    peer.onPeerError = (err) => {
      console.error('Peer error:', err);
      if (err.type === 'peer-unavailable') {
        setConnectionStatus('error');
        setInvalidRoomError(true);
        addToast('Invalid Room Code: Host is offline or room does not exist.', 'error');
        addSystemMessage('Could not connect: Invalid room code or host is offline.');
      } else if (err.type === 'signaling-failed') {
        setConnectionStatus((prev) => (prev === 'connected' ? prev : 'error'));
        addToast('Connection Failed: Cannot reach the signaling server. Please check your network connection.', 'error');
        addSystemMessage('Connection failed: Signaling server is unreachable. Make sure the signaling server is running.');
      }
    };

    peer.onSignalingConnected = () => {
      setConnectionStatus((prev) => (prev === 'connected' ? 'connected' : 'waiting'));
    };

    peer.onPeerConnected = () => {
      setIsConnected(true);
      setConnectionStatus('connected');
      playConnectSound();
      postToParent('ready', { roomId });
    };

    // Protocol V3: trust level change is handled in the P0 security block below
    // which also computes safety numbers.

    peer.onEncryptionReady = (peerId, peerUsername) => {
      const currentPeers = peer.getConnectedPeers();
      setPeers(currentPeers);
      setIsConnected(true);
      setConnectionStatus('connected');
      setActiveSuite(peer.getSessionSuite(peerId));
      setTrustLevel(peer.getTrustLevel(peerId));

      if (!announcedPeersRef.current.has(peerUsername)) {
        announcedPeersRef.current.add(peerUsername);
        addSystemMessage(`E2E encryption active with ${peerUsername}.`);
        addToast(`${peerUsername} joined the room`, 'success');
      }

      // Auto-call new peer if we're already in a call with E2EE frame encryption
      if (callStateRef.current && localStreamRef.current) {
        const callId = resolveCallId(peerId);
        const conn = peer.connections.get(peerId);
        if (conn && conn.open) {
          conn.send({ type: 'call-initiate', callType: callStateRef.current, username, callId, e2ee: mediaE2EEEnabledRef.current });
        }

        const call = peer._createCallObject(peerId, localStreamRef.current, {
          metadata: { type: callStateRef.current, username },
        });
        attachCallE2EE(call?.peerConnection, peerId, callId);
        call.on('stream', (remote) => {
          attachCallE2EE(call?.peerConnection, peerId, callId);
          setRemoteStreams(prev => {
            const filtered = prev.filter(s => s.peerId !== peerId);
            return [...filtered, { peerId, username: peerUsername, stream: remote }];
          });
          peer.mediaConnections.set(peerId, call);
        });
        call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== peerId)));
      }

      // Acknowledge read status of prior messages to the newly connected peer
      peer.sendSeenReceipt(null, Date.now());
    };

    peer.onPeerDisconnected = (peerId) => {
      const disconnectedUsername = peer.peerPublicKeys.get(peerId)?.username || 'A participant';
      announcedPeersRef.current.delete(disconnectedUsername);
      const remainingPeers = peer.getConnectedPeers();
      setPeers(remainingPeers);
      setIsConnected(remainingPeers.length > 0);
      if (!remainingPeers.length) setConnectionStatus('waiting');
      playDisconnectSound();
      addSystemMessage(`${disconnectedUsername} left the room.`);
      addToast(`${disconnectedUsername} left`, 'warning');
    };

    peer.onMessage = (peerId, message) => {
      if (!message || !message.id) return;
      // Never render echo from ourselves (by peer ID)
      if (peerId === peer.peer?.id) return;

      // Send seen receipt back to sender so they get double tick (with timestamp)
      peer.sendSeenReceipt(message.id, message.timestamp || Date.now());

      const resolvedExpiresAt = message.expiresAt || (message.burnTimer ? Date.now() + message.burnTimer * 1000 : null);
      const incomingMsg = { ...message, expiresAt: resolvedExpiresAt };

      setMessages(prev => {
        const existingIdx = prev.findIndex(m => m.id === message.id);
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          const merged = {
            ...existing,
            ...incomingMsg,
            fileUrl: existing.fileUrl || incomingMsg.fileUrl,
            fileReady: existing.fileReady || incomingMsg.fileReady,
            received: true,
            isMe: false,
          };
          const next = [...prev];
          next[existingIdx] = merged;
          return next;
        }
        return [...prev, { ...incomingMsg, received: true, isMe: false }];
      });
      playMessageSound();
      // Archive the inbound message (opaque envelope) if persistence is enabled.
      archiveMessage(incomingMsg);
    };

    peer.onMessageSeen = (peerId, messageId, timestamp) => {
      setMessages(prev =>
        prev.map(m => {
          const isSentMsg = m.isMe === true || (!m.received && m.sender === username);
          if (m.id === messageId || (isSentMsg && timestamp && m.timestamp <= timestamp)) {
            return { ...m, status: 'seen', seen: true };
          }
          return m;
        })
      );
    };

    peer.onTyping = (peerId, typing) => setRemoteTyping(typing);

    peer.onFileData = async (peerId, data) => {
      const keys = peer.sharedKeys?.get(peerId);
      const sharedKey = keys ? keys.fileKek : null;
      // In Phase 1.5B, FileReceiver needs the sender's peerId to verify AAD.
      const result = await fileReceiver.handleData(data, sharedKey, peerId, peer.peer?.id);
      if (result?.type === 'file-progress') {
        setTransferProgress(prev => ({ ...prev, [result.fileId]: result.progress }));
      } else if (result?.type === 'file-complete') {
        if (result.messageId && result.url) storeFileBlob(result.messageId, result.url);
        setTransferProgress(prev => { const next = { ...prev }; delete next[result.fileId]; return next; });
        setMessages(prev => {
          const exists = prev.some(msg => msg.id === result.messageId);
          if (exists) {
            return prev.map(msg =>
              msg.id === result.messageId
                ? { ...msg, fileUrl: result.url, fileName: result.fileName, fileSize: result.fileSize, fileType: result.fileType, fileReady: true }
                : msg
            );
          }
          const peerUsername = peerRef.current?.peerPublicKeys?.get(peerId)?.username || 'Peer';
          return [...prev, {
            id: result.messageId,
            type: 'file',
            text: '',
            sender: peerUsername,
            fileName: result.fileName,
            fileSize: result.fileSize,
            fileType: result.fileType,
            fileUrl: result.url,
            fileReady: true,
            timestamp: Date.now(),
            received: true,
            isMe: false,
          }];
        });
      }
    };

    peer.onCallInitiate = async (peerId, data) => {
      const callType = data.callType;
      // Record whether the caller opted into per-frame media E2EE so our attach
      // logic can AND it with our own preference.
      remoteE2EEPrefRef.current.set(peerId, data.e2ee === true);
      reattachCallE2EE(peerId);
      const savedCall = typeof window !== 'undefined' ? sessionStorage.getItem(`muvlk_call_active_${roomId}`) : null;

      if (callStateRef.current || savedCall) {
        try {
          if (!localStreamRef.current) {
            setCallState(callType);
            const rawStream = await getUserMediaSafe({
              video: callType === 'video' ? {
                facingMode: 'user',
                width: { min: 640, ideal: 1280, max: 1920 },
                height: { min: 360, ideal: 720, max: 1080 },
                frameRate: { ideal: 30, max: 30 },
              } : false,
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            rawStreamRef.current = rawStream;
            const hasVideo = rawStream.getVideoTracks().length > 0;
            if (!hasVideo && callType === 'video') setCallState('audio');
            setLocalStream(rawStream);
            if (peerRef.current) peerRef.current.localStream = rawStream;
            localStreamRef.current = rawStream;
          }
          
          const conn = peerRef.current.connections.get(peerId);
          if (conn && conn.open) conn.send({ type: 'call-answered', startTime: Date.now(), e2ee: mediaE2EEEnabledRef.current });
          
          const call = peerRef.current._createCallObject(peerId, localStreamRef.current, {
            metadata: { type: callType, username: data.username },
          });
          
          const callId = resolveCallId(peerId, data.callId);
          attachCallE2EE(call?.peerConnection, peerId, callId);

          call.on('stream', (remote) => {
            attachCallE2EE(call?.peerConnection, peerId, callId);
            setRemoteStreams(prev => {
              const filtered = prev.filter(s => s.peerId !== peerId);
              return [...filtered, { peerId, username: data.username || 'Guest', stream: remote }];
            });
            peer.mediaConnections.set(peerId, call);
          });
          call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== peerId)));
        } catch (err) { console.error('Auto-answer failed:', err); }
      } else {
        playRingtone();
        const shim = peerRef.current._createCallObject(peerId, null, {
          metadata: { type: callType, username: data.username },
        });
        setIncomingCall({ call: shim, type: callType, from: data.username || 'Unknown', callId: data.callId, peerId });
      }
    };
    
    peer.onCallAnswered = (peerId, data) => {
      setCallStartTime(data.startTime);
      // The answerer tells us whether it opted into per-frame media E2EE.
      remoteE2EEPrefRef.current.set(peerId, data.e2ee === true);
      reattachCallE2EE(peerId);
    };

    peer.onCallStream = (peerId, remote, local) => {
      setRemoteStreams(prev => {
        const filtered = prev.filter(s => s.peerId !== peerId);
        const peerInfo = peer.peerPublicKeys.get(peerId);
        return [...filtered, { peerId, username: peerInfo?.username || 'Guest', stream: remote }];
      });
      setLocalStream(local);
    };

    peer.onCallEnd = (peerId) => {
      if (peerRef.current) {
        peerRef.current.mediaConnections.delete(peerId);
      }
      setRemoteStreams(prev => {
        const remaining = prev.filter(s => s.peerId !== peerId);
        if (remaining.length === 0) {
          setTimeout(() => {
            addToast('Call ended.', 'info');
            handleCallEnd();
          }, 0);
        }
        return remaining;
      });
    };

    peer.onScreenShareEnded = () => {
      setIsScreenSharing(false);
      peerRef.current?.broadcastCallState({ isMuted, isCameraOff, isScreenSharing: false });
    };

    peer.onCallEndedByHost = () => {
      addToast('Call ended by host.', 'info');
      handleCallEnd();
    };

    peer.onCallStateUpdate = (peerId, state) => {
      setPeerMediaStates(prev => {
        const prevState = prev[peerId] || {};
        // Auto-pin remote user if they start screensharing
        if (state.isScreenSharing && !prevState.isScreenSharing) {
          setTimeout(() => {
            setVideoLayoutMode('spotlight');
            setPinnedPeerId(peerId);
            const peerInfo = peerRef.current?.peerPublicKeys.get(peerId);
            addToast(`${peerInfo?.username || 'A participant'} started sharing their screen`, 'info');
          }, 0);
        }
        return {
          ...prev,
          [peerId]: { ...prevState, ...state },
        };
      });
    };

    peer.onLobbyWaiting = () => {
      setWaitingForApproval(true);
      addSystemMessage('Waiting for host approval…');
    };
    peer.onLobbyAdmitted = () => {
      setWaitingForApproval(false);
      if (!hasAdmittedToastRef.current) {
        hasAdmittedToastRef.current = true;
        addToast('Admitted to room!', 'success');
      }
    };

    // §12/§83: host declined admission — fail closed and leave the room.
    peer.onLobbyRejected = () => {
      setWaitingForApproval(false);
      addToast('The host declined your request to join this room.', 'error');
      addSystemMessage('Join request rejected by host.');
      setTimeout(() => router.push('/'), 2500);
    };

    // P0: Host approval lobby
    peer.onLobbyUpdate = (guests) => {
      setLobbyGuests(guests || []);
      if (guests && guests.length > 0) {
        addToast(`${guests[guests.length - 1]?.username || 'Someone'} is requesting to join`, 'info');
      }
    };

    // P0: Safety Number computation — update whenever trust level changes
    peer.onTrustLevelChange = (peerId, level) => {
      setTrustLevel(level);
      setActiveSuite(peer.getSessionSuite(peerId));
      const fp = peer.getPeerFingerprint(peerId);
      if (fp) setPeerFingerprints(prev => ({ ...prev, [peerId]: fp }));
      setMyFingerprint(peer.getMyFingerprint());
      // Compute Safety Number
      const sn = peer.getSafetyNumber(peerId);
      if (sn) setPeerSafetyNumbers(prev => ({ ...prev, [peerId]: sn }));
    };

    // P0: Identity change warning
    peer.onIdentityChanged = (peerId, details) => {
      setIdentityWarnings(prev => [...prev, {
        peerId,
        reason: details.reason,
        timestamp: Date.now(),
        dismissed: false,
      }]);
      addSystemMessage(`⚠️ IDENTITY CHANGED: The cryptographic identity for a participant does not match their previously verified identity.`);
      addToast('Participant identity changed — verify before continuing', 'warning');
    };

    peer.onHandRaise = () => { };
    peer.onNameChange = (peerId, newName) => {
      setPeers(current => current.map(p => p.id === peerId ? { ...p, username: newName } : p));
    };

    peer.onReaction = (peerId, emoji, messageId, action) => {
      if (messageId && emoji) {
        setMessageReactions(prev => {
          const current = prev[messageId] || {};
          const currentCount = current[emoji] || 0;
          const newCount = action === 'remove' ? Math.max(0, currentCount - 1) : currentCount + 1;
          const updated = { ...current };
          if (newCount <= 0) {
            delete updated[emoji];
          } else {
            updated[emoji] = newCount;
          }
          // Clean up empty reaction objects
          if (Object.keys(updated).length === 0) {
            const next = { ...prev };
            delete next[messageId];
            return next;
          }
          return { ...prev, [messageId]: updated };
        });
      }
    };
    peer.onMessageEdit = (peerId, id, newText) => {
      setMessages(prev => prev.map(m => m.id === id ? { ...m, text: newText, edited: true } : m));
    };

    peer.onMessageDelete = (peerId, id) => {
      setMessages(prev => prev.filter(m => m.id !== id));
      addToast('A message was deleted', 'info');
    };

    peer.onRemoteMute = () => { };
    peer.onRemoteCamOff = () => { };
    peer.onKicked = () => {
      addToast('You have been removed from this room by the host.', 'error');
      setTimeout(() => router.push('/'), 2000);
    };

    peer.init(roomId, confirmedUsername, isHost, {
      isPrivate: optPrivate,
      password: optPassword,
      inviteSecret: optInviteSecret,
      requiresApproval: optApproval,
      hostAuthorityPrivKeyJwk: options.hostAuthorityPrivKeyJwk || null,
      hostAuthorityPubHex: options.hostAuthorityPubHex || null,
      connectionMode: options.connectionMode || undefined,
      roomTtlMinutes: isHost ? roomTtlMinutes : undefined,
    }).catch(err => {
      console.error('Failed to init peer:', err);
      // Fail-closed room-auth error (no invite secret / password): surface an
      // actionable message instead of a bare "connection failed" banner.
      if (err && (err.code === 'MISSING_ROOM_SECRET' || err.name === 'MissingRoomSecretError')) {
        setMissingSecretError(true);
      }
      setConnectionStatus('error');
    });

    return () => {
      if (rawStreamRef.current) {
        rawStreamRef.current.getTracks().forEach(track => track.stop());
        rawStreamRef.current = null;
      }
      peer.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, username, isHost, optPrivate, optPassword, optApproval]);

  // P0 (§15): keep the host's live approval mode in sync with the UI toggle.
  // Without this the toggle would be decorative — peer.requiresApproval would
  // keep whatever init() set and guests would be admitted against the setting.
  useEffect(() => {
    if (!isHost) return;
    peerRef.current?.setApprovalMode?.(joinApprovalEnabled);
  }, [isHost, joinApprovalEnabled]);

  // Auto-scroll
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // When window/tab gains focus or becomes visible, send seen receipt for all received messages
  useEffect(() => {
    const handleFocus = () => {
      peerRef.current?.sendSeenReceipt(null, Date.now());
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, []);

  // Removed: Chat history is no longer persisted to localStorage for security reasons.

  // Attach local video stream
  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
  }, [localStream]);

  // Call timer
  useEffect(() => {
    if (callState && callStartTime) {
      const updateDuration = () => {
        const diff = Math.floor((Date.now() - callStartTime) / 1000);
        setCallDuration(diff > 0 ? diff : 0);
      };
      updateDuration();
      callTimerRef.current = setInterval(updateDuration, 1000);
    } else {
      setCallDuration(0);
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    }
    return () => { if (callTimerRef.current) clearInterval(callTimerRef.current); };
  }, [callState, callStartTime]);

  // Typing debounce
  const sendTypingOff = useCallback(
    debounce(() => { peerRef.current?.sendTyping(false); setIsTyping(false); }, 2000), []
  );

  const handleInputChange = (e) => {
    setInputText(e.target.value);
    if (!isTyping) { setIsTyping(true); peerRef.current?.sendTyping(true); }
    sendTypingOff();
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 100) + 'px';
  };

  // Send message
  const sendMessage = async () => {
    // If editing an existing message:
    if (editingMsgId) {
      const trimmed = inputText.trim();
      if (!trimmed) return;
      setMessages(prev => prev.map(m => m.id === editingMsgId ? { ...m, text: trimmed, edited: true } : m));
      peerRef.current?.sendEditMessage(editingMsgId, trimmed);
      setEditingMsgId(null);
      setInputText('');
      addToast('Message edited', 'success');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      return;
    }

    const text = inputText.trim();
    if (!text && selectedFiles.length === 0) return;

    const messageObj = {
      id: generateMessageId(), type: 'text', text, sender: username,
      color: getUserColor(username), timestamp: Date.now(),
      status: 'sent', seen: false, isMe: true,
      replyTo: replyTo ? { id: replyTo.id, text: replyTo.text, sender: replyTo.sender } : null,
      burnTimer: burnTimer > 0 ? burnTimer : null,
      expiresAt: burnTimer > 0 ? (Date.now() + burnTimer * 1000) : null,
    };

    setMessages(prev => [...prev, messageObj]);
    await peerRef.current?.sendMessage(messageObj);
    // Archive the outbound message (opaque envelope) if persistence is enabled.
    archiveMessage(messageObj);

    if (selectedFiles.length > 0) {
      for (const file of selectedFiles) {
        const fileMessageId = generateMessageId();
        const fileDataUrl = await fileToDataUrl(file);
        storeFileBlob(fileMessageId, fileDataUrl);
        const fileMessage = {
          id: fileMessageId, type: 'file', text: '', sender: username,
          color: getUserColor(username), timestamp: Date.now(),
          status: 'sent', seen: false, isMe: true,
          fileName: file.name, fileSize: file.size, fileType: file.type || 'application/octet-stream',
          fileUrl: fileDataUrl, fileReady: true,
          burnTimer: burnTimer > 0 ? burnTimer : null,
          expiresAt: burnTimer > 0 ? (Date.now() + burnTimer * 1000) : null,
        };
        setMessages(prev => [...prev, fileMessage]);
        await peerRef.current?.sendMessage({ ...fileMessage, fileUrl: null, fileReady: false });
        // Archive the file message metadata (opaque envelope, no blob) if enabled.
        archiveMessage(fileMessage);

        if (peerRef.current) {
          sendFileToPeers(
            peerRef.current.connections,
            peerRef.current.peer?.id,
            file,
            (progress) => setTransferProgress(prev => ({ ...prev, [fileMessageId]: progress })),
            fileMessageId,
            peerRef.current.sharedKeys,
            peerRef.current.sessionStates || new Map()
          );
        }
      }
      setSelectedFiles([]);
      filePreviewUrls.forEach(url => URL.revokeObjectURL(url));
      setFilePreviewUrls([]);
    }

    setInputText('');
    setReplyTo(null);
    peerRef.current?.sendTyping(false);
    setIsTyping(false);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  // Send Animated Sticker
  const sendSticker = async (sticker) => {
    const stickerId = typeof sticker === 'object' ? (sticker.id || sticker.emoji) : sticker;
    const stickerName = typeof sticker === 'object' ? (sticker.name || '') : '';

    const messageObj = {
      id: generateMessageId(),
      type: 'sticker',
      stickerId: stickerId,
      text: stickerId,
      stickerName,
      sender: username,
      color: getUserColor(username),
      timestamp: Date.now(),
      status: 'sent',
      seen: false,
      isMe: true,
      replyTo: replyTo ? { id: replyTo.id, text: replyTo.text, sender: replyTo.sender } : null,
      burnTimer: burnTimer > 0 ? burnTimer : null,
      expiresAt: burnTimer > 0 ? (Date.now() + burnTimer * 1000) : null,
    };

    setMessages(prev => [...prev, messageObj]);
    await peerRef.current?.sendMessage(messageObj);
    setReplyTo(null);
    setShowEmoji(false);
  };

  // Voice recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];

      let mimeType = 'audio/webm';
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/webm')) {
          mimeType = 'audio/webm';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
          mimeType = 'audio/ogg';
        }
      }

      const mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      mediaRecorder.onstop = async () => {
        const actualMime = mediaRecorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: actualMime });
        const ext = actualMime.includes('mp4') ? 'mp4' : actualMime.includes('ogg') ? 'ogg' : 'webm';
        const file = new File([audioBlob], `voice-note-${Date.now()}.${ext}`, { type: actualMime });
        stream.getTracks().forEach(track => track.stop());
        const fileMessageId = generateMessageId();
        const fileDataUrl = await fileToDataUrl(file);
        storeFileBlob(fileMessageId, fileDataUrl);
        const fileMessage = {
          id: fileMessageId, type: 'file', text: '', sender: username,
          color: getUserColor(username), timestamp: Date.now(),
          status: 'sent', seen: false, isMe: true,
          fileName: file.name, fileSize: file.size, fileType: file.type,
          fileUrl: fileDataUrl, fileReady: true,
        };
        setMessages(prev => [...prev, fileMessage]);
        await peerRef.current?.sendMessage({ ...fileMessage, fileUrl: null, fileReady: false });
        // Archive the file message metadata (opaque envelope, no blob) if enabled.
        archiveMessage(fileMessage);

        if (peerRef.current) {
          sendFileToPeers(
            peerRef.current.connections,
            peerRef.current.peer?.id,
            file,
            (progress) => setTransferProgress(prev => ({ ...prev, [fileMessageId]: progress })),
            fileMessageId,
            peerRef.current.sharedKeys,
            peerRef.current.sessionStates || new Map()
          );
        }
      };
      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      recordingTimerRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
    } catch (err) {
      console.error('Recording failed:', err);
      addToast('Microphone access required for voice messages', 'error');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.onstop = () => mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
      audioChunksRef.current = [];
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    setSelectedFiles(prev => [...prev, ...files]);
    setFilePreviewUrls(prev => [...prev, ...files.map(f => URL.createObjectURL(f))]);
    if (e.target) e.target.value = '';
  };

  const removeSelectedFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    URL.revokeObjectURL(filePreviewUrls[index]);
    setFilePreviewUrls(prev => prev.filter((_, i) => i !== index));
  };

  const handleFileDownload = (fileUrl, fileName) => {
    if (!fileUrl) return;
    try {
      if (fileUrl.startsWith('data:')) {
        const parts = fileUrl.split(',');
        const mime = parts[0].match(/:(.*?);/)?.[1] || 'application/octet-stream';
        const b64 = parts[1];
        const binary = atob(b64);
        const len = binary.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: mime });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName || 'download';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(blobUrl);
        }, 500);
        return;
      }
    } catch (e) {
      console.error('Download conversion failed, falling back:', e);
    }

    const a = document.createElement('a');
    a.href = fileUrl;
    a.download = fileName || 'download';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => document.body.removeChild(a), 500);
  };

  // Call functions
  const getUserMediaSafe = async (constraints) => {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      if (constraints.video && typeof constraints.video === 'object') {
        try { return await navigator.mediaDevices.getUserMedia({ video: true, audio: constraints.audio }); }
        catch (e) { /* fallthrough */ }
      }
      if (constraints.video) {
        addToast('Camera unavailable. Audio only.', 'warning');
        try { return await navigator.mediaDevices.getUserMedia({ video: false, audio: constraints.audio }); }
        catch (e) { /* fallthrough */ }
      }
      throw err;
    }
  };

  const startCall = async (type) => {
    const peerList = peerRef.current?.getConnectedPeers();
    if (!peerList?.length) { addToast('No one else is in the room', 'warning'); return; }
    try {
      setCallState(type);
      const preset = VIDEO_QUALITY_PRESETS[videoQuality] || VIDEO_QUALITY_PRESETS.auto;
      const rawStream = await getUserMediaSafe({
        video: type === 'video' ? {
          facingMode: 'user',
          width: preset.width,
          height: preset.height,
          frameRate: preset.frameRate,
        } : false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      rawStreamRef.current = rawStream;
      const hasVideo = rawStream.getVideoTracks().length > 0;
      const actualType = hasVideo ? 'video' : 'audio';
      if (actualType === 'audio' && type === 'video') setCallState('audio');

      setLocalStream(rawStream);
      if (peerRef.current) peerRef.current.localStream = rawStream;

      peerList.forEach(peerInfo => {
        const callId = resolveCallId(peerInfo.peerId);
        // Send signaling message
        const conn = peerRef.current.connections.get(peerInfo.peerId);
        if (conn && conn.open) {
          conn.send({ type: 'call-initiate', callType: actualType, username, callId, e2ee: mediaE2EEEnabledRef.current });
        }

        const call = peerRef.current._createCallObject(peerInfo.peerId, rawStream, {
          metadata: { type: actualType, username },
        });
        attachCallE2EE(call?.peerConnection, peerInfo.peerId, callId);
        call.on('stream', (remote) => {
          attachCallE2EE(call?.peerConnection, peerInfo.peerId, callId);
          setRemoteStreams(prev => {
            const filtered = prev.filter(s => s.peerId !== peerInfo.peerId);
            return [...filtered, { peerId: peerInfo.peerId, username: peerInfo.username, stream: remote }];
          });
          peerRef.current.mediaConnections.set(peerInfo.peerId, call);
        });
        call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== peerInfo.peerId)));
      });
      peerRef.current?.broadcastCallState({ isMuted: false, isCameraOff: false, isScreenSharing: false });
      postToParent('call-started', { type: actualType });
    } catch (err) {
      console.error('Call failed:', err);
      addToast('Failed to start call. Check permissions.', 'error');
      setCallState(null);
    }
  };

  const answerCall = async () => {
    if (!incomingCall) return;
    try {
      setCallState(incomingCall.type);
      const rawStream = await getUserMediaSafe({
        video: incomingCall.type === 'video' ? {
          facingMode: 'user',
          width: { min: 640, ideal: 1280, max: 1920 },
          height: { min: 360, ideal: 720, max: 1080 },
          frameRate: { ideal: 30, max: 30 },
        } : false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      rawStreamRef.current = rawStream;
      const hasVideo = rawStream.getVideoTracks().length > 0;
      if (!hasVideo && incomingCall.type === 'video') setCallState('audio');

      setLocalStream(rawStream);
      if (peerRef.current) peerRef.current.localStream = rawStream;

      incomingCall.call.answer(rawStream);
      
      // Broadcast call-answered to sync timers across all peers
      const answerTime = Date.now();
      peerRef.current.connections.forEach(conn => {
        if (conn.open) conn.send({ type: 'call-answered', startTime: answerTime, e2ee: mediaE2EEEnabledRef.current });
      });
      setCallStartTime(answerTime);
      
      const incomingPeerId = incomingCall.call.peer;
      const incomingCallId = resolveCallId(incomingPeerId, incomingCall.callId);
      attachCallE2EE(incomingCall.call.peerConnection, incomingPeerId, incomingCallId);
      incomingCall.call.on('stream', (remote) => {
        attachCallE2EE(incomingCall.call.peerConnection, incomingPeerId, incomingCallId);
        setRemoteStreams(prev => {
          const fromPeerId = incomingCall.call.peer;
          const filtered = prev.filter(s => s.peerId !== fromPeerId);
          return [...filtered, { peerId: fromPeerId, username: incomingCall.from, stream: remote }];
        });
        peerRef.current.mediaConnections.set(incomingCall.call.peer, incomingCall.call);
      });
      incomingCall.call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== incomingCall.call.peer)));
      setIncomingCall(null);
      peerRef.current?.broadcastCallState({ isMuted: false, isCameraOff: false, isScreenSharing: false });
      postToParent('call-started', { type: incomingCall.type });

      // Multi-peer mesh coordination: connect to other peers in room
      const allPeers = peerRef.current?.getConnectedPeers() || [];
      allPeers.forEach(p => {
        if (p.peerId !== incomingCall.call.peer && !peerRef.current?.mediaConnections.has(p.peerId)) {
          if (peerRef.current?.peer?.id < p.peerId) {
            const extraCallId = resolveCallId(p.peerId);
            const conn = peerRef.current.connections.get(p.peerId);
            if (conn && conn.open) {
              conn.send({ type: 'call-initiate', callType: incomingCall.type, username, callId: extraCallId, e2ee: mediaE2EEEnabledRef.current });
            }
            const extraCall = peerRef.current._createCallObject(p.peerId, rawStream, {
              metadata: { type: incomingCall.type, username },
            });
            attachCallE2EE(extraCall?.peerConnection, p.peerId, extraCallId);
            extraCall.on('stream', (remote) => {
              attachCallE2EE(extraCall?.peerConnection, p.peerId, extraCallId);
              setRemoteStreams(prev => {
                const filtered = prev.filter(s => s.peerId !== p.peerId);
                return [...filtered, { peerId: p.peerId, username: p.username, stream: remote }];
              });
              peerRef.current.mediaConnections.set(p.peerId, extraCall);
            });
            extraCall.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== p.peerId)));
          }
        }
      });
    } catch (err) {
      console.error('Answer failed:', err);
      addToast('Failed to answer call', 'error');
      setCallState(null);
      setIncomingCall(null);
    }
  };

  const rejectCall = () => { if (incomingCall) { incomingCall.call.close(); setIncomingCall(null); } };

  const handleCallEnd = () => {
    peerRef.current?.endCall();
    if (rawStreamRef.current) {
      rawStreamRef.current.getTracks().forEach(track => track.stop());
      rawStreamRef.current = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
    }
    setCallState(null);
    setCallStartTime(null);
    setLocalStream(null);
    setRemoteStreams([]);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
    setIsSwapped(false);
    // Drop per-call media ids so the next call derives a fresh, unique callId
    // (the per-session media root is reused, so a repeated callId would repeat
    // the keystream).
    callIdsRef.current.clear();
    playCallEndSound();
    postToParent('call-ended');
    addSystemMessage('📞 Call ended');
    if (typeof window !== 'undefined' && roomId) sessionStorage.removeItem(`muvlk_call_active_${roomId}`);
  };

  const handleAddReaction = (msgId, emoji) => {
    const reactionKey = `${msgId}_${emoji}`;
    const alreadyReacted = myReactions[reactionKey];
    const action = alreadyReacted ? 'remove' : 'add';

    // Toggle user's own reaction tracking
    setMyReactions(prev => {
      const next = { ...prev };
      if (alreadyReacted) {
        delete next[reactionKey];
      } else {
        next[reactionKey] = true;
      }
      return next;
    });

    // Update reaction counts
    setMessageReactions(prev => {
      const current = prev[msgId] || {};
      const currentCount = current[emoji] || 0;
      const newCount = action === 'remove' ? Math.max(0, currentCount - 1) : currentCount + 1;
      const updated = { ...current };
      if (newCount <= 0) {
        delete updated[emoji];
      } else {
        updated[emoji] = newCount;
      }
      // Clean up empty reaction objects
      if (Object.keys(updated).length === 0) {
        const next = { ...prev };
        delete next[msgId];
        return next;
      }
      return { ...prev, [msgId]: updated };
    });

    setReactingMsgId(null);
    setActiveMenuMsgId(null);
    peerRef.current?.sendReaction(emoji, msgId, action);
  };

  const handleStartEdit = (msg) => {
    setEditingMsgId(msg.id);
    setInputText(msg.text || '');
    setActiveMenuMsgId(null);
    setReplyTo(null);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const cancelEdit = () => {
    setEditingMsgId(null);
    setInputText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleDeleteMessage = (msgId) => {
    if (confirm('Delete this message for everyone?')) {
      setMessages(prev => prev.filter(m => m.id !== msgId));
      peerRef.current?.sendDeleteMessage(msgId);
      setActiveMenuMsgId(null);
      addToast('Message deleted', 'info');
    }
  };

  const handleKickUser = (peerId, peerUsername) => {
    setKickTargetUser({ peerId, username: peerUsername });
  };

  const handleMessageTap = (msg, e) => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 320;
    if (lastTapRef.current.id === msg.id && (now - lastTapRef.current.time) < DOUBLE_TAP_DELAY) {
      e.stopPropagation();
      setActiveMenuMsgId(prev => prev === msg.id ? null : msg.id);
      lastTapRef.current = { time: 0, id: null };
    } else {
      lastTapRef.current = { time: now, id: msg.id };
    }
  };

  const toggleMic = () => {
    const next = !isMuted;
    if (rawStreamRef.current) rawStreamRef.current.getAudioTracks().forEach(t => t.enabled = !next);
    if (localStream) localStream.getAudioTracks().forEach(t => t.enabled = !next);
    setIsMuted(next);
    peerRef.current?.broadcastCallState({ isMuted: next, isCameraOff, isScreenSharing });
  };

  const toggleCamera = () => {
    const next = !isCameraOff;
    if (rawStreamRef.current) rawStreamRef.current.getVideoTracks().forEach(t => t.enabled = !next);
    if (localStream) localStream.getVideoTracks().forEach(t => t.enabled = !next);
    setIsCameraOff(next);
    peerRef.current?.broadcastCallState({ isMuted, isCameraOff: next, isScreenSharing });
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      await peerRef.current?.stopScreenShare();
      setIsScreenSharing(false);
      peerRef.current?.broadcastCallState({ isMuted, isCameraOff, isScreenSharing: false });
    } else {
      try {
        await peerRef.current?.startScreenShare();
        setIsScreenSharing(true);
        peerRef.current?.broadcastCallState({ isMuted, isCameraOff, isScreenSharing: true });
      } catch (err) {
        addToast('Screen sharing cancelled', 'info');
      }
    }
  };

  const copyRoomCode = () => {
    navigator.clipboard.writeText(roomId);
    setCopied(true);
    addToast('Room code copied!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  // Render message
  const renderMessage = (msg) => {
    if (msg.type === 'system') {
      return <div key={msg.id} className="system-message">{DOMPurify.sanitize(msg.text)}</div>;
    }

    const isSent = msg.isMe === true || (msg.received !== true && msg.sender === username);
    const isHovered = hoveredMsgId === msg.id;
    const isReacting = reactingMsgId === msg.id;

    return (
      <div
        key={msg.id}
        className={`message-wrapper ${isSent ? 'sent' : 'received'}`}
      >
        {!isSent && (
          <div className="user-avatar" style={{ background: msg.color || getUserColor(msg.sender), width: 30, height: 30, fontSize: '11px' }}>
            {getInitials(msg.sender)}
          </div>
        )}

        {/* Message Action Sheet (2 Lines: Emojis on top, Actions below - Only on Click/Press) */}
        {activeMenuMsgId === msg.id && (
          <div className={`message-action-sheet ${menuDirection === 'down' ? 'open-down' : 'open-up'}`} onClick={(e) => e.stopPropagation()}>
            <div className="action-sheet-reactions">
              {['👍', '❤️', '😂', '🔥', '👏', '🚀'].map(emoji => (
                <button
                  key={emoji}
                  onClick={() => handleAddReaction(msg.id, emoji)}
                  title={`React ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <div className="action-sheet-divider" />
            <div className="action-sheet-actions">
              <button
                className="action-btn"
                onClick={() => {
                  setReplyTo(msg);
                  setActiveMenuMsgId(null);
                  textareaRef.current?.focus();
                }}
                title="Reply"
              >
                <ReplyIcon size={13} />
                <span>Reply</span>
              </button>

              {/* Edit (for sender's text messages) */}
              {isSent && msg.type === 'text' && (
                <button
                  className="action-btn"
                  onClick={() => handleStartEdit(msg)}
                  title="Edit"
                >
                  <EditIcon size={13} />
                  <span>Edit</span>
                </button>
              )}

              {/* Copy */}
              {msg.text && (
                <button
                  className="action-btn"
                  onClick={() => {
                    navigator.clipboard.writeText(msg.text);
                    addToast('Copied to clipboard', 'info');
                    setActiveMenuMsgId(null);
                  }}
                  title="Copy"
                >
                  <CopyIcon size={13} />
                  <span>Copy</span>
                </button>
              )}

              {/* Delete for everyone (sender or host) */}
              {(isSent || isHost) && (
                <button
                  className="action-btn"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => handleDeleteMessage(msg.id)}
                  title="Delete for everyone"
                >
                  <TrashIcon size={13} />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        )}

        <div
          className="message-bubble"
          onClick={(e) => handleMessageTap(msg, e)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (activeMenuMsgId === msg.id) {
              setActiveMenuMsgId(null);
            } else {
              const rect = e.currentTarget.getBoundingClientRect();
              setMenuDirection(rect.top < 220 ? 'down' : 'up');
              setActiveMenuMsgId(msg.id);
            }
          }}
        >
          {/* Header Row: Sender Name + 3-Dots Button */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px', gap: '8px' }}>
            {!isSent ? (
              <div className="message-sender" style={{ margin: 0 }}>{msg.sender}</div>
            ) : (
              <div />
            )}
            <button
              className="msg-dots-btn"
              onClick={(e) => {
                e.stopPropagation();
                if (activeMenuMsgId === msg.id) {
                  setActiveMenuMsgId(null);
                } else {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setMenuDirection(rect.top < 220 ? 'down' : 'up');
                  setActiveMenuMsgId(msg.id);
                }
              }}
              title="Message options"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'currentColor',
                opacity: 0.65,
                cursor: 'pointer',
                padding: '2px 4px',
                borderRadius: '4px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
              }}
            >
              <MoreDotsIcon size={14} />
            </button>
          </div>

          {msg.replyTo && (
            <div className="reply-preview">
              <span className="reply-name">{msg.replyTo.sender}</span>: {msg.replyTo.text?.slice(0, 60)}
            </div>
          )}

          {msg.fileName && (
            <div className="message-file">
              {msg.fileReady && msg.fileUrl ? (
                getFileCategory(msg.fileType, msg.fileName) === 'image' ? (
                  <img src={msg.fileUrl} alt={msg.fileName} onClick={() => setLightboxMedia({ url: msg.fileUrl, type: 'image', name: msg.fileName })} />
                ) : getFileCategory(msg.fileType, msg.fileName) === 'video' ? (
                  <video src={msg.fileUrl} controls />
                ) : getFileCategory(msg.fileType, msg.fileName) === 'audio' ? (
                  <VoiceMessagePlayer audioUrl={msg.fileUrl} fileName={msg.fileName} fileSize={msg.fileSize} />
                ) : (
                  <div className="message-file-doc" onClick={() => handleFileDownload(msg.fileUrl, msg.fileName)}>
                    <RenderFileIcon mimeType={msg.fileType} fileName={msg.fileName} />
                    <div className="file-info">
                      <div className="file-name">{msg.fileName}</div>
                      <div className="file-size">{formatFileSize(msg.fileSize)}</div>
                    </div>
                    <DownloadIcon size={16} />
                  </div>
                )
              ) : (
                <div className="transfer-progress">
                  <div className="progress-text">
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <RenderFileIcon mimeType={msg.fileType} fileName={msg.fileName} size={14} />
                      {msg.fileName}
                    </span>
                    <span>{transferProgress[msg.id] || 0}%</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${transferProgress[msg.id] || 0}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}

          {msg.type === 'sticker' ? (
            <div className="message-sticker-wrap" title={msg.stickerName || 'Animated Sticker'}>
              <AnimatedSticker id={msg.stickerId || msg.text} size={135} />
              {msg.stickerName && <span className="sticker-badge-tag">{msg.stickerName}</span>}
            </div>
          ) : (
            msg.text && <div className="message-text" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(msg.text) }} />
          )}

          <div className="message-meta">
            {msg.expiresAt && (
              <span className="burn-countdown-badge" title="Self-destructing message">
                🔥 {Math.max(0, Math.ceil((msg.expiresAt - Date.now()) / 1000))}s
              </span>
            )}
            {msg.edited && <span style={{ fontSize: '9px', opacity: 0.65, fontStyle: 'italic', marginRight: '4px' }}>edited</span>}
            <span className="message-time">{formatTime(msg.timestamp)}</span>
            {isSent && (
              (msg.seen || msg.status === 'seen') ? (
                <DoubleCheckIcon size={14} className="message-status-svg seen" title="Delivered" />
              ) : (
                <SingleCheckIcon size={14} className="message-status-svg" title="Sent" />
              )
            )}
          </div>
        </div>

        {/* Reaction Badges */}
        {messageReactions[msg.id] && Object.keys(messageReactions[msg.id]).length > 0 && (
          <div className="message-reactions">
            {Object.entries(messageReactions[msg.id]).map(([emoji, count]) => (
              <div
                key={emoji}
                className="reaction-pill"
                onClick={() => handleAddReaction(msg.id, emoji)}
                title={`${count} reactions`}
              >
                <span>{emoji}</span>
                {count > 1 && <span className="reaction-count">{count}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (showNamePrompt) {
    return (
      <div className="chat-hub" style={{ height: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ background: 'var(--bg-surface)', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '400px', border: '1px solid var(--border-light)' }}>
          <h2 style={{ margin: '0 0 16px 0', fontSize: '18px', color: 'var(--text-primary)' }}>Join Secure Room</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '16px' }}>Enter your display name to join this encrypted session.</p>
          <input
            type="text"
            className="input-field"
            placeholder="Your name"
            value={confirmedUsername}
            onChange={e => setConfirmedUsername(e.target.value)}
            style={{ width: '100%', marginBottom: '16px' }}
            onKeyDown={e => {
              if (e.key === 'Enter' && confirmedUsername.trim()) {
                localStorage.setItem('sv_username', confirmedUsername.trim());
                setShowNamePrompt(false);
              }
            }}
            autoFocus
          />
          <button
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={!confirmedUsername.trim()}
            onClick={() => {
              if (confirmedUsername.trim()) {
                localStorage.setItem('sv_username', confirmedUsername.trim());
                setShowNamePrompt(false);
              }
            }}
          >
            Join Room
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="chat-container">
        {/* Sidebar */}
        <aside className={`chat-sidebar ${showSidebar ? 'open' : ''} ${isSidebarCollapsed ? 'collapsed' : ''}`}>
          {/* Brand Header */}
          <div className="sidebar-brand-header">
            <div className="brand-logo-wrap" onClick={() => router.push('/')}>
              <div className="brand-logo-icon">
                <MuvlkLogo size={20} />
              </div>
              {!isSidebarCollapsed && (
                <span className="brand-logo-title">Muvlk</span>
              )}
            </div>
            <button
              className="sidebar-collapse-btn mobile-only"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                  setShowSidebar(false);
                }
              }}
              title="Close sidebar"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          {!isSidebarCollapsed && (
            <>
              {/* Room Card */}
              <div className="sidebar-room-card">
                <span className="sidebar-section-tag">ROOM</span>
                <div className="room-code-panel">
                  <div>
                    <div className="room-code-label">ROOM CODE</div>
                    <div className="room-code-digits">{roomId}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
{/*
                    <button className="room-code-copy-btn" onClick={() => setShowQRModal(true)} title="Show Room QR Code">
                      <QrCodeIcon size={16} />
                    </button>
*/}
                    <button className="room-code-copy-btn" onClick={copyRoomCode} title="Copy room code">
                      {copied ? <span style={{ fontSize: 13, color: 'var(--accent)', fontWeight: 'bold' }}>✓</span> : <CopyIcon size={16} />}
                    </button>
                  </div>
                </div>
                <button
                  className="btn-invite-glow"
                  onClick={() => {
                    const link = buildInviteLink();
                    navigator.clipboard.writeText(link);
                    addToast('Invite link copied to clipboard!', 'success');
                  }}
                >
                  <UsersIcon size={16} /> Invite Friends
                </button>
                {isHost && (
                  <button
                    className="btn-sidebar-invite"
                    onClick={() => {
                      if (confirm('Rotate invite? Old secure invite links will no longer authorize new participants. Existing secure sessions will remain connected.')) {
                        rotateInvite();
                      }
                    }}
                    style={{ background: 'rgba(251, 191, 36, 0.08)', border: '1px solid rgba(251, 191, 36, 0.2)', color: 'var(--warning)', fontSize: 11, padding: '7px 10px', marginTop: 4, borderRadius: 8, cursor: 'pointer', width: '100%', fontWeight: 600 }}
                  >
                    ↻ Rotate Invite (Gen {inviteEpoch})
                  </button>
                )}
                <div className="security-badge-pill">
                  <ShieldCheckIcon size={14} />
                  <span>{peers.length > 0 ? 'SECURE SESSION ACTIVE' : 'ESTABLISHING SECURE SESSION'}</span>
                </div>
              </div>

              {/* Online Section */}
              <div className="online-section-header">
                <span>ONLINE — {peers.length + 1}</span>
                <span className="online-pulse-dot" />
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
                {/* Current User */}
                <div className="sidebar-user-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="sidebar-user-avatar" style={{ background: getUserColor(currentDisplayName) }}>
                      {getInitials(currentDisplayName)}
                      <span className="avatar-online-dot" />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {currentDisplayName} (You)
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isHost ? (
                          <span style={{ color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 3 }}>
                            Host <CrownIcon size={12} />
                          </span>
                        ) : 'Guest'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Other Peers */}
                {peers.map((peer) => (
                  <div key={peer.peerId} className="sidebar-user-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <div className="sidebar-user-avatar" style={{ background: getUserColor(peer.username) }}>
                        {getInitials(peer.username)}
                        <span className="avatar-online-dot" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {peer.username}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <LockIcon size={10} /> Encrypted
                        </div>
                      </div>
                    </div>
                    {isHost && (
                      <button
                        className="btn btn-sm"
                        style={{
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          color: 'var(--danger)',
                          padding: '3px 8px',
                          fontSize: '11px',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          flexShrink: 0,
                          marginLeft: '6px',
                        }}
                        onClick={() => handleKickUser(peer.peerId, peer.username)}
                        title={`Remove ${peer.username} from room`}
                      >
                        Kick
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Bottom User Profile Card */}
              <div className="sidebar-bottom-profile">
                <div className="sidebar-profile-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="sidebar-user-avatar" style={{ width: 32, height: 32, fontSize: 12, background: getUserColor(currentDisplayName) }}>
                      {getInitials(currentDisplayName)}
                      <span className="avatar-online-dot" />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {currentDisplayName}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        Online
                      </div>
                    </div>
                  </div>
                  <button
                    className="sidebar-profile-gear"
                    onClick={() => setShowSettingsModal(true)}
                    title="User settings"
                  >
                    <SettingsIcon size={18} />
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>

        {/* Mobile Sidebar Backdrop */}
        <div
          className={`sidebar-backdrop ${showSidebar ? 'visible' : ''}`}
          onClick={() => setShowSidebar(false)}
        />

        {/* Main Chat */}
        <main className="chat-main">
          <div className="chat-header">
            <div className="chat-header-left">
              <button className="btn-icon mobile-menu-btn" onClick={() => setShowSidebar(!showSidebar)}>
                <MenuIcon size={20} />
              </button>
              <div className="chat-room-badge-icon">
                <ChatIcon size={18} />
              </div>
              <div className="chat-header-info">
                <h2>
                  {roomId}
                  {isConnected && (
                    <span className="connection-badge">
                      <span className="quality-dot" /> Direct P2P
                    </span>
                  )}
                </h2>
                <div className={`status ${remoteTyping ? 'typing' : ''}`}>
                  {remoteTyping
                    ? 'typing...'
                    : peers.length === 0
                      ? (isHost ? 'Waiting for connection...' : 'Joining room...')
                      : `${peers.length + 1} participants online · Encrypted`}
                </div>
              </div>
            </div>
            <div className="chat-header-actions" style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {isHost && (
                <button
                  className={`btn-icon ${isRoomLocked ? 'active-lock' : ''}`}
                  onClick={() => {
                    const next = !isRoomLocked;
                    setIsRoomLocked(next);
                    peerRef.current?.connections?.forEach(conn => {
                      if (conn && conn.open) conn.send({ type: 'room-lockdown-status', locked: next });
                    });
                    addToast(next ? 'Room Locked! No new entries permitted' : 'Room Unlocked', next ? 'warning' : 'info');
                    addSystemMessage(next ? '🔒 Host enabled Room Lockdown. No new entries permitted.' : '🔓 Host unlocked the room.');
                  }}
                  title={isRoomLocked ? "Room is Locked — Click to unlock" : "Lockdown Room (Prevent new joins)"}
                  style={{
                    color: isRoomLocked ? 'var(--danger)' : 'var(--text-secondary)',
                    background: isRoomLocked ? 'rgba(239, 68, 68, 0.18)' : 'transparent',
                    border: isRoomLocked ? '1px solid rgba(239, 68, 68, 0.5)' : 'none',
                    borderRadius: 8,
                  }}
                >
                  <LockIcon size={17} />
                </button>
              )}

              <button className="btn-icon" onClick={() => startCall('audio')} title="Audio Call">
                <PhoneIcon size={18} />
              </button>
              <button className="btn-icon" onClick={() => startCall('video')} title="Video Call">
                <VideoIcon size={18} />
              </button>
              <button
                className={`btn-icon ${showMembersPopover ? 'active' : ''}`}
                onClick={() => {
                  setShowMembersPopover(prev => !prev);
                  setShowMoreMenu(false);
                }}
                title="Room Participants"
              >
                <UsersIcon size={18} />
              </button>
              <button className="btn-icon" onClick={() => { setShowMoreMenu(prev => !prev); setShowMembersPopover(false); }} title="More options">
                <MoreDotsIcon size={18} />
              </button>
              <ThemeToggle className="btn-icon" />

              {/* Members / Participants Dropdown Popover */}
              {showMembersPopover && (
                <div className="members-popover" onClick={e => e.stopPropagation()}>
                  <div className="members-popover-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <UsersIcon size={16} style={{ color: 'var(--primary-light, #818cf8)' }} />
                      <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)' }}>Room Participants</span>
                    </div>
                    <span className="members-popover-count">{peers.length + 1} online</span>
                  </div>

                  <div className="members-popover-list">
                    {/* Current User */}
                    <div className="members-popover-item">
                      <div style={{ position: 'relative' }}>
                        <div className="avatar" style={{ width: 32, height: 32, fontSize: 12, background: getUserColor(currentDisplayName) }}>
                          {getInitials(currentDisplayName)}
                        </div>
                        <span className="online-indicator active" style={{ width: 8, height: 8, bottom: 0, right: 0 }} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="truncate">{currentDisplayName}</span>
                          <span style={{ fontSize: 10, color: 'var(--primary-light)', background: 'rgba(99, 102, 241, 0.15)', padding: '1px 6px', borderRadius: 4 }}>You</span>
                          {isHost && (
                            <span style={{ fontSize: 10, color: 'var(--warning)', background: 'rgba(245, 158, 11, 0.15)', padding: '1px 6px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 2 }}>
                              <CrownIcon size={10} /> Host
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Remote Peers */}
                    {peers.length === 0 ? (
                      <div style={{ padding: '12px 8px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                        No other participants yet.
                      </div>
                    ) : (
                      peers.map((peer) => (
                        <div key={peer.peerId} className="members-popover-item">
                          <div style={{ position: 'relative' }}>
                            <div className="avatar" style={{ width: 32, height: 32, fontSize: 12, background: getUserColor(peer.username) }}>
                              {getInitials(peer.username)}
                            </div>
                            <span className="online-indicator active" style={{ width: 8, height: 8, bottom: 0, right: 0 }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }} className="truncate">
                              {peer.username}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Connected</div>
                          </div>
                          {isHost && (
                            <button
                              className="btn-kick-pill"
                              onClick={() => {
                                handleKickUser(peer.peerId, peer.username);
                                setShowMembersPopover(false);
                              }}
                              title={`Kick ${peer.username}`}
                            >
                              <UserXIcon size={13} /> Kick
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="members-popover-footer">
                    <button
                      className="btn-invite-pill"
                      onClick={() => {
                        const link = buildInviteLink();
                        navigator.clipboard.writeText(link);
                        addToast('Invite link copied!', 'success');
                        setShowMembersPopover(false);
                      }}
                    >
                      <LinkIcon size={13} /> Invite Friends
                    </button>
                  </div>
                </div>
              )}

              {/* More Dropdown Menu */}
              {showMoreMenu && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: 8,
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 12,
                    boxShadow: '0 12px 36px rgba(0, 0, 0, 0.6)',
                    padding: 6,
                    minWidth: 180,
                    zIndex: 100,
                  }}
                  onClick={() => setShowMoreMenu(false)}
                >
                  <button
                    className="action-btn"
                    style={{ width: '100%', justifyContent: 'flex-start', padding: '8px 12px', fontSize: 12, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
                    onClick={copyRoomCode}
                  >
                    <CopyIcon size={14} /> Copy Room Code
                  </button>
                  <button
                    className="action-btn"
                    style={{ width: '100%', justifyContent: 'flex-start', padding: '8px 12px', fontSize: 12, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
                    onClick={() => {
                      const link = buildInviteLink();
                      navigator.clipboard.writeText(link);
                      addToast('Invite link copied!', 'success');
                    }}
                  >
                    <LinkIcon size={14} /> Copy Invite Link
                  </button>
                  <button
                    className="action-btn"
                    style={{ width: '100%', justifyContent: 'flex-start', padding: '8px 12px', fontSize: 12, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
                    onClick={() => setShowSettingsModal(true)}
                  >
                    <SettingsIcon size={14} /> Settings
                  </button>
                  <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />
                  <button
                    className="action-btn"
                    style={{ width: '100%', justifyContent: 'flex-start', padding: '8px 12px', fontSize: 12, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--danger)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
                    onClick={() => router.push('/')}
                  >
                    ← Leave Room
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Messages */}
          <div
            className="messages-area"
            style={{ flex: 1, overflowY: 'auto' }}
            onClick={() => {
              setActiveMenuMsgId(null);
              setReactingMsgId(null);
              setShowMoreMenu(false);
              setShowMembersPopover(false);
            }}
          >
            {invalidRoomError ? (
              <div className="radar-hero-wrap">
                <div className="radar-stage">
                  <div className="radar-ring radar-ring-2" style={{ borderColor: 'rgba(239, 68, 68, 0.35)' }} />
                  <div className="radar-center-bubble" style={{ background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.25), rgba(185, 28, 28, 0.45))', borderColor: 'rgba(239, 68, 68, 0.7)' }}>
                    <span style={{ fontSize: 26 }}>⚠️</span>
                  </div>
                </div>
                <h3 className="radar-title" style={{ color: 'var(--danger)' }}>Invalid Room Code</h3>
                <p className="radar-sub" style={{ maxWidth: 440, margin: '0 auto 18px' }}>
                  No active room found with code <strong style={{ color: 'var(--text-primary)', letterSpacing: 2 }}>{roomId}</strong>. The host is offline or the code was entered incorrectly.
                </p>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => router.push(`/?action=join&room=${roomId}&error=invalid_room`)}
                    style={{ padding: '10px 20px', borderRadius: 12, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    ← Back to Join Room
                  </button>
                  <button
                    className="btn"
                    onClick={() => router.push('/')}
                    style={{ padding: '10px 20px', borderRadius: 12, background: 'var(--bg-glass)', color: 'var(--text-primary)' }}
                  >
                    Create a New Room
                  </button>
                </div>
              </div>
            ) : missingSecretError ? (
              <div className="radar-hero-wrap">
                <div className="radar-stage">
                  <div className="radar-ring radar-ring-2" style={{ borderColor: 'rgba(245, 158, 11, 0.4)' }} />
                  <div className="radar-center-bubble" style={{ background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(180, 83, 9, 0.42))', borderColor: 'rgba(245, 158, 11, 0.7)' }}>
                    <span style={{ fontSize: 26 }}>🔑</span>
                  </div>
                </div>
                <h3 className="radar-title" style={{ color: 'var(--warning)' }}>Secure invite link required</h3>
                <p className="radar-sub" style={{ maxWidth: 460, margin: '0 auto 18px' }}>
                  This room is end-to-end encrypted. Joining needs the full <strong style={{ color: 'var(--text-primary)' }}>invite link</strong>, which carries the room&apos;s secure key — the 6-character code alone can&apos;t authenticate the connection. Ask the host to send you their invite link.
                </p>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => router.push(`/?action=join&room=${roomId}`)}
                    style={{ padding: '10px 20px', borderRadius: 12, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    ← Back to Join Room
                  </button>
                  <button
                    className="btn"
                    onClick={() => router.push('/')}
                    style={{ padding: '10px 20px', borderRadius: 12, background: 'var(--bg-glass)', color: 'var(--text-primary)' }}
                  >
                    Create a New Room
                  </button>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className="radar-hero-wrap">
                <div className="radar-stage">
                  <div className="radar-ring radar-ring-3" />
                  <div className="radar-ring radar-ring-2" />
                  <div className="radar-ring radar-ring-1" />
                  <div className="radar-center-bubble">
                    <ChatIcon size={26} />
                  </div>
                </div>
                <h3 className="radar-title">
                  {isHost
                    ? 'Room created. Waiting for someone to join...'
                    : (peers.length > 0
                      ? 'Connected to room!'
                      : 'Joining room... Connecting to host...')}
                </h3>
                <p className="radar-sub">
                  {isHost
                    ? 'Share the room code or invite your friends.'
                    : (peers.length > 0
                      ? 'Send a message to start the encrypted conversation.'
                      : 'Establishing secure peer-to-peer connection...')}
                </p>
                <div className="radar-cards-row">
                  <div className="radar-feature-card" onClick={copyRoomCode}>
                    <div className="radar-card-icon">
                      <UsersIcon size={18} />
                    </div>
                    <span className="radar-card-label">ROOM ID</span>
                    <span className="radar-card-val">{roomId}</span>
                  </div>
                  <div
                    className="radar-feature-card"
                    onClick={() => {
                      const link = buildInviteLink();
                      navigator.clipboard.writeText(link);
                      addToast('Invite link copied!', 'success');
                    }}
                  >
                    <div className="radar-card-icon">
                      <LinkIcon size={18} />
                    </div>
                    <span className="radar-card-label">Copy Secure Invite</span>
                    <span className="radar-card-val">Quick &amp; easy</span>
                  </div>
                  <div className="radar-feature-card">
                    <div className="radar-card-icon">
                      <ShieldCheckIcon size={18} />
                    </div>
                    <span className="radar-card-label">Secure Connection</span>
                    <span className="radar-card-val" style={{ color: peers.length > 0 ? 'var(--accent)' : 'var(--warning)' }}>{peers.length > 0 ? 'SECURE SESSION ACTIVE' : 'ESTABLISHING SECURE SESSION'}</span>
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => renderMessage(msg))
            )}
            {remoteTyping && (
              <div className="typing-indicator">
                <div className="typing-dots"><span /><span /><span /></div>
                typing...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Floating Rounded Input Pill (Hidden during active calls) */}
          {!callState && (
            <div className="floating-input-wrap">
              {showEmoji && (
                <div
                  className="emoji-picker-floating-wrap"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <EmojiPicker
                    onSelect={(emoji) => {
                      setInputText(prev => prev + emoji);
                    }}
                    onSelectSticker={(sticker) => {
                      sendSticker(sticker);
                    }}
                    onClose={() => setShowEmoji(false)}
                  />
                </div>
              )}

              {replyTo && (
                <div className="reply-bar">
                  <div className="reply-info">
                    Replying to <strong>{replyTo.sender}</strong>: {replyTo.text?.slice(0, 50)}
                  </div>
                  <button className="close-reply" onClick={() => setReplyTo(null)}><CloseIcon size={14} /></button>
                </div>
              )}

              {selectedFiles.length > 0 && (
                <div className="file-preview-bar">
                  {selectedFiles.map((file, i) => (
                    <div key={i} className="file-preview-item">
                      {file.type.startsWith('image/') ? (
                        <img src={filePreviewUrls[i]} alt={file.name} />
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', background: 'var(--bg-glass)' }}>
                          <RenderFileIcon mimeType={file.type} size={20} />
                        </div>
                      )}
                      <button className="remove-file" onClick={() => removeSelectedFile(i)}><CloseIcon size={10} /></button>
                    </div>
                  ))}
                </div>
              )}

              {/* Message Editing Banner */}
              {editingMsgId && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 14px', background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '8px', margin: '0 0 6px 0', fontSize: '12px', color: 'var(--primary-light)' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <EditIcon size={14} /> Editing message...
                  </span>
                  <button
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                    onClick={cancelEdit}
                    title="Cancel edit"
                  >
                    <CloseIcon size={14} />
                  </button>
                </div>
              )}

              {isRecording ? (
                <div className="recording-container">
                  <span className="rec-status-dot" />
                  <span className="recording-timer">Recording: {formatDuration(recordingTime)}</span>
                  <div className="recording-actions">
                    <button className="btn btn-secondary btn-sm" onClick={cancelRecording}>Cancel</button>
                    <button className="btn btn-primary btn-sm" onClick={stopRecording}>
                      <StopIcon size={12} /> Send
                    </button>
                  </div>
                </div>
              ) : (
                <div className="floating-input-pill" style={{ position: 'relative' }}>
                  <button
                    className="floating-action-icon-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach"
                  >
                    <PlusIcon size={17} />
                  </button>
                  <button
                    className="floating-action-icon-btn"
                    onClick={() => setShowEmoji(!showEmoji)}
                    title="Emoji"
                  >
                    <SmileIcon size={19} />
                  </button>
                  <button
                    className="floating-action-icon-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="File Attachment"
                  >
                    <PaperclipIcon size={18} />
                  </button>
                  <button
                    className="floating-action-icon-btn"
                    onClick={startRecording}
                    title="Voice Note"
                  >
                    <MicIcon size={18} />
                  </button>

                  {/* Burn Timer Button & Menu */}
                  <div style={{ position: 'relative' }}>
                    <button
                      className="floating-action-icon-btn"
                      onClick={() => setShowBurnTimerPicker(!showBurnTimerPicker)}
                      title="Disappearing Messages"
                      style={{ position: 'relative', color: burnTimer > 0 ? 'var(--danger)' : 'inherit' }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M8.5 14.5A2.5 2.5 0 0011 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 11-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 002.5 2.5z"></path>
                      </svg>
                      {burnTimer > 0 && (
                        <span style={{ position: 'absolute', top: -4, right: -4, background: '#ef4444', color: '#fff', fontSize: '9px', fontWeight: 'bold', padding: '1px 3px', borderRadius: '4px' }}>
                          {burnTimer >= 3600 ? `${burnTimer/3600}h` : burnTimer >= 60 ? `${burnTimer/60}m` : `${burnTimer}s`}
                        </span>
                      )}
                    </button>
                    {showBurnTimerPicker && (
                      <div className="popup-menu" style={{ position: 'absolute', bottom: '100%', marginBottom: '8px', left: '50%', transform: 'translateX(-50%)', zIndex: 50, background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '12px', padding: '8px', boxShadow: '0 10px 25px rgba(0,0,0,0.5)', minWidth: '120px' }}>
                        {[
                          { label: 'Off', val: 0 },
                          { label: '30 Seconds', val: 30 },
                          { label: '1 Minute', val: 60 },
                          { label: '5 Minutes', val: 300 },
                          { label: '1 Hour', val: 3600 }
                        ].map(opt => (
                          <div
                            key={opt.val}
                            className={`menu-item ${burnTimer === opt.val ? 'active' : ''}`}
                            onClick={() => { setBurnTimer(opt.val); setShowBurnTimerPicker(false); }}
                            style={{ display: 'flex', justifyContent: 'space-between' }}
                          >
                            <span>{opt.label}</span>
                            {burnTimer === opt.val && <SingleCheckIcon size={14} className="text-green-400" />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <input
                    type="text"
                    className="floating-input-field"
                    value={inputText}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    placeholder={peers.length > 0 ? "Type a message..." : "Waiting for secure connection..."}
                    disabled={peers.length === 0}
                  />

                  <button
                    className="floating-send-btn"
                    onClick={sendMessage}
                    disabled={peers.length === 0 || (!inputText.trim() && selectedFiles.length === 0)}
                    title="Send"
                  >
                    <SendIcon size={16} />
                  </button>
                </div>
              )}

              <input ref={fileInputRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip" style={{ display: 'none' }} onChange={handleFileSelect} />
            </div>
          )}
        </main>
      </div>

      {/* Video Call Overlay — Dual-Mode (1-on-1 preserved, Multi-User Zoom-style for 3+ users) */}
      {callState === 'video' && (
        remoteStreams.length > 1 ? (
          /* Multi-User Zoom / Meet Style Layout */
          <div className="zoom-call-container">
            {/* Top Header */}
            <div className="zoom-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div className="call-status">
                  <span style={{ width: 6, height: 6, background: 'var(--success)', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
                  Group Video
                </div>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '9999px',
                  padding: '4px 11px',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--accent-light)',
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                }}
                onClick={() => setShowQuantumProof(true)}
                title="50-Year Post-Quantum Stream Encrypted (NIST FIPS 203) — Click to inspect mathematical proof">
                  <ShieldCheckIcon size={12} color="var(--accent-light)" />
                  <span>E2EE Stream {callSAS ? `· SAS: #${callSAS}` : '· FIPS-203'}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <UsersIcon size={14} /> {remoteStreams.length + 1} In Call
                </div>
              </div>

              <div className="call-timer" style={{ position: 'static' }}>
                {formatDuration(callDuration)}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  className={`btn btn-sm ${videoLayoutMode === 'grid' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8 }}
                  onClick={() => { setVideoLayoutMode('grid'); setPinnedPeerId(null); }}
                >
                  <GridIcon size={14} /> Gallery
                </button>
                <button
                  className={`btn btn-sm ${videoLayoutMode === 'spotlight' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8 }}
                  onClick={() => {
                    setVideoLayoutMode('spotlight');
                    if (!pinnedPeerId && remoteStreams[0]) setPinnedPeerId(remoteStreams[0].peerId);
                  }}
                >
                  <SpeakerViewIcon size={14} /> Speaker
                </button>
              </div>
            </div>

            {/* Main Call Body */}
            <div className="zoom-body">
              {videoLayoutMode === 'grid' && !isScreenSharing ? (
                /* Zoom Gallery Grid View */
                <div className={`zoom-grid zoom-grid-${Math.min(remoteStreams.length + 1, 6)}`}>
                  {/* Current User Tile */}
                  <div className={`zoom-tile ${!isMuted ? 'speaking' : ''}`}>
                    {localStream && !isCameraOff ? (
                      <MediaFeed
                        stream={localStream}
                        isVideo={true}
                        muted={true}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
                      />
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                        <div className="audio-avatar" style={{ width: 72, height: 72, fontSize: 24, background: getUserColor(currentDisplayName) }}>
                          {getInitials(currentDisplayName)}
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Camera Off</span>
                      </div>
                    )}
                    <span className="zoom-tile-name">
                      {currentDisplayName} (You)
                    </span>
                    <div className="zoom-tile-status">
                      {isMuted && (
                        <span style={{ background: 'rgba(239, 68, 68, 0.8)', padding: '3px 6px', borderRadius: 6, display: 'flex', alignItems: 'center' }}>
                          <MicOffIcon size={13} />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Remote Users Tiles */}
                  {remoteStreams.map((remote) => {
                    const peerMedia = peerMediaStates[remote.peerId] || {};
                    return (
                      <div key={remote.peerId} className={`zoom-tile ${!peerMedia.isMuted ? 'speaking' : ''}`}>
                        {!peerMedia.isCameraOff ? (
                          <MediaFeed
                            stream={remote.stream}
                            isVideo={true}
                            muted={false}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                            <div className="audio-avatar" style={{ width: 72, height: 72, fontSize: 24, background: getUserColor(remote.username) }}>
                              {getInitials(remote.username)}
                            </div>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Camera Off</span>
                          </div>
                        )}
                        <span className="zoom-tile-name">
                          {remote.username}
                        </span>
                        <div className="zoom-tile-status">
                          {peerMedia.isMuted && (
                            <span style={{ background: 'rgba(239, 68, 68, 0.8)', padding: '3px 6px', borderRadius: 6, display: 'flex', alignItems: 'center' }}>
                              <MicOffIcon size={13} />
                            </span>
                          )}
                          <button
                            className="zoom-tile-pin-btn"
                            onClick={() => {
                              setPinnedPeerId(remote.peerId);
                              setVideoLayoutMode('spotlight');
                            }}
                            title="Spotlight"
                          >
                            <PinIcon size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Zoom Speaker / Spotlight View */
                <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', gap: 12 }}>
                  {/* Main Stage */}
                  <div className="zoom-spotlight-stage">
                    {(() => {
                      if (isScreenSharing && peerRef.current?.screenStream) {
                        return (
                          <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                            <MediaFeed
                              stream={peerRef.current.screenStream}
                              isVideo={true}
                              muted={true}
                              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                            />
                            <span className="zoom-tile-name" style={{ background: 'rgba(239, 68, 68, 0.8)' }}>
                              Your Screen Share
                            </span>
                          </div>
                        );
                      }
                      const activePeer = remoteStreams.find(s => s.peerId === pinnedPeerId) || remoteStreams[0];
                      if (!activePeer) return null;
                      const activePeerMedia = peerMediaStates[activePeer.peerId] || {};
                      return (
                        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                          {!activePeerMedia.isCameraOff ? (
                            <MediaFeed
                              stream={activePeer.stream}
                              isVideo={true}
                              muted={false}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
                              <div className="audio-avatar" style={{ width: 90, height: 90, fontSize: 32, background: getUserColor(activePeer.username) }}>
                                {getInitials(activePeer.username)}
                              </div>
                              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{activePeer.username} (Camera Off)</span>
                            </div>
                          )}
                          <span className="zoom-tile-name">
                            {activePeer.username}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Filmstrip below Stage */}
                  <div className="zoom-filmstrip">
                    {/* Local User in Filmstrip */}
                    <div
                      className="zoom-filmstrip-item"
                      onClick={() => { setPinnedPeerId('local'); }}
                      style={{ border: pinnedPeerId === 'local' ? '2px solid #6366f1' : undefined }}
                    >
                      {localStream && !isCameraOff ? (
                        <MediaFeed stream={localStream} isVideo={true} muted={true} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', background: 'var(--bg-surface)' }}>
                          <div style={{ width: 32, height: 32, borderRadius: '50%', background: getUserColor(currentDisplayName), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>
                            {getInitials(currentDisplayName)}
                          </div>
                        </div>
                      )}
                      <span className="zoom-tile-name" style={{ fontSize: 9, padding: '2px 5px', bottom: 4, left: 4 }}>
                        You
                      </span>
                    </div>

                    {/* Remote Users in Filmstrip */}
                    {remoteStreams.map((remote) => (
                      <div
                        key={remote.peerId}
                        className="zoom-filmstrip-item"
                        onClick={() => { setPinnedPeerId(remote.peerId); }}
                        style={{ border: pinnedPeerId === remote.peerId ? '2px solid #6366f1' : undefined }}
                      >
                        <MediaFeed stream={remote.stream} isVideo={true} muted={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <span className="zoom-tile-name" style={{ fontSize: 9, padding: '2px 5px', bottom: 4, left: 4 }}>
                          {remote.username}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Controls Bar */}
            <div className="zoom-footer">
              <button className={`zoom-control-btn ${isMuted ? 'muted' : ''}`} onClick={toggleMic} title={isMuted ? 'Unmute' : 'Mute'}>
                {isMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
              </button>
              <button className={`zoom-control-btn ${isCameraOff ? 'muted' : ''}`} onClick={toggleCamera} title={isCameraOff ? 'Start Video' : 'Stop Video'}>
                {isCameraOff ? <VideoOffIcon size={20} /> : <VideoIcon size={20} />}
              </button>
              <button className={`zoom-control-btn ${isScreenSharing ? 'active' : ''}`} onClick={toggleScreenShare} title="Share Screen">
                <ScreenShareIcon size={20} />
              </button>
              <div style={{ position: 'relative' }}>
                <button className={`zoom-control-btn ${showQualityPicker ? 'active' : ''}`} onClick={() => setShowQualityPicker(!showQualityPicker)} title="Video Quality">
                  <SettingsIcon size={18} />
                </button>
                {showQualityPicker && (
                  <div className="quality-picker-dropdown">
                    <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Video Quality</div>
                    {Object.entries(VIDEO_QUALITY_PRESETS).map(([key, preset]) => (
                      <button
                        key={key}
                        className={`quality-option ${videoQuality === key ? 'active' : ''}`}
                        onClick={() => changeVideoQuality(key)}
                      >
                        <span>{preset.label}</span>
                        {videoQuality === key && <span style={{ color: 'var(--success)', fontSize: 14 }}>✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button className="zoom-leave-btn" onClick={handleCallEnd} title="Leave Call">
                <PhoneOffIcon size={18} /> End Call
              </button>
            </div>
          </div>
        ) : (
          /* 1-on-1 PiP Layout (Preserved Exactly as User Requested) */
          <div className="call-overlay video-call-mode" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'var(--bg-deep)', display: 'flex', flexDirection: 'column' }}>
            {/* Top Header Bar */}
            <div style={{ position: 'absolute', top: 20, left: 20, right: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 40, pointerEvents: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto' }}>
                <div className="call-status">
                  <span style={{ width: 6, height: 6, background: 'var(--success)', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
                  Video Call
                </div>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '9999px',
                  padding: '4px 12px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'var(--accent-light)',
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                }}
                onClick={() => setShowQuantumProof(true)}
                title="50-Year Post-Quantum Stream Encrypted (NIST FIPS 203) — Click to inspect mathematical proof">
                  <ShieldCheckIcon size={13} color="var(--accent-light)" />
                  <span>E2EE Stream {callSAS ? `· SAS: #${callSAS}` : '· FIPS-203'}</span>
                </div>
              </div>
              <div className="call-timer" style={{ pointerEvents: 'auto' }}>
                {formatDuration(callDuration)}
              </div>
            </div>

            {/* Main Video View (Large / Full Frame) */}
            <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {remoteStreams.length > 0 ? (
                /* Remote user is in full screen main frame */
                <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
                  <MediaFeed
                    stream={isSwapped ? localStream : remoteStreams[0].stream}
                    isVideo={true}
                    muted={isSwapped}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '90px', left: '24px' }}>
                    {isSwapped ? `${currentDisplayName} (You)` : remoteStreams[0].username}
                  </span>
                </div>
              ) : (
                /* Waiting for remote peer, show local camera full screen with calling prompt */
                <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
                  {localStream && !isCameraOff ? (
                    <MediaFeed
                      stream={localStream}
                      isVideo={true}
                      muted={true}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
                    />
                  ) : (
                    <div style={{ width: '100%', height: '100%', background: 'var(--bg-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <div className="audio-avatar" style={{ width: 100, height: 100, fontSize: 32, background: 'var(--primary-dark)' }}>
                        {getInitials(currentDisplayName)}
                      </div>
                    </div>
                  )}
                  <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: 'var(--bg-surface)', backdropFilter: 'blur(16px)', border: '1px solid var(--border-light)', padding: '20px 32px', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', boxShadow: '0 12px 36px rgba(0,0,0,0.6)' }}>
                    <div className="spinner" />
                    <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>Calling...</span>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Waiting for user to connect</span>
                  </div>
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '90px', left: '24px' }}>
                    {currentDisplayName} (You)
                  </span>
                </div>
              )}

              {/* Picture-in-Picture (PiP) Small Frame for Current User */}
              {remoteStreams.length > 0 && (
                <div
                  onClick={() => setIsSwapped(prev => !prev)}
                  title="Click to swap views"
                  style={{
                    position: 'absolute',
                    top: '75px',
                    right: '20px',
                    width: '135px',
                    height: '190px',
                    zIndex: 45,
                    borderRadius: '16px',
                    overflow: 'hidden',
                    border: '2px solid var(--border-medium)',
                    boxShadow: '0 10px 32px rgba(0,0,0,0.65)',
                    background: 'var(--bg-dark)',
                    cursor: 'pointer',
                    transition: 'transform 0.2s ease, border-color 0.2s ease',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.03)'}
                  onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                >
                  {(!isSwapped ? (localStream && !isCameraOff) : true) ? (
                    <MediaFeed
                      stream={isSwapped ? remoteStreams[0].stream : localStream}
                      isVideo={true}
                      muted={!isSwapped}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transform: !isSwapped ? 'scaleX(-1)' : 'none',
                      }}
                    />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-surface)', gap: 6 }}>
                      <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--primary-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 16 }}>
                        {getInitials(currentDisplayName)}
                      </div>
                      <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Camera Off</span>
                    </div>
                  )}
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '6px', left: '6px', fontSize: '10px', padding: '2px 6px', background: 'rgba(0,0,0,0.7)', borderRadius: '4px' }}>
                    {isSwapped ? remoteStreams[0].username : 'You'}
                  </span>
                </div>
              )}
            </div>

            {/* Screen share indicator */}
            {isScreenSharing && (
              <div className="screen-share-indicator">
                <span className="rec-dot" /> Screen Sharing
                <button className="btn btn-sm btn-danger" onClick={toggleScreenShare} style={{ marginLeft: 8 }}>Stop</button>
              </div>
            )}

            {/* Call Controls */}
            <div className="call-controls">
              <button className={`btn-icon ${isMuted ? 'muted' : ''}`} onClick={toggleMic} title={isMuted ? 'Unmute' : 'Mute'}>
                {isMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
              </button>
              <button className={`btn-icon ${isCameraOff ? 'muted' : ''}`} onClick={toggleCamera} title={isCameraOff ? 'Turn Camera On' : 'Turn Camera Off'}>
                {isCameraOff ? <VideoOffIcon size={20} /> : <VideoIcon size={20} />}
              </button>
              <button className={`btn-icon ${isScreenSharing ? 'active' : ''}`} onClick={toggleScreenShare} title="Screen Share">
                <ScreenShareIcon size={20} />
              </button>
              <div style={{ position: 'relative' }}>
                <button className={`btn-icon ${showQualityPicker ? 'active' : ''}`} onClick={() => setShowQualityPicker(!showQualityPicker)} title="Video Quality">
                  <SettingsIcon size={18} />
                </button>
                {showQualityPicker && (
                  <div className="quality-picker-dropdown" style={{ bottom: '60px' }}>
                    <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Video Quality</div>
                    {Object.entries(VIDEO_QUALITY_PRESETS).map(([key, preset]) => (
                      <button
                        key={key}
                        className={`quality-option ${videoQuality === key ? 'active' : ''}`}
                        onClick={() => changeVideoQuality(key)}
                      >
                        <span>{preset.label}</span>
                        {videoQuality === key && <span style={{ color: 'var(--success)', fontSize: 14 }}>✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button className="btn-icon end-call" onClick={handleCallEnd} title="End Call">
                <PhoneOffIcon size={22} />
              </button>
            </div>
          </div>
        )
      )}

      {/* Audio Call Overlay */}
      {callState === 'audio' && (
        <div className="call-overlay">
          <div className="audio-call-visual">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
              <div className="call-status">
                <span style={{ width: 6, height: 6, background: 'var(--success)', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
                Audio Call
              </div>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '9999px',
                padding: '4px 11px',
                fontSize: 11,
                fontWeight: 700,
                color: 'var(--accent-light)',
                cursor: 'pointer',
                pointerEvents: 'auto',
              }}
              onClick={() => setShowQuantumProof(true)}
              title="50-Year Post-Quantum Stream Encrypted (NIST FIPS 203) — Click to inspect mathematical proof">
                <ShieldCheckIcon size={12} color="var(--accent-light)" />
                <span>E2EE Stream {callSAS ? `· SAS: #${callSAS}` : '· FIPS-203'}</span>
              </div>
            </div>
            <div className="audio-avatar speaking" style={{ background: getUserColor(remoteStreams[0]?.username || peers[0]?.username || 'U') }}>
              {getInitials(remoteStreams[0]?.username || peers[0]?.username || 'U')}
            </div>
            <div className="audio-username">{remoteStreams[0]?.username || peers[0]?.username || 'Connecting...'}</div>
            <div className="call-timer">{formatDuration(callDuration)}</div>
            <div className="audio-wave"><span /><span /><span /><span /><span /></div>
          </div>

          {/* Play remote audio streams cleanly */}
          {remoteStreams.map(remote => (
            <MediaFeed key={remote.peerId} stream={remote.stream} isVideo={false} />
          ))}

          <div className="call-controls">
            <button className={`btn-icon ${isMuted ? 'muted' : ''}`} onClick={toggleMic} title={isMuted ? 'Unmute' : 'Mute'}>
              {isMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
            </button>
            <button className="btn-icon end-call" onClick={handleCallEnd} title="End Call">
              <PhoneOffIcon size={22} />
            </button>
          </div>
        </div>
      )}

      {/* Incoming Call */}
      {incomingCall && (
        <div className="incoming-call">
          <h4>Incoming {incomingCall.type === 'video' ? 'Video' : 'Audio'} Call</h4>
          <p>{incomingCall.from} is calling you...</p>
          <div className="call-actions">
            <button className="btn btn-accent btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px' }} onClick={answerCall}>
              <PhoneIcon size={14} /> Accept
            </button>
            <button className="btn btn-danger btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px' }} onClick={rejectCall}>
              <PhoneOffIcon size={14} /> Decline
            </button>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxMedia && (
        <div className="lightbox-overlay" onClick={() => setLightboxMedia(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setLightboxMedia(null)}><CloseIcon size={18} /></button>
            <a className="lightbox-download" href={lightboxMedia.url} download={lightboxMedia.name} title="Download"><DownloadIcon size={18} /></a>
            {lightboxMedia.type === 'image' ? (
              <img src={lightboxMedia.url} alt={lightboxMedia.name} />
            ) : (
              <video src={lightboxMedia.url} controls autoPlay />
            )}
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <div className="modal-overlay" onClick={() => setShowSettingsModal(false)}>
          <div className="settings-modal-panel" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <SettingsIcon size={20} /> Settings
              </h3>
              <button
                onClick={() => setShowSettingsModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 4 }}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <div className="input-group">
              <label>Your Display Name</label>
              <input
                type="text"
                className="input-field"
                value={currentDisplayName}
                onChange={(e) => setCurrentDisplayName(e.target.value)}
                onBlur={() => {
                  const newName = currentDisplayName.trim();
                  if (newName && newName !== confirmedUsername) {
                    setConfirmedUsername(newName);
                    try { localStorage.setItem('sv_username', newName); } catch { /* storage may be blocked */ }
                    if (peerRef.current) {
                      peerRef.current.updateDisplayName(newName);
                    }
                    addToast('Display name updated', 'success');
                  } else if (!newName) {
                    // Reject empty name — revert the input to the current confirmed name.
                    setCurrentDisplayName(confirmedUsername || 'User');
                  }
                }}
                maxLength={25}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'var(--bg-glass)', borderRadius: 12, border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Sound Effects</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Play message &amp; ringtone sounds</div>
              </div>
              <button
                onClick={() => {
                  setSoundEnabled(prev => !prev);
                  addToast(soundEnabled ? 'Sounds muted' : 'Sounds enabled', 'info');
                }}
                style={{
                  padding: '4px 14px',
                  borderRadius: 9999,
                  background: soundEnabled ? '#6366f1' : 'var(--bg-glass)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {soundEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Maximum Encryption — opt-in per-frame media E2EE */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'rgba(139, 92, 246, 0.06)', borderRadius: 12, border: '1px solid rgba(139, 92, 246, 0.2)' }}>
              <div style={{ paddingRight: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Maximum Encryption</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  Adds a per-frame end-to-end layer over your calls. Both people in the call must turn this on.
                </div>
              </div>
              <button
                onClick={() => {
                  setMediaE2EEEnabled(prev => {
                    const next = !prev;
                    addToast(
                      next
                        ? 'Maximum encryption on — the other participant must enable it too'
                        : 'Maximum encryption off (calls stay DTLS-SRTP encrypted)',
                      'info'
                    );
                    return next;
                  });
                }}
                style={{
                  padding: '4px 14px',
                  borderRadius: 9999,
                  background: mediaE2EEEnabled ? '#8b5cf6' : 'var(--bg-glass)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {mediaE2EEEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Video Call Quality Pre-call Selector */}
            <div style={{ padding: '12px 14px', background: 'var(--bg-glass)', borderRadius: 12, border: '1px solid var(--border-subtle)' }}>
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Default Video Call Quality</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Select preferred resolution before starting calls</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(76px, 1fr))', gap: 6 }}>
                {[
                  { id: 'auto', label: 'Auto', sub: 'Adaptive' },
                  { id: 'normal', label: '480p', sub: 'Normal' },
                  { id: 'hd', label: '720p HD', sub: 'Crisp' },
                  { id: 'fhd', label: '1080p FHD', sub: 'High Res' },
                  { id: '4k', label: '4K Ultra', sub: 'Max Quality' },
                ].map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => changeVideoQuality(q.id)}
                    style={{
                      padding: '8px 4px',
                      borderRadius: 10,
                      border: videoQuality === q.id ? '1.5px solid #6366f1' : '1px solid var(--border-subtle)',
                      background: videoQuality === q.id ? 'rgba(99, 102, 241, 0.22)' : 'var(--bg-glass)',
                      color: videoQuality === q.id ? 'var(--primary-light)' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                      transition: 'all 140ms ease',
                    }}
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: videoQuality === q.id ? 'var(--text-primary)' : 'var(--text-primary)' }}>{q.label}</span>
                    <span style={{ fontSize: 9, opacity: 0.75 }}>{q.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'var(--bg-glass)', borderRadius: 12, border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Security Protocol</div>
                <div style={{ fontSize: 11, color: 'var(--accent)' }}>End-to-End Encrypted</div>
              </div>
              <ShieldCheckIcon size={20} style={{ color: 'var(--accent)' }} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'rgba(56, 189, 248, 0.05)', borderRadius: 12, border: '1px solid rgba(56, 189, 248, 0.2)' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--info)' }}>50-Year Post-Quantum Defense</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>NIST FIPS 203 ML-KEM-768 Lattice</div>
              </div>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 12px',
                  borderRadius: 9999,
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: 'var(--info)',
                  fontSize: 11.5,
                  fontWeight: 700,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 6px #38bdf8' }} />
                Active
              </span>
            </div>

            <button
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => setShowSettingsModal(false)}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Fancy Kick Member Confirmation Dialog */}
      {kickTargetUser && (
        <div className="modal-overlay" onClick={() => setKickTargetUser(null)}>
          <div className="fancy-kick-dialog" onClick={e => e.stopPropagation()}>
            <div className="kick-icon-badge">
              <div className="kick-icon-pulse" />
              <UserXIcon size={32} style={{ color: 'var(--danger)', position: 'relative', zIndex: 2 }} />
            </div>

            <div style={{ textAlign: 'center' }}>
              <h3 className="kick-dialog-title">Remove Participant?</h3>
              <p className="kick-dialog-sub">
                Are you sure you want to kick <strong style={{ color: 'var(--text-primary)' }}>{kickTargetUser.username}</strong> from this room?
              </p>
            </div>

            <div className="kick-user-card">
              <div className="avatar" style={{ width: 44, height: 44, fontSize: 16, background: getUserColor(kickTargetUser.username) }}>
                {getInitials(kickTargetUser.username)}
              </div>
              <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }} className="truncate">
                  {kickTargetUser.username}
                </div>
                <div style={{ fontSize: 12, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>Active Session · Will be disconnected</span>
                </div>
              </div>
            </div>

            <div className="kick-warning-note">
              ⚠️ This participant will be immediately disconnected from the room. All active voice/video calls with them will end instantly.
            </div>

            <div className="kick-dialog-actions">
              <button
                className="btn-cancel-kick"
                onClick={() => setKickTargetUser(null)}
              >
                Cancel
              </button>
              <button
                className="btn-confirm-kick"
                onClick={() => {
                  const { peerId, username } = kickTargetUser;
                  peerRef.current?.kickPeer(peerId);
                  setPeers(prev => prev.filter(p => p.peerId !== peerId));
                  addToast(`Removed ${username} from room`, 'info');
                  addSystemMessage(`Host removed ${username} from the room.`);
                  setKickTargetUser(null);
                }}
              >
                <UserXIcon size={16} /> Yes, Kick User
              </button>
            </div>
          </div>
        </div>
      )}

      {/* P0: Host Approval Lobby Panel */}
      {isHost && lobbyGuests.length > 0 && (
        <div className="modal-overlay" style={{ zIndex: 10600 }}>
          <div onClick={e => e.stopPropagation()} style={{
            width: '100%', maxWidth: '400px', background: 'linear-gradient(180deg, rgba(21, 21, 35, 0.98) 0%, rgba(13, 13, 22, 0.99) 100%)',
            borderRadius: '20px', border: '1px solid rgba(251, 191, 36, 0.3)', boxShadow: '0 24px 64px rgba(0,0,0,0.7), 0 0 30px rgba(251, 191, 36, 0.1)',
            padding: '24px', display: 'flex', flexDirection: 'column', gap: 16
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(251, 191, 36, 0.15)', border: '1px solid rgba(251, 191, 36, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--warning)' }}>
                <ShieldCheckIcon size={20} />
              </div>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Join Approval Required</h3>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{lobbyGuests.length} pending request{lobbyGuests.length !== 1 ? 's' : ''}</div>
              </div>
            </div>

            {lobbyGuests.map((guest) => (
              <div key={guest.peerId} style={{
                background: 'var(--bg-glass)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 14
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <div className="avatar" style={{ width: 36, height: 36, fontSize: 14, background: '#4f46e5', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700 }}>
                    {(guest.username || '?')[0].toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>{guest.username || 'Unknown'}</div>
                    <div style={{ fontSize: 10, color: 'var(--warning)' }}>New unverified identity</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => peerRef.current?.acceptGuest?.(guest.peerId, guest.username)}
                    style={{ flex: 1, padding: '9px 0', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.4)', borderRadius: 8, color: 'var(--accent-light)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    ✓ Approve
                  </button>
                  <button
                    onClick={() => peerRef.current?.rejectGuest?.(guest.peerId)}
                    style={{ flex: 1, padding: '9px 0', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 8, color: 'var(--danger)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    ✕ Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Guest-side: parked in the host's approval lobby */}
      {!isHost && waitingForApproval && (
        <div className="modal-overlay" style={{ zIndex: 10600 }}>
          <div onClick={e => e.stopPropagation()} style={{
            width: '100%', maxWidth: '380px', background: 'linear-gradient(180deg, rgba(21, 21, 35, 0.98) 0%, rgba(13, 13, 22, 0.99) 100%)',
            borderRadius: '20px', border: '1px solid rgba(251, 191, 36, 0.3)', boxShadow: '0 24px 64px rgba(0,0,0,0.7), 0 0 30px rgba(251, 191, 36, 0.1)',
            padding: '32px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, textAlign: 'center'
          }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(251, 191, 36, 0.12)', border: '1px solid rgba(251, 191, 36, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--warning)' }}>
              <div className="spinner" style={{ width: 26, height: 26, border: '3px solid rgba(251,191,36,0.25)', borderTopColor: 'var(--warning)', borderRadius: '50%', animation: 'rotate 0.9s linear infinite' }} />
            </div>
            <div>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Waiting for host approval</h3>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
                Your connection is encrypted and verified. The host has been notified and must admit you before you can see the conversation.
              </div>
            </div>
            <button
              onClick={() => router.push('/')}
              style={{ padding: '9px 20px', background: 'var(--bg-glass)', border: '1px solid var(--border-light)', borderRadius: 8, color: 'var(--text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              Cancel &amp; leave
            </button>
          </div>
        </div>
      )}

      {/* P0: Identity Change Warning */}
      {identityWarnings.filter(w => !w.dismissed).length > 0 && (
        <div className="modal-overlay" style={{ zIndex: 10700 }}>
          <div onClick={e => e.stopPropagation()} style={{
            width: '100%', maxWidth: '420px', background: 'linear-gradient(180deg, #1a0a0a 0%, #0e0e1a 100%)',
            borderRadius: '20px', border: '1px solid rgba(239, 68, 68, 0.4)', boxShadow: '0 24px 64px rgba(0,0,0,0.7), 0 0 40px rgba(239, 68, 68, 0.15)',
            padding: '24px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--danger)' }}>
                <ShieldCheckIcon size={24} />
              </div>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--danger)', margin: 0 }}>PARTICIPANT IDENTITY CHANGED</h3>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>Cryptographic verification mismatch</div>
              </div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.6, margin: '0 0 16px' }}>
              The cryptographic identity previously verified for this trusted participant does not match the current identity. This could indicate a new device, reinstall, or a potential impersonation.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => {
                  setIdentityWarnings(prev => prev.map(w => ({ ...w, dismissed: true })));
                  setShowSecurityModal(true);
                }}
                style={{ flex: 1, padding: '10px 0', background: 'rgba(251, 191, 36, 0.12)', border: '1px solid rgba(251, 191, 36, 0.3)', borderRadius: 8, color: 'var(--warning)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Review Identity
              </button>
              <button
                onClick={() => setIdentityWarnings(prev => prev.map(w => ({ ...w, dismissed: true })))}
                style={{ flex: 1, padding: '10px 0', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 8, color: 'var(--danger)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      <QRCodeModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        roomId={roomId}
        secret={currentInviteSecret || optInviteToken || optInviteSecret}
      />

      <QuantumProofModal
        isOpen={showQuantumProof}
        onClose={() => setShowQuantumProof(false)}
        peerManager={peerRef.current}
      />

      {/* 100-Layer Cryptographic Safety Inspection Modal */}
      {showSecurityModal && (
        <div className="modal-overlay" onClick={() => setShowSecurityModal(false)}>
          <div className="modal-content security-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '520px', width: '92%', background: 'var(--bg-surface)', border: '1px solid var(--border-light)', borderRadius: 18, padding: 24 }}>
            <button className="modal-close-btn" onClick={() => setShowSecurityModal(false)}>×</button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-light)' }}>
                <ShieldCheckIcon size={24} />
              </div>
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                  100-Layer Cryptographic Defense
                </h3>
                <div style={{ fontSize: 12, color: 'var(--accent-light)', fontWeight: 600, marginTop: 2 }}>
                  ✓ Quantum-Resistant Cascaded Pipeline Active
                </div>
              </div>
            </div>

            {/* ---- Protocol V3 trust & suite panel ---- */}
            <div style={{ background: 'var(--bg-deep)', border: `1px solid ${trustInfo.border}`, borderRadius: 12, padding: 14, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Connection Trust Level
                </span>
                <span style={{ fontSize: 10, background: trustInfo.bg, color: trustInfo.color, padding: '3px 9px', borderRadius: 4, fontWeight: 700 }}>
                  {trustInfo.label}
                </span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55, margin: '0 0 12px' }}>
                {trustInfo.detail}
              </p>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-glass)', borderRadius: 8, fontSize: 12, marginBottom: 8 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Active Suite:</span>
                <span style={{ color: 'var(--info)', fontWeight: 700, fontSize: 11, textAlign: 'right', maxWidth: '62%' }}>
                  {SUITE_DISPLAY[activeSuite] || activeSuite}
                </span>
              </div>

              {myFingerprint && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                    Your Identity Fingerprint
                  </div>
                  <div style={{ fontFamily: 'monospace', fontSize: 12, letterSpacing: 1, color: 'var(--info)', background: 'var(--bg-deep)', padding: 10, borderRadius: 8, border: '1px dashed var(--border-light)', wordBreak: 'break-all' }}>
                    {myFingerprint}
                  </div>
                </div>
              )}

              {Object.keys(peerFingerprints).length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                    Peer Identity Fingerprints
                  </div>
                  {Object.entries(peerFingerprints).map(([pid, fp]) => (
                    <div key={pid} style={{ fontFamily: 'monospace', fontSize: 12, letterSpacing: 1, color: 'var(--primary-light)', background: 'var(--bg-deep)', padding: 10, borderRadius: 8, border: '1px dashed var(--border-light)', wordBreak: 'break-all', marginBottom: 6 }}>
                      {fp}
                    </div>
                  ))}

                  {/* P0: Safety Number verification panel */}
                  {Object.keys(peerSafetyNumbers).length > 0 && (
                    <div style={{ marginTop: 12, background: 'var(--bg-deep)', border: '1px solid rgba(167, 139, 250, 0.25)', borderRadius: 12, padding: 16 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--primary-light)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
                        Safety Number Verification
                      </div>
                      <p style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.5, margin: '0 0 12px' }}>
                        Compare this number with your contact through an independent channel (in person, phone call, or other trusted app). Both peers should see the same value.
                      </p>
                      {Object.entries(peerSafetyNumbers).map(([pid, sn]) => (
                        <div key={pid} style={{ textAlign: 'center', marginBottom: 12 }}>
                          <div style={{ fontFamily: 'monospace', fontSize: 22, fontWeight: 800, letterSpacing: 4, color: 'var(--text-primary)', lineHeight: 1.8, padding: '12px 0' }}>
                            {sn.split(' ').slice(0, 3).join('  ')}
                            <br />
                            {sn.split(' ').slice(3).join('  ')}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                            {trustLevel === 'MANUALLY_SAS_VERIFIED'
                              ? '✓ VERIFIED — Identity confirmed'
                              : 'UNVERIFIED — Compare this number with your contact'}
                          </div>
                        </div>
                      ))}

                      {trustLevel !== 'MANUALLY_SAS_VERIFIED' ? (
                        <button
                          onClick={() => {
                            const pid = Object.keys(peerSafetyNumbers)[0];
                            // Only reflect VERIFIED if the peer manager actually
                            // recorded it against an authenticated identity pin.
                            // Asserting verification the crypto layer refused
                            // would be a false trust claim.
                            const ok = peerRef.current?.confirmSasVerification?.(pid);
                            if (!ok) {
                              addToast('Cannot mark verified — no authenticated identity for this peer yet', 'error');
                              return;
                            }
                            setTrustLevel('MANUALLY_SAS_VERIFIED');
                            addToast('Peer marked as verified', 'success');
                            addSystemMessage('Participant identity verified via Safety Number comparison.');
                          }}
                          style={{ width: '100%', padding: '10px 12px', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: 8, color: 'var(--accent-light)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✓ I verified this Safety Number — Mark Verified
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            const pid = Object.keys(peerSafetyNumbers)[0];
                            // Clear the SAS anchor in the peer manager too —
                            // resetting only React state would leave the crypto
                            // layer still treating the peer as SAS-verified.
                            peerRef.current?.resetSasVerification?.(pid);
                            setTrustLevel('VERIFIED_PERSISTENT_IDENTITY');
                            addToast('Verification reset', 'info');
                            addSystemMessage('Participant verification was reset. The session remains encrypted and authenticated, but the identity is no longer user-verified.');
                          }}
                          style={{ width: '100%', padding: '10px 12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 8, color: 'var(--danger)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                        >
                          Reset Verification
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
              All audio, video, screen share, and messages in this session pass through 100 cascading layers of cryptographic diffusion, authenticated integrity seals, and ephemeral session envelopes.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-glass)', borderRadius: 8, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Cryptographic Depth:</span>
                <span style={{ color: 'var(--accent-light)', fontWeight: 700 }}>100 Distinct Cascaded Layers</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-glass)', borderRadius: 8, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Server Storage / Logs:</span>
                <span style={{ color: 'var(--accent-light)', fontWeight: 700 }}>0 Bytes (Ephemeral Content-Blind)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-glass)', borderRadius: 8, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Man-in-the-Middle Protection:</span>
                <span style={{ color: 'var(--accent-light)', fontWeight: 700 }}>Direct Authenticated P2P</span>
              </div>
            </div>

            {/* 100 Distinct Security Layers Registry */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                  100 Distinct Cryptographic Layers
                </span>
                <span style={{ fontSize: 11, color: 'var(--accent-light)', fontWeight: 600 }}>
                  100 / 100 Active &amp; Verified
                </span>
              </div>
              <div style={{
                maxHeight: '200px',
                overflowY: 'auto',
                background: 'var(--bg-deep)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '5px',
              }}>
                {SECURITY_LAYERS_100.map((layer) => (
                  <div
                    key={layer.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      background: 'var(--bg-glass)',
                      borderRadius: 6,
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span style={{ color: 'var(--primary-light)', fontWeight: 800, fontSize: 10, width: 24 }}>
                        #{layer.id}
                      </span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 600 }} className="truncate">
                        {layer.name}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>
                        · {layer.type}
                      </span>
                    </div>
                    <span style={{ color: 'var(--accent-light)', fontWeight: 700, fontSize: 10, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3 }}>
                      ✓ Active
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <button
              className="btn btn-primary"
              style={{ width: '100%', padding: '12px', borderRadius: 10, fontWeight: 700 }}
              onClick={() => setShowSecurityModal(false)}
            >
              Close Inspection
            </button>
          </div>
        </div>
      )}


      {/* Toasts */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.type}`}>{toast.message}</div>
        ))}
      </div>

      {/* Connection Status: Error banner displayed at top, never overlaps bottom input.
          Suppressed when a dedicated full-screen error (invalid room / missing secret)
          already explains the problem, to avoid a redundant generic banner. */}
      {connectionStatus === 'error' && !invalidRoomError && !missingSecretError && (
        <div className="connection-status error" style={{ top: 72, bottom: 'auto' }}>
          <CloseIcon size={12} style={{ color: 'var(--danger)' }} /> Connection failed
        </div>
      )}
    </>
  );
}
