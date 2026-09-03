'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { PeerManager } from '@/lib/peer';
import { FileReceiver, sendFile, sendFileToPeers, fileToDataUrl } from '@/lib/fileTransfer';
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
  playMessageSound,
  playConnectSound,
  playDisconnectSound,
  playRingtone,
  playCallEndSound,
} from '@/lib/sounds';
import EmojiPicker from './EmojiPicker';
import {
  AetheraLogo,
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
} from './Icons';


// IndexedDB File Storage Helper
const openDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') { reject(new Error('Browser only')); return; }
    const request = indexedDB.open('aethera_files_db', 1);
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
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  if (isVideo) {
    return <video ref={ref} autoPlay playsInline muted={muted} style={style} className={className} {...props} />;
  }
  return <audio ref={ref} autoPlay muted={muted} style={style} className={className} {...props} />;
};


export default function ChatRoom({ roomId, username, isHost, options = {} }) {
  const router = useRouter();

  // Core State
  const [messages, setMessages] = useState(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = localStorage.getItem(`aethera_history_${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        } catch (e) { console.error('Failed to parse chat history:', e); }
      }
    }
    return [];
  });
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

  // Call state
  const [callState, setCallState] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState([]);
  const callStateRef = useRef(null);
  const localStreamRef = useRef(null);

  useEffect(() => { callStateRef.current = callState; }, [callState]);
  useEffect(() => { localStreamRef.current = localStream; }, [localStream]);

  // Call persistence
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      if (callState) sessionStorage.setItem(`aethera_call_active_${roomId}`, callState);
      else sessionStorage.removeItem(`aethera_call_active_${roomId}`);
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
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSwapped, setIsSwapped] = useState(false); // PiP view swap
  const rawStreamRef = useRef(null);

  // Message Reactions, Hover State & Action Sheet
  const [messageReactions, setMessageReactions] = useState(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = localStorage.getItem(`aethera_reactions_${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch (e) { console.error('Failed to parse reactions:', e); }
      }
    }
    return {};
  });

  // Track which reactions THIS user has made (for toggle/unreact)
  const [myReactions, setMyReactions] = useState(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = localStorage.getItem(`aethera_myreactions_${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch (e) { /* ignore */ }
      }
    }
    return {};
  });

  // Message editing state
  const [editingMsgId, setEditingMsgId] = useState(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      if (Object.keys(messageReactions).length > 0) {
        localStorage.setItem(`aethera_reactions_${roomId}`, JSON.stringify(messageReactions));
      }
      localStorage.setItem(`aethera_myreactions_${roomId}`, JSON.stringify(myReactions));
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

  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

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
  const optApproval = options.requiresApproval || false;

  // Initialize peer connection
  useEffect(() => {
    const peer = new PeerManager();
    peerRef.current = peer;

    const fileReceiver = new FileReceiver();
    fileReceiverRef.current = fileReceiver;

    peer.onPeerOpen = () => {
      setConnectionStatus('waiting');
      if (!hasAnnouncedInitRef.current) {
        hasAnnouncedInitRef.current = true;
        if (isHost) addSystemMessage('Room created. Waiting for someone to join...');
        else addSystemMessage('Connecting to room...');
      }
    };

    peer.onPeerError = (err) => {
      console.error('Peer error:', err);
      if (err.type === 'peer-unavailable') {
        setConnectionStatus('error');
        addToast('Room not found. The host may not be online.', 'error');
        addSystemMessage('Could not connect. Make sure the host is online.');
      }
    };

    peer.onPeerConnected = () => {
      setIsConnected(true);
      setConnectionStatus('connected');
      playConnectSound();
    };

    peer.onEncryptionReady = (peerId, peerUsername) => {
      const currentPeers = peer.getConnectedPeers();
      setPeers(currentPeers);
      setIsConnected(true);
      setConnectionStatus('connected');

      if (!announcedPeersRef.current.has(peerUsername)) {
        announcedPeersRef.current.add(peerUsername);
        addSystemMessage(`E2E encryption active with ${peerUsername}.`);
        addToast(`${peerUsername} joined the room`, 'success');
      }

      // Auto-call new peer if we're already in a call
      if (callStateRef.current && localStreamRef.current) {
        const call = peer.peer.call(peerId, localStreamRef.current, {
          metadata: { type: callStateRef.current, username },
        });
        call.on('stream', (remote) => {
          setRemoteStreams(prev => {
            if (prev.some(s => s.peerId === peerId)) return prev;
            return [...prev, { peerId, username: peerUsername, stream: remote }];
          });
          peer.mediaConnections.set(peerId, call);
        });
        call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== peerId)));
      }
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
      // Never render echo from ourselves
      if (message.sender === username) return;

      setMessages(prev => {
        const existingIdx = prev.findIndex(m => m.id === message.id);
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          const merged = {
            ...message,
            ...existing,
            fileUrl: existing.fileUrl || message.fileUrl,
            fileReady: existing.fileReady || message.fileReady,
            received: true,
          };
          const next = [...prev];
          next[existingIdx] = merged;
          return next;
        }
        return [...prev, { ...message, received: true }];
      });
      playMessageSound();
    };

    peer.onTyping = (peerId, typing) => setRemoteTyping(typing);

    peer.onFileData = (peerId, data) => {
      const result = fileReceiver.handleData(data);
      if (result?.type === 'file-progress') {
        setTransferProgress(prev => ({ ...prev, [result.fileId]: result.progress }));
      }
    };

    fileReceiver.onFileComplete = (result) => {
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
        return [...prev, {
          id: result.messageId,
          type: 'file',
          text: '',
          sender: 'Peer',
          fileName: result.fileName,
          fileSize: result.fileSize,
          fileType: result.fileType,
          fileUrl: result.url,
          fileReady: true,
          timestamp: Date.now(),
          received: true,
        }];
      });
    };

    peer.onCallIncoming = async (call) => {
      const callType = call.metadata?.type === 'audio' ? 'audio' : 'video';
      const savedCall = typeof window !== 'undefined' ? sessionStorage.getItem(`aethera_call_active_${roomId}`) : null;

      if (callStateRef.current || savedCall) {
        try {
          if (!localStreamRef.current) {
            setCallState(callType);
            const rawStream = await getUserMediaSafe({
              video: callType === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
              audio: true,
            });
            rawStreamRef.current = rawStream;
            const hasVideo = rawStream.getVideoTracks().length > 0;
            if (!hasVideo && callType === 'video') setCallState('audio');
            setLocalStream(rawStream);
            if (peerRef.current) peerRef.current.localStream = rawStream;
            localStreamRef.current = rawStream;
          }
          call.answer(localStreamRef.current);
          call.on('stream', (remote) => {
            setRemoteStreams(prev => {
              if (prev.some(s => s.peerId === call.peer)) return prev;
              return [...prev, { peerId: call.peer, username: call.metadata?.username || 'Guest', stream: remote }];
            });
            peer.mediaConnections.set(call.peer, call);
          });
          call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== call.peer)));
        } catch (err) { console.error('Auto-answer failed:', err); }
      } else {
        playRingtone();
        setIncomingCall({ call, type: callType, from: call.metadata?.username || 'Unknown' });
      }
    };

    peer.onCallStream = (peerId, remote, local) => {
      setRemoteStreams(prev => {
        if (prev.some(s => s.peerId === peerId)) return prev;
        const peerInfo = peer.peerPublicKeys.get(peerId);
        return [...prev, { peerId, username: peerInfo?.username || 'Guest', stream: remote }];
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
          addToast('Call ended.', 'info');
          handleCallEnd();
        }
        return remaining;
      });
    };

    peer.onCallEndedByHost = () => {
      addToast('Call ended by host.', 'info');
      handleCallEnd();
    };

    peer.onLobbyWaiting = () => addSystemMessage('Waiting for admission...');
    peer.onLobbyAdmitted = () => {
      if (!hasAdmittedToastRef.current) {
        hasAdmittedToastRef.current = true;
        addToast('Admitted to room!', 'success');
      }
    };
    peer.onLobbyUpdate = () => {};
    peer.onHandRaise = () => {};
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

    peer.onRemoteMute = () => {};
    peer.onRemoteCamOff = () => {};
    peer.onKicked = () => {
      addToast('You have been removed from this room by the host.', 'error');
      setTimeout(() => router.push('/'), 2000);
    };

    peer.init(roomId, username, isHost, { isPrivate: optPrivate, password: optPassword, requiresApproval: optApproval }).catch(err => {
      console.error('Failed to init peer:', err);
      setConnectionStatus('error');
    });

    return () => peer.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, username, isHost, optPrivate, optPassword, optApproval]);

  // Auto-scroll
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // Load/restore chat history
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = localStorage.getItem(`aethera_history_${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const restoreUrls = async () => {
              const restored = await Promise.all(parsed.map(async (msg) => {
                if (msg.fileReady && msg.id) {
                  const stored = await getFileBlob(msg.id);
                  if (stored) {
                    const url = typeof stored === 'string' ? stored : URL.createObjectURL(stored);
                    return { ...msg, fileUrl: url };
                  }
                }
                return msg;
              }));
              setMessages(restored);
            };
            restoreUrls();
          }
        } catch (e) { console.error('Failed to load chat history:', e); }
      }
    }
  }, [roomId]);

  // Persist messages (strip data and blob URLs from localStorage)
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      const cleaned = messages.map(msg => (msg.fileUrl?.startsWith('blob:') || msg.fileUrl?.startsWith('data:')) ? { ...msg, fileUrl: null } : msg);
      localStorage.setItem(`aethera_history_${roomId}`, JSON.stringify(cleaned));
    }
  }, [messages, roomId]);

  // Attach local video stream
  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
  }, [localStream]);

  // Call timer
  useEffect(() => {
    if (callState) {
      setCallDuration(0);
      callTimerRef.current = setInterval(() => setCallDuration(prev => prev + 1), 1000);
    } else {
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    }
    return () => { if (callTimerRef.current) clearInterval(callTimerRef.current); };
  }, [callState]);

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
      replyTo: replyTo ? { id: replyTo.id, text: replyTo.text, sender: replyTo.sender } : null,
    };

    setMessages(prev => [...prev, messageObj]);
    await peerRef.current?.sendMessage(messageObj);

    if (selectedFiles.length > 0) {
      for (const file of selectedFiles) {
        const fileMessageId = generateMessageId();
        const fileDataUrl = await fileToDataUrl(file);
        storeFileBlob(fileMessageId, fileDataUrl);
        const fileMessage = {
          id: fileMessageId, type: 'file', text: '', sender: username,
          color: getUserColor(username), timestamp: Date.now(),
          fileName: file.name, fileSize: file.size, fileType: file.type || 'application/octet-stream',
          fileUrl: fileDataUrl, fileReady: true,
        };
        setMessages(prev => [...prev, fileMessage]);
        await peerRef.current?.sendMessage({ ...fileMessage, fileUrl: null, fileReady: false });

        if (peerRef.current) {
          sendFileToPeers(
            peerRef.current.connections,
            peerRef.current.peerPublicKeys,
            username,
            file,
            (progress) => setTransferProgress(prev => ({ ...prev, [fileMessageId]: progress })),
            fileMessageId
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
          fileName: file.name, fileSize: file.size, fileType: file.type,
          fileUrl: fileDataUrl, fileReady: true,
        };
        setMessages(prev => [...prev, fileMessage]);
        await peerRef.current?.sendMessage({ ...fileMessage, fileUrl: null, fileReady: false });

        if (peerRef.current) {
          sendFileToPeers(
            peerRef.current.connections,
            peerRef.current.peerPublicKeys,
            username,
            file,
            (progress) => setTransferProgress(prev => ({ ...prev, [fileMessageId]: progress })),
            fileMessageId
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
      const rawStream = await getUserMediaSafe({
        video: type === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: true,
      });
      rawStreamRef.current = rawStream;
      const hasVideo = rawStream.getVideoTracks().length > 0;
      const actualType = hasVideo ? 'video' : 'audio';
      if (actualType === 'audio' && type === 'video') setCallState('audio');

      setLocalStream(rawStream);
      if (peerRef.current) peerRef.current.localStream = rawStream;

      peerList.forEach(peerInfo => {
        const call = peerRef.current.peer.call(peerInfo.peerId, rawStream, {
          metadata: { type: actualType, username },
        });
        call.on('stream', (remote) => {
          setRemoteStreams(prev => {
            if (prev.some(s => s.peerId === peerInfo.peerId)) return prev;
            return [...prev, { peerId: peerInfo.peerId, username: peerInfo.username, stream: remote }];
          });
          peerRef.current.mediaConnections.set(peerInfo.peerId, call);
        });
        call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== peerInfo.peerId)));
      });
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
        video: incomingCall.type === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: true,
      });
      rawStreamRef.current = rawStream;
      const hasVideo = rawStream.getVideoTracks().length > 0;
      if (!hasVideo && incomingCall.type === 'video') setCallState('audio');

      setLocalStream(rawStream);
      if (peerRef.current) peerRef.current.localStream = rawStream;

      incomingCall.call.answer(rawStream);
      incomingCall.call.on('stream', (remote) => {
        setRemoteStreams(prev => {
          const fromPeerId = incomingCall.call.peer;
          if (prev.some(s => s.peerId === fromPeerId)) return prev;
          return [...prev, { peerId: fromPeerId, username: incomingCall.from, stream: remote }];
        });
        peerRef.current.mediaConnections.set(incomingCall.call.peer, incomingCall.call);
      });
      incomingCall.call.on('close', () => setRemoteStreams(prev => prev.filter(s => s.peerId !== incomingCall.call.peer)));
      setIncomingCall(null);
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
    setLocalStream(null);
    setRemoteStreams([]);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
    setIsSwapped(false);
    playCallEndSound();
    addSystemMessage('📞 Call ended');
    if (typeof window !== 'undefined' && roomId) sessionStorage.removeItem(`aethera_call_active_${roomId}`);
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
    if (confirm(`Remove ${peerUsername} from this room?`)) {
      peerRef.current?.kickPeer(peerId);
      setPeers(prev => prev.filter(p => p.peerId !== peerId));
      addToast(`Removed ${peerUsername}`, 'info');
      addSystemMessage(`Host removed ${peerUsername} from the room.`);
    }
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
  };

  const toggleCamera = () => {
    const next = !isCameraOff;
    if (rawStreamRef.current) rawStreamRef.current.getVideoTracks().forEach(t => t.enabled = !next);
    if (localStream) localStream.getVideoTracks().forEach(t => t.enabled = !next);
    setIsCameraOff(next);
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      await peerRef.current?.stopScreenShare();
      setIsScreenSharing(false);
    } else {
      try { await peerRef.current?.startScreenShare(); setIsScreenSharing(true); }
      catch (err) { addToast('Screen sharing cancelled', 'info'); }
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
      return <div key={msg.id} className="system-message">{msg.text}</div>;
    }

    const isSent = msg.sender === username;
    const isHovered = hoveredMsgId === msg.id;
    const isReacting = reactingMsgId === msg.id;

    return (
      <div
        key={msg.id}
        className={`message-wrapper ${isSent ? 'sent' : 'received'}`}
        onMouseEnter={() => setHoveredMsgId(msg.id)}
        onMouseLeave={() => { setHoveredMsgId(null); setReactingMsgId(null); }}
      >
        {!isSent && (
          <div className="user-avatar" style={{ background: msg.color || getUserColor(msg.sender), width: 30, height: 30, fontSize: '11px' }}>
            {getInitials(msg.sender)}
          </div>
        )}

        {/* Hover Toolbar */}
        <div className="message-hover-toolbar">
          <button
            onClick={(e) => { e.stopPropagation(); setReplyTo(msg); }}
            title="Reply"
          >
            <ReplyIcon size={13} />
          </button>
          {msg.text && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard.writeText(msg.text);
                addToast('Copied to clipboard', 'info');
              }}
              title="Copy"
            >
              <CopyIcon size={13} />
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setReactingMsgId(isReacting ? null : msg.id);
            }}
            title="React"
          >
            <SmileIcon size={13} />
          </button>
        </div>

        {/* Quick Reaction Picker */}
        {isReacting && (
          <div className="quick-react-picker" onClick={(e) => e.stopPropagation()}>
            {['👍', '❤️', '😂', '🔥', '👏', '🚀'].map(emoji => (
              <button key={emoji} onClick={() => handleAddReaction(msg.id, emoji)}>
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Message Action Sheet with Edit, Delete, Reply, Copy, React */}
        {activeMenuMsgId === msg.id && (
          <div className="message-action-sheet" onClick={(e) => e.stopPropagation()}>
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
                  style={{ color: '#f87171' }}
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
            setActiveMenuMsgId(prev => prev === msg.id ? null : msg.id);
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
                setActiveMenuMsgId(prev => prev === msg.id ? null : msg.id);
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

          {msg.text && <div className="message-text">{msg.text}</div>}

          <div className="message-meta">
            {msg.edited && <span style={{ fontSize: '9px', opacity: 0.65, fontStyle: 'italic', marginRight: '4px' }}>edited</span>}
            <span className="message-time">{formatTime(msg.timestamp)}</span>
            {isSent && <DoubleCheckIcon size={14} className="message-status-svg" />}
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

  return (
    <>
      <div className="chat-container">
        {/* Sidebar */}
        <aside className={`chat-sidebar ${showSidebar ? 'open' : ''}`}>
          <div className="sidebar-header">
            <button className="back-btn" onClick={() => router.push('/')}>
              ← Back
            </button>
            <button className="btn-icon" style={{ display: showSidebar ? 'flex' : 'none' }} onClick={() => setShowSidebar(false)}>
              <CloseIcon size={18} />
            </button>
          </div>

          <div className="room-info">
            <h3><AetheraLogo size={14} /> Room</h3>
            <div className="room-code-badge-container" onClick={copyRoomCode}>
              <span className="room-id-value">{roomId}</span>
              <span className="copy-action-text">{copied ? '✓ Copied' : 'Copy'}</span>
            </div>
            <button
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', width: '100%', marginTop: '6px', fontSize: '11px' }}
              onClick={() => {
                const link = `${window.location.origin}/?action=join&room=${roomId}`;
                navigator.clipboard.writeText(link);
                addToast('Invite link copied!', 'success');
              }}
            >
              <LinkIcon size={12} /> Copy Invite Link
            </button>
            <div className="encryption-badge" style={{ marginTop: '10px' }}>
              <LockIcon size={11} /> E2E Encrypted
            </div>
          </div>

          <div className="users-section">
            <h4>Online — {peers.length + 1}</h4>
            <div className="user-item">
              <div className="user-avatar" style={{ background: getUserColor(username) }}>
                {getInitials(username)}
                <div className="status-dot online" />
              </div>
              <div>
                <div className="user-name">{username} (You)</div>
                <div className="user-status-text">{isHost ? 'Host' : 'Guest'}</div>
              </div>
            </div>
            {peers.map((peer) => (
              <div key={peer.peerId} className="user-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <div className="user-avatar" style={{ background: getUserColor(peer.username) }}>
                    {getInitials(peer.username)}
                    <div className="status-dot online" />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{peer.username}</div>
                    <div className="user-status-text">
                      {peer.encrypted ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--success)' }}>
                          <LockIcon size={9} /> Encrypted
                        </span>
                      ) : 'Connecting...'}
                    </div>
                  </div>
                </div>
                {isHost && (
                  <button
                    className="btn btn-sm"
                    style={{
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      color: '#f87171',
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
              <div className="chat-header-info">
                <h2>
                  <ChatIcon size={15} /> {roomId}
                  {isConnected && (
                    <span className="connection-badge">
                      <span className="quality-dot" /> Direct P2P
                    </span>
                  )}
                </h2>
                <div className={`status ${remoteTyping ? 'typing' : ''}`}>
                  {remoteTyping ? 'typing...' : isConnected ? `${peers.length + 1} online · Encrypted` : 'Waiting for connection...'}
                </div>
              </div>
            </div>
            <div className="chat-header-actions">
              <button className="btn-icon" onClick={() => startCall('audio')} title="Audio Call">
                <PhoneIcon size={18} />
              </button>
              <button className="btn-icon" onClick={() => startCall('video')} title="Video Call">
                <VideoIcon size={18} />
              </button>
              <button className={`btn-icon ${showSidebar ? 'active' : ''}`} onClick={() => setShowSidebar(!showSidebar)} title="Members">
                <UsersIcon size={18} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            className="messages-area"
            style={{ flex: 1, overflowY: 'auto' }}
            onClick={() => {
              setActiveMenuMsgId(null);
              setReactingMsgId(null);
            }}
          >
            {messages.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><LockIcon size={28} /></div>
                <h3>End-to-End Encrypted</h3>
                <p>Messages are encrypted with AES-256-GCM. No one can read your conversations.</p>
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

          {/* Input */}
          <div className="message-input-area">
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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 14px', background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '8px', margin: '0 0 6px 0', fontSize: '12px', color: '#a5b4fc' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <EditIcon size={14} /> Editing message...
                </span>
                <button
                  style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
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
              <div className="input-container" style={{ position: 'relative' }}>
                <div className="input-actions">
                  <button onClick={() => setShowEmoji(!showEmoji)} title="Emoji"><SmileIcon size={20} /></button>
                  <button onClick={() => fileInputRef.current?.click()} title="Attach"><ClipIcon size={20} /></button>
                  <button onClick={startRecording} title="Voice Note"><MicIcon size={20} /></button>
                </div>

                <textarea
                  ref={textareaRef}
                  value={inputText}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  placeholder={isConnected ? 'Type a message...' : 'Waiting for connection...'}
                  disabled={!isConnected}
                  rows={1}
                />

                <button className="send-btn" onClick={sendMessage} disabled={!isConnected || (!inputText.trim() && selectedFiles.length === 0)} title="Send">
                  <SendIcon size={16} />
                </button>

                {showEmoji && (
                  <EmojiPicker onSelect={(emoji) => setInputText(prev => prev + emoji)} onClose={() => setShowEmoji(false)} />
                )}
              </div>
            )}

            <input ref={fileInputRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip" style={{ display: 'none' }} onChange={handleFileSelect} />
          </div>
        </main>
      </div>

      {/* Video Call Overlay — Ultra-Professional PiP Layout */}
      {callState === 'video' && (
        <div className="call-overlay video-call-mode" style={{ position: 'fixed', inset: 0, zIndex: 500, background: '#050508', display: 'flex', flexDirection: 'column' }}>
          {/* Top Header Bar */}
          <div style={{ position: 'absolute', top: 20, left: 20, right: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 40, pointerEvents: 'none' }}>
            <div className="call-status" style={{ pointerEvents: 'auto' }}>
              <span style={{ width: 6, height: 6, background: 'var(--success)', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
              Video Call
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
                  {isSwapped ? `${username} (You)` : remoteStreams[0].username}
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
                  <div style={{ width: '100%', height: '100%', background: '#090912', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div className="audio-avatar" style={{ width: 100, height: 100, fontSize: 32, background: 'var(--primary-dark)' }}>
                      {getInitials(username)}
                    </div>
                  </div>
                )}
                <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: 'rgba(14, 14, 22, 0.85)', backdropFilter: 'blur(16px)', border: '1px solid rgba(255,255,255,0.1)', padding: '20px 32px', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', boxShadow: '0 12px 36px rgba(0,0,0,0.6)' }}>
                  <div className="spinner" />
                  <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>Calling...</span>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Waiting for user to connect</span>
                </div>
                <span className="video-peer-name" style={{ position: 'absolute', bottom: '90px', left: '24px' }}>
                  {username} (You)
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
                  border: '2px solid rgba(255, 255, 255, 0.25)',
                  boxShadow: '0 10px 32px rgba(0,0,0,0.65)',
                  background: '#090912',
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
                  <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#12121e', gap: 6 }}>
                    <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--primary-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 16 }}>
                      {getInitials(username)}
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
            <button className="btn-icon end-call" onClick={handleCallEnd} title="End Call">
              <PhoneOffIcon size={22} />
            </button>
          </div>
        </div>
      )}

      {/* Audio Call Overlay */}
      {callState === 'audio' && (
        <div className="call-overlay">
          <div className="audio-call-visual">
            <div className="call-status">
              <span style={{ width: 6, height: 6, background: 'var(--success)', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
              Audio Call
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

      {/* Toasts */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.type}`}>{toast.message}</div>
        ))}
      </div>

      {/* Connection Status */}
      {connectionStatus !== 'connected' && (
        <div className={`connection-status ${connectionStatus}`}>
          {connectionStatus === 'connecting' && <><div className="spinner spinner-sm" /> Connecting...</>}
          {connectionStatus === 'waiting' && <><span style={{ width: 6, height: 6, background: 'var(--warning)', borderRadius: '50%', animation: 'pulse 2s infinite' }} /> Waiting for peer...</>}
          {connectionStatus === 'error' && <><CloseIcon size={12} style={{ color: 'var(--danger)' }} /> Connection failed</>}
        </div>
      )}
    </>
  );
}
