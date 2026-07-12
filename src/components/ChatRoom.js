'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { PeerManager } from '@/lib/peer';
import { FileReceiver, sendFile } from '@/lib/fileTransfer';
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
import ReportGenerator from './ReportGenerator';
import {
  AetheraLogo,
  LockIcon,
  LockOpenIcon,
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
  UsersIcon,
  FileIcon,
  FileImageIcon,
  FileVideoIcon,
  DownloadIcon,
  SmileIcon,
  ReportIcon,
  PlayIcon,
  PauseIcon,
  SparklesIcon,
  StopIcon,
  LinkIcon,
  PowerOffIcon,
  BanIcon,
  HandIcon,
  PaletteIcon,
  FlipCameraIcon,
  RotateCameraIcon,
  WandIcon,
  MicEnhanceIcon,
  GridIcon,
  PinIcon,
  SpeakerIcon,
} from './Icons';
import { VideoProcessor, VIDEO_EFFECTS } from './VideoProcessor';
import { AudioProcessor, AUDIO_MODES, buildAudioConstraints } from './AudioProcessor';


// IndexedDB File Storage Helper
const openDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Browser only'));
      return;
    }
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
  } catch (e) {
    console.error('Failed to store blob in IndexedDB:', e);
  }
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

// Custom Voice Message Player Component
function VoiceMessagePlayer({ audioUrl, fileName, fileSize }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMetadata = () => setDuration(audio.duration);
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
    };
  }, [audioUrl]);

  const togglePlay = (e) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().catch(err => console.error('Audio play failed:', err));
      setIsPlaying(true);
    }
  };

  const handleProgressClick = (e) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !duration) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    const newTime = (clickX / width) * duration;
    audio.currentTime = newTime;
    setCurrentTime(newTime);
  };

  return (
    <div className="voice-message-player" onClick={(e) => e.stopPropagation()}>
      <audio ref={audioRef} src={audioUrl} preload="metadata" />
      
      <button className="play-pause-btn" onClick={togglePlay}>
        {isPlaying ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
      </button>

      <div className="voice-player-info">
        <div className="progress-slider" onClick={handleProgressClick}>
          <div 
            className="progress-fill" 
            style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
          />
        </div>
        <div className="voice-meta-row">
          <span>{formatDuration(Math.round(currentTime))} / {duration ? formatDuration(Math.round(duration)) : '00:00'}</span>
          <span>{formatFileSize(fileSize)}</span>
        </div>
      </div>
    </div>
  );
}

// Helper component for file icons
const RenderFileIcon = ({ mimeType, size = 20, className = "" }) => {
  const category = getFileCategory(mimeType);
  if (category === 'image') return <FileImageIcon size={size} className={className} />;
  if (category === 'video') return <FileVideoIcon size={size} className={className} />;
  return <FileIcon size={size} className={className} />;
};

const DoubleCheckIcon = ({ size = 16, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polyline points="20 6 9 17 4 12"></polyline>
    <polyline points="22 10 15 17 13 15"></polyline>
  </svg>
);

const VideoFeed = ({ stream, className, ...props }) => {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return <video ref={ref} className={className} autoPlay playsInline {...props} />;
};

export default function ChatRoom({ roomId, username, isHost, options = {} }) {
  const router = useRouter();

  // State
  const [inLobbyWaiting, setInLobbyWaiting] = useState(false);
  const [lobbyQueue, setLobbyQueue] = useState([]);
  const [isLocked, setIsLocked] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [raisedHands, setRaisedHands] = useState({});
  const [reactionList, setReactionList] = useState([]);
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [messages, setMessages] = useState(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = localStorage.getItem(`aethera_history_${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        } catch (e) {
          console.error('Failed to parse initial chat history:', e);
        }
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
  const [showReport, setShowReport] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [filePreviewUrls, setFilePreviewUrls] = useState([]);
  const [transferProgress, setTransferProgress] = useState({});

  // Call state
  const [callState, setCallState] = useState(null); // null | 'video' | 'audio'
  const [incomingCall, setIncomingCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState([]);
  const callStateRef = useRef(null);
  const localStreamRef = useRef(null);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);


  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      if (callState) {
        sessionStorage.setItem(`aethera_call_active_${roomId}`, callState);
      } else {
        sessionStorage.removeItem(`aethera_call_active_${roomId}`);
      }
    }
  }, [callState, roomId]);

  // Prevent accidental refresh/unload during active call
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (callState) {
        e.preventDefault();
        e.returnValue = 'Are you sure you want to leave the active call?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [callState]);

  // Pre-capture media stream on load/mount if call was active
  useEffect(() => {
    const savedCall = typeof window !== 'undefined' ? sessionStorage.getItem(`aethera_call_active_${roomId}`) : null;
    if (savedCall && !callState) {
      console.log(`[Auto-Restore] Pre-capturing media stream for call: ${savedCall}`);
      
      const captureStreamOnLoad = async () => {
        try {
          setCallState(savedCall);
          const rawStream = await getUserMediaWithFallback({
            video: savedCall === 'video' ? {
              facingMode: cameraFacingModeRef.current,
              width: { ideal: 1280 },
              height: { ideal: 720 }
            } : false,
            audio: buildAudioConstraints(audioModeRef.current),
          });
          rawStreamRef.current = rawStream;

          const hasVideo = rawStream.getVideoTracks().length > 0;
          const actualType = hasVideo ? 'video' : 'audio';
          if (actualType === 'audio' && savedCall === 'video') {
            setCallState('audio');
          }

          const processedStream = await getProcessedStream(rawStream, actualType);
          setLocalStream(processedStream);
          if (peerRef.current) {
            peerRef.current.localStream = processedStream;
          }
          localStreamRef.current = processedStream;
        } catch (err) {
          console.error('[Auto-Restore] Pre-capture failed:', err);
          setCallState(null);
          sessionStorage.removeItem(`aethera_call_active_${roomId}`);
        }
      };

      captureStreamOnLoad();
    }
  }, [roomId]);


  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const colorRef = useRef('#14b8a6');
  const prevPosRef = useRef({ x: 0, y: 0 });
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [activeLayout, setActiveLayout] = useState('speaker'); // 'speaker' | 'grid'
  const [activeFilter, setActiveFilter] = useState('none'); // 'none' | 'blur' | 'grayscale' | 'sepia' | 'vintage'
  const [remoteFilter, setRemoteFilter] = useState('none');
  const [showEffects, setShowEffects] = useState(false);

  // Advanced Call Enhancement States & Refs
  const [videoEffect, setVideoEffect] = useState('none');
  const [audioMode, setAudioMode] = useState('normal');
  const [cameraRotation, setCameraRotation] = useState(0);
  const [cameraMirrored, setCameraMirrored] = useState(true);
  const [cameraFacingMode, setCameraFacingMode] = useState('user');
  const [pinnedSpeaker, setPinnedSpeaker] = useState(null);

  const cameraFacingModeRef = useRef(cameraFacingMode);
  const audioModeRef = useRef(audioMode);

  useEffect(() => {
    cameraFacingModeRef.current = cameraFacingMode;
  }, [cameraFacingMode]);

  useEffect(() => {
    audioModeRef.current = audioMode;
  }, [audioMode]);


  const videoProcessorRef = useRef(null);
  const audioProcessorRef = useRef(null);
  const rawStreamRef = useRef(null);


  // Audio Recording (Voice Notes)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);

  // Copy status feedback
  const [copied, setCopied] = useState(false);

  // Lightbox
  const [lightboxMedia, setLightboxMedia] = useState(null);

  // Toasts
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

  const [audioOutputs, setAudioOutputs] = useState([]);
  const [selectedAudioOutput, setSelectedAudioOutput] = useState('');

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then(devices => {
        const outputs = devices.filter(d => d.kind === 'audiooutput');
        setAudioOutputs(outputs);
        if (outputs.length > 0 && !selectedAudioOutput) {
          setSelectedAudioOutput(outputs[0].deviceId);
        }
      });
    }
  }, [callState]);

  const handleAudioOutputChange = async (deviceId) => {
    setSelectedAudioOutput(deviceId);
    const audios = document.querySelectorAll('audio, video');
    audios.forEach(el => {
      if (el.setSinkId) {
        el.setSinkId(deviceId).catch(err => console.error("setSinkId failed:", err));
      }
    });
    addToast('Audio output device updated', 'info');
  };


  // Add toast
  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  }, []);

  // Add system message
  const addSystemMessage = useCallback((text) => {
    setMessages(prev => [...prev, {
      id: generateMessageId(),
      type: 'system',
      text,
      timestamp: Date.now(),
    }]);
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

    // Set up event handlers
    peer.onPeerOpen = () => {
      setConnectionStatus('waiting');
      if (isHost) {
        addSystemMessage('Room created. Waiting for someone to join...');
      } else {
        addSystemMessage('Connecting to room...');
      }
    };

    peer.onPeerError = (err) => {
      console.error('Peer error:', err);
      if (err.type === 'peer-unavailable') {
        setConnectionStatus('error');
        addToast('Room not found. The host may not be online.', 'error');
        addSystemMessage('Could not connect to the room. Make sure the host is online.');
      }
    };

    peer.onPeerConnected = (peerId) => {
      setIsConnected(true);
      setConnectionStatus('connected');
      playConnectSound();
    };

    peer.onEncryptionReady = (peerId, peerUsername) => {
      setPeers(peer.getConnectedPeers());
      setIsConnected(true);
      setConnectionStatus('connected');
      addSystemMessage(`E2E encryption active with ${peerUsername}.`);
      addToast(`${peerUsername} joined the room`, 'success');

      // Send current filter state to ensure synchronization
      if (activeFilter !== 'none') {
        peerRef.current?.connections.get(peerId)?.send({
          type: 'filter-change',
          filter: activeFilter
        });
      }

      // If we are currently in a call, automatically call the new peer
      if (callStateRef.current && localStreamRef.current) {
        console.log(`[Mesh Call] Auto-calling newly joined peer: ${peerUsername}`);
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
        call.on('close', () => {
          setRemoteStreams(prev => prev.filter(s => s.peerId !== peerId));
        });
      }
    };


    peer.onPeerDisconnected = (peerId) => {
      // Get username BEFORE updating peers list to avoid stale closure bug
      const disconnectedUsername = peer.peerPublicKeys.get(peerId)?.username || 'A participant';
      const remainingPeers = peer.getConnectedPeers();
      setPeers(remainingPeers);
      setIsConnected(remainingPeers.length > 0);
      if (!remainingPeers.length) {
        setConnectionStatus('waiting');
      }
      // Clean up raised hand state for disconnected peer
      setRaisedHands(prev => {
        const next = { ...prev };
        delete next[peerId];
        return next;
      });
      playDisconnectSound();
      addSystemMessage(`${disconnectedUsername} left the room.`);
      addToast(`${disconnectedUsername} left the room`, 'warning');
    };

    peer.onMessage = (peerId, message) => {
      setMessages(prev => [...prev, {
        ...message,
        received: true,
      }]);
      playMessageSound();
    };

    peer.onTyping = (peerId, typing) => {
      setRemoteTyping(typing);
    };

    peer.onFileData = (peerId, data) => {
      const result = fileReceiver.handleData(data);
      if (result?.type === 'file-progress') {
        setTransferProgress(prev => ({
          ...prev,
          [result.fileId]: result.progress,
        }));
      }
    };

    fileReceiver.onFileComplete = (result) => {
      // Save received file blob to IndexedDB for persistence on refresh
      if (result.messageId && result.blob) {
        storeFileBlob(result.messageId, result.blob);
      }

      setTransferProgress(prev => {
        const next = { ...prev };
        delete next[result.fileId];
        return next;
      });

      // Update the message with file data
      setMessages(prev => prev.map(msg =>
        msg.id === result.messageId
          ? {
              ...msg,
              fileUrl: result.url,
              fileName: result.fileName,
              fileSize: result.fileSize,
              fileType: result.fileType,
              fileReady: true,
            }
          : msg
      ));
    };

    peer.onCallIncoming = async (call) => {
      const callType = call.metadata?.type === 'audio' ? 'audio' : 'video';
      const savedCall = typeof window !== 'undefined' ? sessionStorage.getItem(`aethera_call_active_${roomId}`) : null;
      
      if (callStateRef.current || savedCall) {
        console.log('[Auto-Restore] Auto-answering incoming call since call is active or was active before refresh');
        try {
          if (!localStreamRef.current) {
            setCallState(callType);
            const rawStream = await getUserMediaWithFallback({
              video: callType === 'video' ? {
                facingMode: cameraFacingModeRef.current,
                width: { ideal: 1280 },
                height: { ideal: 720 }
              } : false,
              audio: buildAudioConstraints(audioModeRef.current),
            });
            rawStreamRef.current = rawStream;

            const hasVideo = rawStream.getVideoTracks().length > 0;
            const actualType = hasVideo ? 'video' : 'audio';
            if (actualType === 'audio' && callType === 'video') {
              setCallState('audio');
            }

            const processedStream = await getProcessedStream(rawStream, actualType);
            setLocalStream(processedStream);
            if (peerRef.current) {
              peerRef.current.localStream = processedStream;
            }
            localStreamRef.current = processedStream;
          }

          call.answer(localStreamRef.current);
          call.on('stream', (remote) => {
            setRemoteStreams(prev => {
              if (prev.some(s => s.peerId === call.peer)) return prev;
              return [...prev, { peerId: call.peer, username: call.metadata?.username || 'Guest', stream: remote }];
            });
            peer.mediaConnections.set(call.peer, call);
          });
          call.on('close', () => {
            setRemoteStreams(prev => prev.filter(s => s.peerId !== call.peer));
          });
        } catch (err) {
          console.error('[Auto-Restore] Failed to capture stream for auto-answer:', err);
        }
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
      setRemoteStreams(prev => prev.filter(s => s.peerId !== peerId));
      if (peerRef.current && peerRef.current.mediaConnections.size === 0) {
        handleCallEnd();
      }
    };

    peer.onCallEndedByHost = () => {
      addToast('The Host has ended the video call.', 'info');
      handleCallEnd();
    };


    peer.onLobbyWaiting = () => {
      setInLobbyWaiting(true);
      addSystemMessage('Waiting for the host to admit you...');
    };

    // CRITICAL: called when host approves — clears the waiting screen
    peer.onLobbyAdmitted = () => {
      setInLobbyWaiting(false);
      addToast('You have been admitted to the room!', 'success');
    };

    peer.onLobbyUpdate = (queue) => {
      setLobbyQueue(queue);
    };

    peer.onHandRaise = (peerId, raised) => {
      setRaisedHands(prev => ({ ...prev, [peerId]: raised }));
      if (raised) {
        const peerName = peer.peerPublicKeys.get(peerId)?.username || 'Someone';
        addToast(`${peerName} raised their hand`, 'info');
      }
    };

    peer.onReaction = (peerId, emoji) => {
      const peerName = peer.peerPublicKeys.get(peerId)?.username || 'Guest';
      const id = Date.now() + Math.random();
      setReactionList(prev => [...prev, { id, username: peerName, emoji }]);
      setTimeout(() => {
        setReactionList(prev => prev.filter(r => r.id !== id));
      }, 3000);
    };

    peer.onRemoteMute = () => {
      const audioTrack = localStreamRef.current?.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = false;
        setIsMuted(true);
        addToast('Host has muted your microphone', 'warning');
      }
    };

    peer.onRemoteCamOff = () => {
      const videoTrack = localStreamRef.current?.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = false;
        setIsCameraOff(true);
        addToast('Host has turned off your video feed', 'warning');
      }
    };

    peer.onKicked = () => {
      addToast('You have been kicked from this room by the Host', 'error');
      setTimeout(() => {
        router.push('/chat');
      }, 2000);
    };

    // Listen to filter & whiteboard syncing over the PeerJS connection
    const originalHandleData = peer._handleData;
    peer._handleData = async function(peerId, data) {
      if (data.type === 'filter-change') {
        setRemoteFilter(data.filter);
        return;
      }
      if (data.type === 'draw-line') {
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          ctx.beginPath();
          ctx.moveTo(data.x0 * canvas.width, data.y0 * canvas.height);
          ctx.lineTo(data.x1 * canvas.width, data.y1 * canvas.height);
          ctx.strokeStyle = data.color;
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        return;
      }
      if (data.type === 'draw-clear') {
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        return;
      }
      if (data.type === 'whiteboard-toggle') {
        setShowWhiteboard(data.open);
        return;
      }
      return originalHandleData.call(this, peerId, data);
    };

    // Initialize connection
    peer.init(roomId, username, isHost, { isPrivate: optPrivate, password: optPassword, requiresApproval: optApproval }).catch(err => {
      console.error('Failed to init peer:', err);
      setConnectionStatus('error');
    });


    return () => {
      peer.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, username, isHost, optPrivate, optPassword, optApproval]);


  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load chat history from localStorage and restore IndexedDB URLs on mount/roomId change
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      const saved = localStorage.getItem(`aethera_history_${roomId}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            // Restore object URLs from IndexedDB for any file/audio messages
            const restoreUrls = async () => {
              const restored = await Promise.all(parsed.map(async (msg) => {
                if (msg.fileReady && msg.id) {
                  const blob = await getFileBlob(msg.id);
                  if (blob) {
                    return {
                      ...msg,
                      fileUrl: URL.createObjectURL(blob)
                    };
                  }
                }
                return msg;
              }));
              setMessages(restored);
            };
            restoreUrls();
          }
        } catch (e) {
          console.error('Failed to load chat history:', e);
        }
      }
    }
  }, [roomId]);

  // Persist messages in localStorage on every update
  useEffect(() => {
    if (typeof window !== 'undefined' && roomId) {
      // Filter out temporary blobs from being saved as string to keep storage clean
      const cleanedMessages = messages.map(msg => {
        if (msg.fileUrl && msg.fileUrl.startsWith('blob:')) {
          return { ...msg, fileUrl: null };
        }
        return msg;
      });
      localStorage.setItem(`aethera_history_${roomId}`, JSON.stringify(cleanedMessages));
    }
  }, [messages, roomId]);

  // Attach streams to video elements
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);



  // Call timer
  useEffect(() => {
    if (callState) {
      setCallDuration(0);
      callTimerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    } else {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
      }
    }
    return () => {
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    };
  }, [callState]);

  // Adjust whiteboard canvas size dynamically on toggle
  useEffect(() => {
    if (showWhiteboard && canvasRef.current) {
      const canvas = canvasRef.current;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;
      
      const ctx = canvas.getContext('2d');
      ctx.lineCap = 'round';
      ctx.lineWidth = 3;
    }
  }, [showWhiteboard]);

  // Typing indicator debounce
  const sendTypingOff = useCallback(
    debounce(() => {
      peerRef.current?.sendTyping(false);
      setIsTyping(false);
    }, 2000),
    []
  );

  // Handle text input
  const handleInputChange = (e) => {
    setInputText(e.target.value);
    if (!isTyping) {
      setIsTyping(true);
      peerRef.current?.sendTyping(true);
    }
    sendTypingOff();

    // Auto-resize textarea
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 100) + 'px';
  };

  // Sync filter choice to other side
  const handleFilterChange = (filter) => {
    setActiveFilter(filter);
    // Send info over data connection
    for (const [, conn] of peerRef.current?.connections || []) {
      conn.send({
        type: 'filter-change',
        filter: filter
      });
    }
  };

  // Send message
  const sendMessage = async () => {
    const text = inputText.trim();
    if (!text && selectedFiles.length === 0) return;

    const messageId = generateMessageId();
    const messageObj = {
      id: messageId,
      type: 'text',
      text,
      sender: username,
      color: getUserColor(username),
      timestamp: Date.now(),
      replyTo: replyTo ? { id: replyTo.id, text: replyTo.text, sender: replyTo.sender } : null,
    };

    // Add to local messages
    setMessages(prev => [...prev, messageObj]);

    // Send via peer
    await peerRef.current?.sendMessage(messageObj);

    // Handle file attachments
    if (selectedFiles.length > 0) {
      for (const file of selectedFiles) {
        const fileMessageId = generateMessageId();
        const fileMessage = {
          id: fileMessageId,
          type: 'file',
          text: '',
          sender: username,
          color: getUserColor(username),
          timestamp: Date.now(),
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type,
          fileUrl: URL.createObjectURL(file),
          fileReady: true,
        };

        // Persist file locally in IndexedDB
        storeFileBlob(fileMessageId, file);

        setMessages(prev => [...prev, fileMessage]);

        // Send file metadata message
        await peerRef.current?.sendMessage({
          ...fileMessage,
          fileUrl: null,
          fileReady: false,
        });

        // Send file chunks
        const conn = peerRef.current?.connections.values().next().value;
        if (conn) {
          sendFile(
            conn,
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

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  // Start Audio Note Recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([audioBlob], `voice-note-${Date.now()}.webm`, { type: 'audio/webm' });
        
        // Stop all track media streams to release hardware
        stream.getTracks().forEach(track => track.stop());

        // Process file transmission E2E encrypted P2P
        const fileMessageId = generateMessageId();
        const fileMessage = {
          id: fileMessageId,
          type: 'file',
          text: '',
          sender: username,
          color: getUserColor(username),
          timestamp: Date.now(),
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type,
          fileUrl: URL.createObjectURL(file),
          fileReady: true,
        };

        // Persist voice note locally in IndexedDB
        storeFileBlob(fileMessageId, file);

        setMessages(prev => [...prev, fileMessage]);

        // Send file metadata
        await peerRef.current?.sendMessage({
          ...fileMessage,
          fileUrl: null,
          fileReady: false,
        });

        // Send file chunks
        const conn = peerRef.current?.connections.values().next().value;
        if (conn) {
          sendFile(
            conn,
            file,
            (progress) => setTransferProgress(prev => ({ ...prev, [fileMessageId]: progress })),
            fileMessageId
          );
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Audio recording failed:', err);
      addToast('Microphone access is required for voice messages', 'error');
    }
  };

  // Stop Audio Note Recording and Send
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
    }
  };

  // Cancel Audio Note Recording
  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      // Clear data handler so it doesn't emit onstop files
      mediaRecorderRef.current.onstop = () => {
        // Just release tracks
        mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      };
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
      audioChunksRef.current = [];
    }
  };

  // Handle keydown
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Handle file selection
  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    setSelectedFiles(prev => [...prev, ...files]);

    const urls = files.map(f => URL.createObjectURL(f));
    setFilePreviewUrls(prev => [...prev, ...urls]);
  };

  const removeSelectedFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    URL.revokeObjectURL(filePreviewUrls[index]);
    setFilePreviewUrls(prev => prev.filter((_, i) => i !== index));
  };

  // Call functions
  const getProcessedStream = async (rawStream, type) => {
    let processed = rawStream;

    // 1. Process Video
    if (type === 'video') {
      if (!videoProcessorRef.current) {
        videoProcessorRef.current = new VideoProcessor();
      }
      videoProcessorRef.current.setMirrored(cameraMirrored);
      videoProcessorRef.current.setRotation(cameraRotation);
      
      try {
        processed = await videoProcessorRef.current.start(rawStream, videoEffect);
      } catch (err) {
        console.error("VideoProcessor start failed, fallback to raw:", err);
      }
    }

    // 2. Process Audio
    if (!audioProcessorRef.current) {
      audioProcessorRef.current = new AudioProcessor();
    }
    try {
      processed = await audioProcessorRef.current.process(processed, audioMode);
    } catch (err) {
      console.error("AudioProcessor process failed, fallback:", err);
    }

    return processed;
  };

  const handleVideoEffectChange = (effect) => {
    setVideoEffect(effect);
    if (videoProcessorRef.current) {
      videoProcessorRef.current.setEffect(effect);
      addToast(`Video effect: ${VIDEO_EFFECTS.find(e => e.id === effect)?.label || effect}`, 'success');
    }
  };

  const handleCameraRotate = () => {
    const nextRot = (cameraRotation + 90) % 360;
    setCameraRotation(nextRot);
    if (videoProcessorRef.current) {
      videoProcessorRef.current.setRotation(nextRot);
      addToast(`Camera rotated to ${nextRot}°`, 'info');
    }
  };

  const handleCameraMirrorToggle = () => {
    const nextMirror = !cameraMirrored;
    setCameraMirrored(nextMirror);
    if (videoProcessorRef.current) {
      videoProcessorRef.current.setMirrored(nextMirror);
      addToast(nextMirror ? 'Camera mirror ON (Selfie)' : 'Camera mirror OFF', 'info');
    }
  };

  const handleCameraFacingToggle = async () => {
    const nextMode = cameraFacingMode === 'user' ? 'environment' : 'user';
    setCameraFacingMode(nextMode);
    if (!rawStreamRef.current) return;

    try {
      const newRawStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      const newRawVideoTrack = newRawStream.getVideoTracks()[0];
      const oldRawVideoTrack = rawStreamRef.current.getVideoTracks()[0];
      if (oldRawVideoTrack) {
        oldRawVideoTrack.stop();
        rawStreamRef.current.removeTrack(oldRawVideoTrack);
      }
      rawStreamRef.current.addTrack(newRawVideoTrack);

      if (videoProcessorRef.current) {
        videoProcessorRef.current.stop();
        const processedVideo = await videoProcessorRef.current.start(rawStreamRef.current, videoEffect);
        
        const newProcessedVideoTrack = processedVideo.getVideoTracks()[0];
        const oldProcessedVideoTrack = localStream.getVideoTracks()[0];
        if (oldProcessedVideoTrack) {
          localStream.removeTrack(oldProcessedVideoTrack);
          localStream.addTrack(newProcessedVideoTrack);
        }
        
        peerRef.current.localStream = localStream;

        for (const [, call] of peerRef.current.mediaConnections) {
          const sender = call.peerConnection.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            sender.replaceTrack(newProcessedVideoTrack);
          }
        }
      }
      addToast(`Switched camera to ${nextMode === 'user' ? 'Front' : 'Back'}`, 'info');
    } catch (err) {
      console.error("Camera switch failed:", err);
      addToast("Failed to switch camera", "error");
    }
  };

  const handleAudioModeChange = async (mode) => {
    setAudioMode(mode);
    if (!rawStreamRef.current) return;

    try {
      if (audioProcessorRef.current) {
        audioProcessorRef.current.stop();
      }
      audioProcessorRef.current = new AudioProcessor();
      
      const processedAudioStream = await audioProcessorRef.current.process(rawStreamRef.current, mode);
      const newAudioTrack = processedAudioStream.getAudioTracks()[0];
      
      if (newAudioTrack && localStream) {
        const oldAudioTrack = localStream.getAudioTracks()[0];
        if (oldAudioTrack) {
          localStream.removeTrack(oldAudioTrack);
          localStream.addTrack(newAudioTrack);
        }
        
        peerRef.current.localStream = localStream;

        for (const [, call] of peerRef.current.mediaConnections) {
          const sender = call.peerConnection.getSenders().find(s => s.track?.kind === 'audio');
          if (sender) {
            sender.replaceTrack(newAudioTrack);
          }
        }
      }
      addToast(`Audio mode: ${AUDIO_MODES.find(m => m.id === mode).label}`, 'success');
    } catch (err) {
      console.error("Audio mode switch failed:", err);
      addToast("Failed to change audio mode", "error");
    }
  };

  const getUserMediaWithFallback = async (constraints) => {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      console.warn("Primary getUserMedia failed, trying fallback:", err.name, err.message);

      // Fallback 1: Try with standard video: true if resolution constraints failed
      if (constraints.video && typeof constraints.video === 'object') {
        try {
          addToast("Webcam resolution limits hit. Retrying in compatibility mode...", "info");
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: constraints.audio
          });
        } catch (videoErr) {
          console.warn("Standard video also failed:", videoErr.name, videoErr.message);
        }
      }

      // Fallback 2: Try with audio-only
      if (constraints.video) {
        addToast("Camera access failed. Connecting with audio only.", "warning");
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: constraints.audio
          });
        } catch (audioErr) {
          console.error("Audio-only fallback also failed:", audioErr);
        }
      }

      // Re-throw if everything fails
      throw err;
    }
  };


  const startCall = async (type) => {
    const peerList = peerRef.current?.getConnectedPeers();
    if (!peerList?.length) {
      addToast('No one else is in the room', 'warning');
      return;
    }

    try {
      setCallState(type);

      const rawStream = await getUserMediaWithFallback({
        video: type === 'video' ? {
          facingMode: cameraFacingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        } : false,
        audio: buildAudioConstraints(audioMode),
      });
      rawStreamRef.current = rawStream;

      // Determine the actual type of stream we got (might have fallen back to audio-only)
      const hasVideo = rawStream.getVideoTracks().length > 0;
      const actualType = hasVideo ? 'video' : 'audio';
      if (actualType === 'audio' && type === 'video') {
        setCallState('audio');
      }

      const processedStream = await getProcessedStream(rawStream, actualType);
      setLocalStream(processedStream);
      if (peerRef.current) {
        peerRef.current.localStream = processedStream;
      }

      // Connect call stream to all peers in the mesh
      peerList.forEach(peerInfo => {
        const call = peerRef.current.peer.call(peerInfo.peerId, processedStream, {
          metadata: { type: actualType, username },
        });

        call.on('stream', (remote) => {
          setRemoteStreams(prev => {
            if (prev.some(s => s.peerId === peerInfo.peerId)) return prev;
            return [...prev, { peerId: peerInfo.peerId, username: peerInfo.username, stream: remote }];
          });
          peerRef.current.mediaConnections.set(peerInfo.peerId, call);
        });

        call.on('close', () => {
          setRemoteStreams(prev => prev.filter(s => s.peerId !== peerInfo.peerId));
        });
      });
    } catch (err) {
      console.error('Call failed:', err);
      addToast('Failed to start call. Check camera/mic permissions.', 'error');
      setCallState(null);
    }
  };

  const answerCall = async () => {
    if (!incomingCall) return;

    try {
      setCallState(incomingCall.type);
      const rawStream = await getUserMediaWithFallback({
        video: incomingCall.type === 'video' ? {
          facingMode: cameraFacingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        } : false,
        audio: buildAudioConstraints(audioMode),
      });
      rawStreamRef.current = rawStream;

      // Determine the actual type of stream we got (might have fallen back to audio-only)
      const hasVideo = rawStream.getVideoTracks().length > 0;
      const actualType = hasVideo ? 'video' : 'audio';
      if (actualType === 'audio' && incomingCall.type === 'video') {
        setCallState('audio');
      }

      const processedStream = await getProcessedStream(rawStream, actualType);
      setLocalStream(processedStream);
      if (peerRef.current) {
        peerRef.current.localStream = processedStream;
      }


      incomingCall.call.answer(processedStream);

      incomingCall.call.on('stream', (remote) => {
        setRemoteStreams(prev => {
          const fromPeerId = incomingCall.call.peer;
          if (prev.some(s => s.peerId === fromPeerId)) return prev;
          return [...prev, { peerId: fromPeerId, username: incomingCall.from, stream: remote }];
        });
        peerRef.current.mediaConnections.set(incomingCall.call.peer, incomingCall.call);
      });

      incomingCall.call.on('close', () => {
        setRemoteStreams(prev => prev.filter(s => s.peerId !== incomingCall.call.peer));
      });

      setIncomingCall(null);
    } catch (err) {
      console.error('Answer failed:', err);
      addToast('Failed to answer call', 'error');
      setCallState(null);
      setIncomingCall(null);
    }
  };

  const rejectCall = () => {
    if (incomingCall) {
      incomingCall.call.close();
      setIncomingCall(null);
    }
  };

  const handleCallEnd = () => {
    peerRef.current?.endCall();
    
    // Stop raw stream
    if (rawStreamRef.current) {
      rawStreamRef.current.getTracks().forEach(track => track.stop());
      rawStreamRef.current = null;
    }
    
    // Stop video processor
    if (videoProcessorRef.current) {
      videoProcessorRef.current.stop();
      videoProcessorRef.current = null;
    }
    
    // Stop audio processor
    if (audioProcessorRef.current) {
      audioProcessorRef.current.stop();
      audioProcessorRef.current = null;
    }

    setCallState(null);
    setLocalStream(null);
    setRemoteStreams([]);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
    setPinnedSpeaker(null);
    playCallEndSound();
    addSystemMessage('📞 Call ended');

    if (typeof window !== 'undefined' && roomId) {
      sessionStorage.removeItem(`aethera_call_active_${roomId}`);
    }
  };



  const drawLine = (x0, y0, x1, y1, color, emit = true) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();

    if (emit && peerRef.current) {
      for (const [, conn] of peerRef.current.connections) {
        conn.send({
          type: 'draw-line',
          x0: x0 / canvas.width,
          y0: y0 / canvas.height,
          x1: x1 / canvas.width,
          y1: y1 / canvas.height,
          color
        });
      }
    }
  };

  const clearWhiteboard = (emit = true) => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (emit && peerRef.current) {
        for (const [, conn] of peerRef.current.connections) {
          conn.send({ type: 'draw-clear' });
        }
      }
    }
  };

  const toggleWhiteboard = () => {
    const nextState = !showWhiteboard;
    setShowWhiteboard(nextState);
    if (peerRef.current) {
      for (const [, conn] of peerRef.current.connections) {
        conn.send({ type: 'whiteboard-toggle', open: nextState });
      }
    }
  };

  const toggleHandRaise = () => {
    const nextState = !isHandRaised;
    setIsHandRaised(nextState);
    peerRef.current?.sendHandRaise(nextState);
    setRaisedHands(prev => ({ ...prev, me: nextState }));
    addToast(nextState ? 'You raised your hand' : 'You lowered your hand', 'info');
  };

  const triggerLocalReaction = (emoji) => {
    peerRef.current?.sendReaction(emoji);
    const id = Date.now() + Math.random();
    setReactionList(prev => [...prev, { id, username: username + ' (You)', emoji }]);
    setTimeout(() => {
      setReactionList(prev => prev.filter(r => r.id !== id));
    }, 3000);
  };

  const [isApprovalMode, setIsApprovalMode] = useState(options.requiresApproval || false);

  const toggleRoomLock = () => {
    const nextState = !isLocked;
    setIsLocked(nextState);
    peerRef.current?.lockRoom(nextState);
    addToast(nextState ? 'Room locked — no new entries.' : 'Room unlocked.', 'info');
  };

  const toggleApprovalMode = () => {
    const nextState = !isApprovalMode;
    setIsApprovalMode(nextState);
    peerRef.current?.setApprovalMode(nextState);
    addToast(nextState ? 'Approval mode ON — guests need your approval.' : 'Approval mode OFF — guests join directly.', 'info');
  };

  const toggleMic = () => {
    const nextMuted = !isMuted;
    if (rawStreamRef.current) {
      rawStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !nextMuted;
      });
    }
    if (localStream) {
      localStream.getAudioTracks().forEach(track => {
        track.enabled = !nextMuted;
      });
    }
    setIsMuted(nextMuted);
  };

  const toggleCamera = () => {
    const nextCameraOff = !isCameraOff;
    if (rawStreamRef.current) {
      rawStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = !nextCameraOff;
      });
    }
    if (localStream) {
      localStream.getVideoTracks().forEach(track => {
        track.enabled = !nextCameraOff;
      });
    }
    setIsCameraOff(nextCameraOff);
  };


  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      await peerRef.current?.stopScreenShare();
      setIsScreenSharing(false);
    } else {
      try {
        await peerRef.current?.startScreenShare();
        setIsScreenSharing(true);
      } catch (err) {
        addToast('Screen sharing cancelled', 'info');
      }
    }
  };

  // Copy room code with visual feedback state
  const copyRoomCode = () => {
    navigator.clipboard.writeText(roomId);
    setCopied(true);
    addToast('Room code copied to clipboard!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  // Render message content
  const renderMessage = (msg, index) => {
    if (msg.type === 'system') {
      return (
        <div key={msg.id} className="system-message">
          {msg.text}
        </div>
      );
    }

    const isSent = msg.sender === username;

    return (
      <div key={msg.id} className={`message-wrapper ${isSent ? 'sent' : 'received'}`}>
        {!isSent && (
          <div
            className="user-avatar"
            style={{ background: msg.color || getUserColor(msg.sender), width: 32, height: 32, fontSize: '12px' }}
          >
            {getInitials(msg.sender)}
          </div>
        )}

        <div className="message-bubble" onDoubleClick={() => setReplyTo(msg)}>
          {!isSent && <div className="message-sender">{msg.sender}</div>}

          {msg.replyTo && (
            <div className="reply-preview">
              <span className="reply-name">{msg.replyTo.sender}</span>: {msg.replyTo.text?.slice(0, 60)}
            </div>
          )}

          {/* File content / custom audio renderer */}
          {msg.fileName && (
            <div className="message-file">
              {msg.fileReady && msg.fileUrl ? (
                getFileCategory(msg.fileType) === 'image' ? (
                  <img
                    src={msg.fileUrl}
                    alt={msg.fileName}
                    onClick={() => setLightboxMedia({ url: msg.fileUrl, type: 'image', name: msg.fileName })}
                  />
                ) : getFileCategory(msg.fileType) === 'video' ? (
                  <video
                    src={msg.fileUrl}
                    controls
                    onClick={() => setLightboxMedia({ url: msg.fileUrl, type: 'video', name: msg.fileName })}
                  />
                ) : getFileCategory(msg.fileType) === 'audio' ? (
                  <VoiceMessagePlayer 
                    audioUrl={msg.fileUrl} 
                    fileName={msg.fileName} 
                    fileSize={msg.fileSize} 
                  />
                ) : (
                  <div className="message-file-doc" onClick={() => {
                    const a = document.createElement('a');
                    a.href = msg.fileUrl;
                    a.download = msg.fileName;
                    a.click();
                  }}>
                    <RenderFileIcon mimeType={msg.fileType} className="file-icon" />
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
                      <RenderFileIcon mimeType={msg.fileType} size={16} />
                      {msg.fileName}
                    </span>
                    <span>{transferProgress[msg.id] || 0}%</span>
                  </div>
                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{ width: `${transferProgress[msg.id] || 0}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {msg.text && <div className="message-text">{msg.text}</div>}

          <div className="message-meta">
            <span className="message-time">{formatTime(msg.timestamp)}</span>
            {isSent && <DoubleCheckIcon size={14} className="message-status-svg" />}
          </div>
        </div>
      </div>
    );
  };

  const getGridItemStyle = () => {
    const count = remoteStreams.length + 1;
    let flexBasis = 'calc(50% - 12px)';
    let height = '45%';

    if (count === 1) {
      flexBasis = '100%';
      height = '95%';
    } else if (count === 2) {
      flexBasis = 'calc(50% - 12px)';
      height = '95%';
    } else if (count === 3) {
      flexBasis = 'calc(33.33% - 12px)';
      height = '95%';
    } else if (count === 4) {
      flexBasis = 'calc(50% - 12px)';
      height = '45%';
    } else if (count > 4) {
      flexBasis = 'calc(33.33% - 12px)';
      height = '30%';
    }


    return {
      position: 'relative',
      flex: '1 1 auto',
      flexBasis,
      minWidth: '200px',
      height,
      background: '#000',
      borderRadius: '12px',
      overflow: 'hidden',
      border: '1px solid var(--border-medium)',
      boxShadow: 'var(--shadow-md)',
      transition: 'all 0.2s ease-in-out'
    };
  };

  if (inLobbyWaiting) {
    return (
      <div className="chat-hub" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-deep)', padding: '24px' }}>
        <div className="bg-gradient" />
        <div className="chat-hub-container" style={{ maxWidth: '440px', padding: '40px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px', textAlign: 'center', background: 'var(--bg-dark)', border: '1px solid var(--border-medium)', borderRadius: 'var(--radius-md)' }}>
          <div className="spinner" style={{ width: '40px', height: '40px', borderWidth: '3px' }} />
          <h2 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.5px', color: 'var(--text-primary)' }}>Waiting for Admission</h2>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            You've successfully connected to the room.
            <br />
            Please wait for the Host (<strong>Admin</strong>) to approve your entry request...
          </p>
          <button className="btn btn-secondary btn-sm" onClick={() => router.push('/chat')} style={{ marginTop: '12px' }}>
            Cancel Request
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Floating Reactions Overlay */}
      <div className="reactions-overlay" style={{ position: 'fixed', bottom: '120px', right: '40px', pointerEvents: 'none', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {reactionList.map(reaction => (
          <div key={reaction.id} className="floating-reaction-item" style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(0,0,0,0.8)', padding: '6px 12px', borderRadius: '20px', border: '1px solid var(--border-medium)', animation: 'floatUpAndFade 3s ease-out forwards', color: '#fff', fontSize: '13px' }}>
            <span>{reaction.emoji}</span>
            <span style={{ fontSize: '10px', opacity: 0.8 }}>{reaction.username}</span>
          </div>
        ))}
      </div>

      <div className="chat-container">
        {/* Sidebar */}
        <aside className={`chat-sidebar ${showSidebar ? 'open' : ''}`}>
          <div className="sidebar-header">
            <button className="back-btn" onClick={() => router.push('/')}>
              Back
            </button>
            <button
              className="btn-icon"
              style={{ display: 'none' }}
              onClick={() => setShowSidebar(false)}
            >
              <CloseIcon size={20} />
            </button>
          </div>

          <div className="room-info">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AetheraLogo size={16} /> Aethera Room
            </h3>
            
            {/* Room code + invite link */}
            <div className="room-code-badge-container" onClick={copyRoomCode}>
              <span className="room-id-value">{roomId}</span>
              <span className="copy-action-text">
                {copied ? 'Copied ✓' : 'Copy Code'}
              </span>
            </div>

            {/* Live invite link */}
            <button
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', width: '100%', marginTop: '8px', fontSize: '11px' }}
              onClick={() => {
                const link = `${window.location.origin}/chat?action=join&room=${roomId}`;
                navigator.clipboard.writeText(link);
                addToast('Invite link copied!', 'success');
              }}
            >
              <LinkIcon size={12} /> Copy Invite Link
            </button>

            <div className="encryption-badge" style={{ marginTop: '8px' }}>
              <LockIcon size={12} /> E2E Encrypted (AES-256)
            </div>

            {isHost && (
              <div style={{ marginTop: '12px', borderTop: '1px solid var(--border-medium)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <p style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 4px 0' }}>Room Controls</p>

                {/* Lock Room Toggle */}
                <div
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-glass)', border: `1px solid ${isLocked ? 'rgba(239,68,68,0.4)' : 'var(--border-medium)'}`, borderRadius: '8px', padding: '8px 10px', cursor: 'pointer', transition: 'all 0.2s' }}
                  onClick={toggleRoomLock}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isLocked ? <LockIcon size={13} style={{ color: '#ef4444' }} /> : <LockOpenIcon size={13} style={{ color: 'var(--text-secondary)' }} />}
                    <span style={{ fontSize: '12px', fontWeight: 600, color: isLocked ? '#ef4444' : 'var(--text-primary)' }}>
                      {isLocked ? 'Room Locked' : 'Lock Room'}
                    </span>
                  </div>
                  <div style={{ width: '32px', height: '18px', borderRadius: '9px', background: isLocked ? '#ef4444' : 'var(--border-medium)', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                    <div style={{ position: 'absolute', top: '2px', left: isLocked ? '16px' : '2px', width: '14px', height: '14px', borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                  </div>
                </div>

                {/* Approval Mode Toggle */}
                <div
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-glass)', border: `1px solid ${isApprovalMode ? 'rgba(99,102,241,0.5)' : 'var(--border-medium)'}`, borderRadius: '8px', padding: '8px 10px', cursor: 'pointer', transition: 'all 0.2s' }}
                  onClick={toggleApprovalMode}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <UsersIcon size={13} style={{ color: isApprovalMode ? 'var(--primary-light)' : 'var(--text-secondary)' }} />
                    <span style={{ fontSize: '12px', fontWeight: 600, color: isApprovalMode ? 'var(--primary-light)' : 'var(--text-primary)' }}>
                      {isApprovalMode ? 'Approval ON' : 'Approval Mode'}
                    </span>
                  </div>
                  <div style={{ width: '32px', height: '18px', borderRadius: '9px', background: isApprovalMode ? 'var(--primary)' : 'var(--border-medium)', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                    <div style={{ position: 'absolute', top: '2px', left: isApprovalMode ? '16px' : '2px', width: '14px', height: '14px', borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                  </div>
                </div>
              </div>
            )}
          </div>


          <div className="users-section">
            <h4>Online — {peers.length + 1}</h4>

            <div className="user-item">
              <div
                className="user-avatar"
                style={{ background: getUserColor(username) }}
              >
                {getInitials(username)}
                <div className="status-dot online" />
              </div>
              <div>
                <div className="user-name" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {username} (You) {raisedHands.me && <HandIcon size={12} style={{ color: 'var(--accent)' }} title="Hand Raised" />}
                </div>
                <div className="user-status-text">{isHost ? 'Host' : 'Guest'}</div>
              </div>
            </div>

            {peers.map((peer) => (
              <div key={peer.peerId} className="user-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <div
                    className="user-avatar"
                    style={{ background: getUserColor(peer.username) }}
                  >
                    {getInitials(peer.username)}
                    <div className="status-dot online" />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="user-name" style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {peer.username} {raisedHands[peer.peerId] && <HandIcon size={12} style={{ color: 'var(--accent)' }} title="Hand Raised" />}
                    </div>
                    <div className="user-status-text">
                      {peer.encrypted ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--success)' }}>
                          <LockIcon size={10} /> Encrypted
                        </span>
                      ) : 'Connecting...'}
                    </div>
                  </div>
                </div>

                {isHost && (
                  <div className="moderator-actions" style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                    <button
                      title="Mute this participant"
                      onClick={() => { peerRef.current?.remoteMutePeer(peer.peerId); addToast(`Muted ${peer.username}`, 'info'); }}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-glass)', border: '1px solid var(--border-medium)', borderRadius: '4px', cursor: 'pointer', padding: '4px', color: 'var(--text-secondary)', width: '24px', height: '24px' }}
                    ><MicOffIcon size={11} /></button>
                    <button
                      title="Turn off camera"
                      onClick={() => { peerRef.current?.remoteCameraOffPeer(peer.peerId); addToast(`Turned off ${peer.username}'s camera`, 'info'); }}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-glass)', border: '1px solid var(--border-medium)', borderRadius: '4px', cursor: 'pointer', padding: '4px', color: 'var(--text-secondary)', width: '24px', height: '24px' }}
                    ><VideoOffIcon size={11} /></button>
                    <button
                      title="Kick from room"
                      onClick={() => { if (confirm(`Kick ${peer.username}?`)) peerRef.current?.kickPeer(peer.peerId); }}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '4px', cursor: 'pointer', padding: '4px', color: '#ef4444', width: '24px', height: '24px' }}
                    ><BanIcon size={11} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {isHost && (
            <div className="sidebar-actions" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                className="btn btn-secondary btn-sm"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%' }}
                onClick={() => setShowReport(true)}
              >
                <ReportIcon size={14} /> Generate Report
              </button>
              <button
                className="btn btn-sm"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', borderRadius: 'var(--radius-sm)', padding: '7px 12px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                onClick={() => {
                  if (confirm('End the room session for everyone?')) {
                    for (const [, conn] of peerRef.current?.connections || []) {
                      conn.send({ type: 'kick' });
                    }
                    setTimeout(() => router.push('/'), 500);
                  }
                }}
              >
                <PowerOffIcon size={13} /> End Session for All
              </button>
            </div>
          )}
        </aside>

        {/* Main Chat */}
        <main className="chat-main">
          {/* Host Lobby Queue Requests */}
          {isHost && lobbyQueue.length > 0 && (
            <div className="lobby-requests-banner" style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'rgba(72, 52, 212, 0.15)', border: '1px solid rgba(72, 52, 212, 0.3)', padding: '12px 16px', margin: '16px 24px 0 24px', borderRadius: '8px', zIndex: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--primary-light)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <UsersIcon size={13} /> {lobbyQueue.length} Guest Request{lobbyQueue.length > 1 ? 's' : ''} to Join
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {lobbyQueue.map(request => (
                  <div key={request.peerId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-dark)', padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--border-medium)' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-primary)' }}>{request.username || 'Guest'}</span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button className="btn btn-sm btn-primary" style={{ padding: '2px 8px', fontSize: '11px', borderRadius: '4px' }} onClick={() => peerRef.current?.acceptGuest(request.peerId, request.username)}>
                        Admit
                      </button>
                      <button className="btn btn-sm btn-danger" style={{ padding: '2px 8px', fontSize: '11px', borderRadius: '4px' }} onClick={() => peerRef.current?.rejectGuest(request.peerId)}>
                        Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Header */}
          <div className="chat-header">
            <div className="chat-header-left">
              <button
                className="btn-icon mobile-menu-btn"
                onClick={() => setShowSidebar(!showSidebar)}
              >
                <MenuIcon size={20} />
              </button>
              <div className="chat-header-info">
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AetheraLogo size={16} /> Room: {roomId}
                </h2>
                <div className={`status ${remoteTyping ? 'typing' : ''}`}>
                  {remoteTyping
                    ? 'typing...'
                    : isConnected
                    ? `${peers.length + 1} online · Encrypted`
                    : 'Waiting for connection...'
                  }
                </div>
              </div>
            </div>

            <div className="chat-header-actions">
              <button
                className={`btn-icon ${showWhiteboard ? 'active' : ''}`}
                onClick={toggleWhiteboard}
                title="Collaborative Whiteboard"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <PaletteIcon size={18} />
              </button>
              <button
                className="btn-icon"
                onClick={() => startCall('audio')}
                title="Audio Call"
              >
                <PhoneIcon size={18} />
              </button>
              <button
                className="btn-icon"
                onClick={() => startCall('video')}
                title="Video Call"
              >
                <VideoIcon size={18} />
              </button>
              <button
                className={`btn-icon ${showSidebar ? 'active' : ''}`}
                onClick={() => setShowSidebar(!showSidebar)}
                title="Toggle Sidebar"
              >
                <UsersIcon size={18} />
              </button>
            </div>
          </div>

          {/* Workspace Layout: Split-screen whiteboard + chat */}
          <div className="workspace-layout" style={{ display: 'flex', flex: 1, overflow: 'hidden', width: '100%', position: 'relative' }}>
            {showWhiteboard && (
              <div className="whiteboard-workspace" style={{ flex: 1.5, display: 'flex', flexDirection: 'column', background: 'var(--bg-deep)', borderRight: '1px solid var(--border-medium)', position: 'relative', height: '100%' }}>
                {/* Whiteboard Controls */}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 16px', background: 'var(--bg-dark)', borderBottom: '1px solid var(--border-medium)', alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)' }}>Color:</span>
                    {['#14b8a6', '#2563eb', '#ef4444', '#22c55e', '#f59e0b', '#ffffff'].map(color => (
                      <button
                        key={color}
                        style={{ width: '14px', height: '14px', borderRadius: '50%', background: color, border: 'none', cursor: 'pointer', outline: colorRef.current === color ? '2px solid #fff' : 'none', outlineOffset: '1px' }}
                        onClick={() => colorRef.current = color}
                      />
                    ))}
                  </div>
                  <button className="btn btn-secondary btn-xs" onClick={() => clearWhiteboard(true)} style={{ padding: '2px 8px', fontSize: '10px' }}>
                    Clear All
                  </button>
                </div>
                {/* Whiteboard Canvas */}
                <canvas
                  ref={canvasRef}
                  style={{ flex: 1, cursor: 'crosshair', background: '#09090b', width: '100%', height: '100%' }}
                  onMouseDown={(e) => {
                    const rect = canvasRef.current.getBoundingClientRect();
                    prevPosRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                    drawingRef.current = true;
                  }}
                  onMouseMove={(e) => {
                    if (drawingRef.current) {
                      const rect = canvasRef.current.getBoundingClientRect();
                      const currentX = e.clientX - rect.left;
                      const currentY = e.clientY - rect.top;
                      drawLine(prevPosRef.current.x, prevPosRef.current.y, currentX, currentY, colorRef.current);
                      prevPosRef.current = { x: currentX, y: currentY };
                    }
                  }}
                  onMouseUp={() => drawingRef.current = false}
                  onMouseLeave={() => drawingRef.current = false}
                  onTouchStart={(e) => {
                    if (e.touches.length === 1) {
                      const rect = canvasRef.current.getBoundingClientRect();
                      prevPosRef.current = {
                        x: e.touches[0].clientX - rect.left,
                        y: e.touches[0].clientY - rect.top
                      };
                      drawingRef.current = true;
                    }
                  }}
                  onTouchMove={(e) => {
                    if (drawingRef.current && e.touches.length === 1) {
                      const rect = canvasRef.current.getBoundingClientRect();
                      const currentX = e.touches[0].clientX - rect.left;
                      const currentY = e.touches[0].clientY - rect.top;
                      drawLine(prevPosRef.current.x, prevPosRef.current.y, currentX, currentY, colorRef.current);
                      prevPosRef.current = { x: currentX, y: currentY };
                    }
                  }}
                  onTouchEnd={() => drawingRef.current = false}
                />
              </div>
            )}

            {/* Messages */}
            <div className="messages-area" style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto' }}>
              {messages.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">
                    <LockIcon size={48} />
                  </div>
                  <h3>End-to-End Encrypted</h3>
                  <p>
                    Messages are encrypted with AES-256-GCM. No one — not even the
                    server — can read your conversations.
                  </p>
                </div>
              ) : (
                messages.map((msg, i) => renderMessage(msg, i))
              )}

              {remoteTyping && (
                <div className="typing-indicator">
                  <div className="typing-dots">
                    <span /><span /><span />
                  </div>
                  typing...
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Input Area */}
          <div className="message-input-area">
            {replyTo && (
              <div className="reply-bar">
                <div className="reply-info">
                  Replying to <strong>{replyTo.sender}</strong>: {replyTo.text?.slice(0, 50)}
                </div>
                <button className="close-reply" onClick={() => setReplyTo(null)}>
                  <CloseIcon size={16} />
                </button>
              </div>
            )}

            {selectedFiles.length > 0 && (
              <div className="file-preview-bar">
                {selectedFiles.map((file, i) => (
                  <div key={i} className="file-preview-item">
                    {file.type.startsWith('image/') ? (
                      <img src={filePreviewUrls[i]} alt={file.name} />
                    ) : (
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        width: '100%', height: '100%', background: 'var(--bg-glass)',
                      }}>
                        <RenderFileIcon mimeType={file.type} size={24} />
                      </div>
                    )}
                    <button className="remove-file" onClick={() => removeSelectedFile(i)}>
                      <CloseIcon size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Audio Recording overlay instead of input field when active */}
            {isRecording ? (
              <div className="recording-container">
                <span className="rec-status-dot" />
                <span className="recording-timer">Recording: {formatDuration(recordingTime)}</span>
                <div className="recording-actions">
                  <button className="btn btn-secondary btn-sm" onClick={cancelRecording}>Cancel</button>
                  <button className="btn btn-primary btn-sm" style={{ gap: '6px' }} onClick={stopRecording}>
                    <StopIcon size={12} /> Send Note
                  </button>
                </div>
              </div>
            ) : (
              <div className="input-container" style={{ position: 'relative' }}>
                {/* Live Reactions Bar */}
                {isConnected && (
                  <div className="reactions-quick-bar" style={{ display: 'flex', gap: '8px', padding: '4px 8px', background: 'var(--bg-glass)', borderBottom: '1px solid var(--border-medium)', borderTopLeftRadius: '12px', borderTopRightRadius: '12px', position: 'absolute', top: '-36px', left: '12px', zIndex: 10, backdropFilter: 'blur(10px)', border: '1px solid var(--border-medium)', borderBottom: 'none' }}>
                    {['👍', '❤️', '😂', '🎉', '😮', '😢'].map(emoji => (
                      <button key={emoji} onClick={() => triggerLocalReaction(emoji)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', fontSize: '15px', transition: 'transform 0.1s ease', display: 'flex', alignItems: 'center' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.2)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}>
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                <div className="input-actions">
                  <button onClick={() => setShowEmoji(!showEmoji)} title="Emoji">
                    <SmileIcon size={20} />
                  </button>
                  <button onClick={() => fileInputRef.current?.click()} title="Attach File">
                    <ClipIcon size={20} />
                  </button>
                  <button onClick={startRecording} title="Record Voice Message">
                    <MicIcon size={20} />
                  </button>
                  <button onClick={toggleHandRaise} className={isHandRaised ? 'active' : ''} title={isHandRaised ? 'Lower Hand' : 'Raise Hand'} style={{ color: isHandRaised ? 'var(--accent)' : 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                     <HandIcon size={20} />
                  </button>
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

                <button
                  className="send-btn"
                  onClick={sendMessage}
                  disabled={!isConnected || (!inputText.trim() && selectedFiles.length === 0)}
                  title="Send"
                >
                  <SendIcon size={18} />
                </button>

                {showEmoji && (
                  <EmojiPicker
                    onSelect={(emoji) => setInputText(prev => prev + emoji)}
                    onClose={() => setShowEmoji(false)}
                  />
                )}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip"
              style={{ display: 'none' }}
              onChange={handleFileSelect}
            />
          </div>
        </main>
      </div>

      {/* Video Call Overlay */}
      {/* Video Call Overlay */}
      {callState === 'video' && (
        <div className="call-overlay">
          <div className="call-status">
            <span className="pulse-dot" style={{ width: 8, height: 8, background: '#00b894', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
            Video Call
          </div>
          <div className="call-timer">{formatDuration(callDuration)}</div>

          {/* Conference-only reaction bar: only when peers.length >= 2 */}
          {peers.length >= 2 && (
            <div className="call-reactions-overlay-bar" style={{
              position: 'absolute',
              top: '80px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(15,23,42,0.85)',
              backdropFilter: 'blur(12px)',
              padding: '8px 16px',
              borderRadius: '30px',
              display: 'flex',
              gap: '14px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
              border: '1px solid rgba(255,255,255,0.1)',
              zIndex: 10
            }}>
              {['👍', '❤️', '👏', '😂', '😮', '🎉', '🔥'].map(emoji => (
                <button
                  key={emoji}
                  onClick={() => triggerLocalReaction(emoji)}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '22px',
                    cursor: 'pointer',
                    transition: 'transform 0.15s',
                    padding: '2px'
                  }}
                  onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.3)'}
                  onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Dynamic layouts: grid view (equal sizes) vs speaker view vs pinned view */}
          <div className={`video-container ${activeLayout}-layout ${pinnedSpeaker ? 'has-pinned' : ''}`} style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            width: '100%',
            height: '100%',
            padding: '24px 24px 96px 24px',
            justifyContent: 'center',
            alignItems: 'center',
            overflowY: 'auto'
          }}>
            {pinnedSpeaker ? (
              <div style={{ display: 'flex', width: '100%', height: '100%', gap: '16px', flexDirection: 'row' }} className="pinned-layout-container">
                {/* Main Pinned View */}
                <div style={{ flex: 3, position: 'relative', background: '#000', borderRadius: '12px', overflow: 'hidden', border: '2px solid var(--primary)' }}>
                  {pinnedSpeaker === 'local' ? (
                    <video
                      ref={localVideoRef}
                      className="local-video"
                      autoPlay
                      playsInline
                      muted
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <VideoFeed
                      stream={remoteStreams.find(s => s.peerId === pinnedSpeaker)?.stream}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  )}
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '12px', left: '12px', background: 'rgba(0,0,0,0.6)', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', color: '#fff', fontWeight: 500 }}>
                    {pinnedSpeaker === 'local' ? `${username} (You)` : remoteStreams.find(s => s.peerId === pinnedSpeaker)?.username} 📌
                  </span>
                  <button 
                    onClick={() => setPinnedSpeaker(null)}
                    style={{ position: 'absolute', top: '12px', right: '12px', background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '50%', width: '32px', height: '32px', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 5 }}
                    title="Unpin video"
                  >
                    ✕
                  </button>
                </div>

                {/* Thumbnails Sidebar */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: '100%' }} className="pinned-thumbnails">
                  {pinnedSpeaker !== 'local' && (
                    <div 
                      onClick={() => setPinnedSpeaker('local')}
                      style={{ position: 'relative', height: '120px', background: '#000', borderRadius: '8px', overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--border-medium)', flexShrink: 0 }}
                    >
                      <video
                        ref={localVideoRef}
                        className="local-video"
                        autoPlay
                        playsInline
                        muted
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <span style={{ position: 'absolute', bottom: '6px', left: '6px', background: 'rgba(0,0,0,0.6)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', color: '#fff' }}>
                        You
                      </span>
                    </div>
                  )}

                  {remoteStreams.map((remote) => {
                    if (pinnedSpeaker === remote.peerId) return null;
                    return (
                      <div 
                        key={remote.peerId}
                        onClick={() => setPinnedSpeaker(remote.peerId)}
                        style={{ position: 'relative', height: '120px', background: '#000', borderRadius: '8px', overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--border-medium)', flexShrink: 0 }}
                      >
                        <VideoFeed
                          stream={remote.stream}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <span style={{ position: 'absolute', bottom: '6px', left: '6px', background: 'rgba(0,0,0,0.6)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', color: '#fff' }}>
                          {remote.username}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : remoteStreams.length === 1 ? (
              /* WhatsApp/Instagram style PIP layout for 1-on-1 calls */
              <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', borderRadius: '12px' }} className="pip-layout-container">
                {/* Remote Video (Full Screen Backdrop) */}
                <div style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0, zIndex: 1 }} className="video-feed-wrapper remote-full">
                  <VideoFeed
                    stream={remoteStreams[0].stream}
                    className="remote-video"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '20px', left: '20px', background: 'rgba(0,0,0,0.6)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', color: '#fff', fontWeight: 600, zIndex: 2 }}>
                    {remoteStreams[0].username}
                  </span>
                </div>

                {/* Local Video (Floating PIP card) */}
                <div 
                  style={{ 
                    position: 'absolute', 
                    top: '20px', 
                    right: '20px', 
                    width: '140px', 
                    height: '210px', 
                    zIndex: 10, 
                    borderRadius: '12px', 
                    overflow: 'hidden', 
                    border: '2px solid rgba(255,255,255,0.2)', 
                    boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
                    background: '#000',
                    transition: 'all 0.3s ease'
                  }} 
                  className="video-feed-wrapper local-pip"
                >
                  <video
                    ref={localVideoRef}
                    className="local-video"
                    autoPlay
                    playsInline
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '8px', left: '8px', background: 'rgba(0,0,0,0.6)', padding: '3px 6px', borderRadius: '4px', fontSize: '9px', color: '#fff', fontWeight: 500 }}>
                    You
                  </span>
                </div>
              </div>
            ) : (
              /* Grid Layout */
              <>
                {/* Local Video */}
                <div className="video-feed-wrapper local" style={getGridItemStyle()}>
                  <video
                    ref={localVideoRef}
                    className="local-video"
                    autoPlay
                    playsInline
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <span className="video-peer-name" style={{ position: 'absolute', bottom: '12px', left: '12px', background: 'rgba(0,0,0,0.6)', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', color: '#fff', fontWeight: 500 }}>
                    {username} (You)
                  </span>
                  {/* Pin option only if >= 2 peers (conference mode) */}
                  {peers.length >= 2 && (
                    <button 
                      onClick={(e) => { e.stopPropagation(); setPinnedSpeaker('local'); }}
                      style={{ position: 'absolute', top: '12px', right: '12px', background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '4px', padding: '4px 8px', fontSize: '10px', color: '#fff', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', zIndex: 5 }}
                    >
                      <PinIcon size={12} /> Pin
                    </button>
                  )}
                </div>

                {/* Remote Videos */}
                {remoteStreams.map((remote) => (
                  <div key={remote.peerId} className="video-feed-wrapper" style={getGridItemStyle()}>
                    <VideoFeed
                      stream={remote.stream}
                      className="remote-video"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <span className="video-peer-name" style={{ position: 'absolute', bottom: '12px', left: '12px', background: 'rgba(0,0,0,0.6)', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', color: '#fff', fontWeight: 500 }}>
                      {remote.username}
                    </span>
                    {/* Pin option only if >= 2 peers (conference mode) */}
                    {peers.length >= 2 && (
                      <button 
                        onClick={(e) => { e.stopPropagation(); setPinnedSpeaker(remote.peerId); }}
                        style={{ position: 'absolute', top: '12px', right: '12px', background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '4px', padding: '4px 8px', fontSize: '10px', color: '#fff', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', zIndex: 5 }}
                      >
                        <PinIcon size={12} /> Pin
                      </button>
                    )}
                  </div>
                ))}


                {remoteStreams.length === 0 && (
                  <div className="video-feed-placeholder" style={{ flex: 1, minWidth: '240px', height: '90%', background: 'var(--bg-glass)', borderRadius: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', border: '1px dashed var(--border-medium)' }}>
                    <div className="spinner" />
                    <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Connecting peers...</span>
                  </div>
                )}
              </>
            )}
          </div>

          {isScreenSharing && (
            <div className="screen-share-indicator">
              <span className="rec-dot" />
              Screen Sharing
              <button className="btn btn-sm btn-danger" onClick={toggleScreenShare} style={{ marginLeft: 8 }}>
                Stop
              </button>
            </div>
          )}

          {/* Advanced Effects & Filters Drawer */}
          {showEffects && (
            <div className="effects-drawer" style={{
              position: 'absolute',
              bottom: '90px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(15,23,42,0.95)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '16px',
              padding: '20px',
              width: '90%',
              maxWidth: '500px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
              zIndex: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              maxHeight: '300px',
              overflowY: 'auto'
            }}>
              <div>
                <h5 style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#fff', fontWeight: 600 }}>🌟 Beauty & Video Filters</h5>
                <div className="filters-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: '8px' }}>
                  {VIDEO_EFFECTS.map((f) => (
                    <button 
                      key={f.id} 
                      className={`filter-btn ${videoEffect === f.id ? 'active' : ''}`}
                      onClick={() => handleVideoEffectChange(f.id)}
                      style={{
                        background: videoEffect === f.id ? 'var(--primary)' : 'rgba(255,255,255,0.06)',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '8px 4px',
                        color: '#fff',
                        fontSize: '11px',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '4px',
                        transition: 'all 0.15s'
                      }}
                    >
                      <span style={{ fontSize: '16px' }}>{f.icon}</span>
                      <span>{f.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '12px' }}>
                <h5 style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#fff', fontWeight: 600 }}>🎙️ Audio Processing (AI Noise Suppressor)</h5>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {AUDIO_MODES.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => handleAudioModeChange(m.id)}
                      style={{
                        flex: 1,
                        background: audioMode === m.id ? 'var(--accent)' : 'rgba(255,255,255,0.06)',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '10px 8px',
                        color: '#fff',
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                        textAlign: 'center'
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {audioOutputs.length > 0 && (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '12px' }}>
                  <h5 style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#fff', fontWeight: 600 }}>🔊 Speaker Device</h5>
                  <select
                    value={selectedAudioOutput}
                    onChange={(e) => handleAudioOutputChange(e.target.value)}
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      color: '#fff',
                      fontSize: '12px',
                      outline: 'none'
                    }}
                  >
                    {audioOutputs.map(d => (
                      <option key={d.deviceId} value={d.deviceId} style={{ background: '#1e293b' }}>
                        {d.label || `Output Device (${d.deviceId.slice(0, 5)})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="call-controls">
            <button className={`btn-icon ${isMuted ? 'muted' : ''}`} onClick={toggleMic} title="Toggle Mic">
              {isMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
            </button>
            <button className={`btn-icon ${isCameraOff ? 'muted' : ''}`} onClick={toggleCamera} title="Toggle Camera">
              {isCameraOff ? <VideoOffIcon size={20} /> : <VideoIcon size={20} />}
            </button>
            <button className={`btn-icon ${isScreenSharing ? 'active' : ''}`} onClick={toggleScreenShare} title="Screen Share">
              <ScreenShareIcon size={20} />
            </button>
            
            {/* Mirror Camera */}
            <button className={`btn-icon ${cameraMirrored ? 'active' : ''}`} onClick={handleCameraMirrorToggle} title="Mirror Selfie View">
              <FlipCameraIcon size={20} />
            </button>

            {/* Rotate Camera */}
            <button className="btn-icon" onClick={handleCameraRotate} title="Rotate Camera">
              <RotateCameraIcon size={20} />
            </button>

            {/* Flip Camera Front/Back */}
            <button className="btn-icon" onClick={handleCameraFacingToggle} title="Switch Front/Back Camera">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 7v6h-6"></path>
                <path d="M3 17V11h6"></path>
                <path d="M12 20a8 8 0 0 0 8-8H4"></path>
              </svg>
            </button>

            <button className={`btn-icon ${showEffects ? 'active' : ''}`} onClick={() => setShowEffects(!showEffects)} title="Filters / Effects">
              <SparklesIcon size={20} />
            </button>
            
            {/* Conference Layout Toggle — only shown when peers.length >= 2 */}
            {peers.length >= 2 && (
              <button className="btn-icon" onClick={() => setActiveLayout(activeLayout === 'speaker' ? 'grid' : 'speaker')} title="Toggle Layout">
                <GridIcon size={20} />
              </button>
            )}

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
              <span className="pulse-dot" style={{ width: 8, height: 8, background: '#00b894', borderRadius: '50%', animation: 'pulse 2s infinite' }} />
              Audio Call
            </div>

            <div
              className="audio-avatar"
              style={{ background: getUserColor(peers[0]?.username || 'U') }}
            >
              {getInitials(peers[0]?.username || 'U')}
            </div>

            <div className="audio-username">{peers[0]?.username || 'Connecting...'}</div>
            <div className="call-timer">{formatDuration(callDuration)}</div>

            <div className="audio-wave">
              <span /><span /><span /><span /><span />
            </div>
          </div>

          <audio ref={remoteVideoRef} autoPlay />

          {/* Advanced Effects & Filters Drawer for Audio Call */}
          {showEffects && (
            <div className="effects-drawer" style={{
              position: 'absolute',
              bottom: '90px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(15,23,42,0.95)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '16px',
              padding: '20px',
              width: '90%',
              maxWidth: '500px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
              zIndex: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}>
              <div>
                <h5 style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#fff', fontWeight: 600 }}>🎙️ Audio Processing (AI Noise Suppressor)</h5>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {AUDIO_MODES.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => handleAudioModeChange(m.id)}
                      style={{
                        flex: 1,
                        background: audioMode === m.id ? 'var(--accent)' : 'rgba(255,255,255,0.06)',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '10px 8px',
                        color: '#fff',
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                        textAlign: 'center'
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {audioOutputs.length > 0 && (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '12px' }}>
                  <h5 style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#fff', fontWeight: 600 }}>🔊 Speaker Device</h5>
                  <select
                    value={selectedAudioOutput}
                    onChange={(e) => handleAudioOutputChange(e.target.value)}
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      color: '#fff',
                      fontSize: '12px',
                      outline: 'none'
                    }}
                  >
                    {audioOutputs.map(d => (
                      <option key={d.deviceId} value={d.deviceId} style={{ background: '#1e293b' }}>
                        {d.label || `Output Device (${d.deviceId.slice(0, 5)})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="call-controls">
            <button className={`btn-icon ${isMuted ? 'muted' : ''}`} onClick={toggleMic} title="Toggle Mic">
              {isMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
            </button>
            <button className={`btn-icon ${showEffects ? 'active' : ''}`} onClick={() => setShowEffects(!showEffects)} title="Audio Settings">
              <SparklesIcon size={20} />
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
            <button className="lightbox-close" onClick={() => setLightboxMedia(null)}>
              <CloseIcon size={20} />
            </button>
            <a className="lightbox-download" href={lightboxMedia.url} download={lightboxMedia.name} title="Download">
              <DownloadIcon size={20} />
            </a>
            {lightboxMedia.type === 'image' ? (
              <img src={lightboxMedia.url} alt={lightboxMedia.name} />
            ) : (
              <video src={lightboxMedia.url} controls autoPlay />
            )}
          </div>
        </div>
      )}

      {/* Report Generator */}
      {showReport && (
        <ReportGenerator
          messages={messages}
          roomId={roomId}
          username={username}
          onClose={() => setShowReport(false)}
        />
      )}

      {/* Toasts */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.type}`}>
            {toast.message}
          </div>
        ))}
      </div>

      {/* Connection Status */}
      {connectionStatus !== 'connected' && (
        <div className={`connection-status ${connectionStatus}`}>
          {connectionStatus === 'connecting' && <><div className="spinner spinner-sm" /> Connecting...</>}
          {connectionStatus === 'waiting' && <><span className="pulse-dot" style={{ width: 8, height: 8, background: '#fdcb6e', borderRadius: '50%', animation: 'pulse 2s infinite' }} /> Waiting for peer...</>}
          {connectionStatus === 'error' && <><CloseIcon size={12} style={{ color: '#ef4444' }} /> Connection failed</>}
        </div>
      )}
    </>
  );
}
