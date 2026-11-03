'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getInitials, formatDuration } from '@/lib/utils';
import { MicIcon, MicOffIcon, VideoIcon, VideoOffIcon, ScreenShareIcon, PhoneOffIcon, LockIcon, UsersIcon, GridIcon, PinIcon, MuvlkLogo, SpeakerViewIcon, CloseIcon, CopyIcon } from './Icons';
import { getCallConnectionState, layoutCallTiles, useCallActivity } from './callPresentation';
import styles from './MeetingPanel.module.css';

function Control({ label, title = label, icon: Icon, children, className = '', ...props }) {
  return <button type="button" className={`${styles.control} ${className}`} aria-label={label} title={title} {...props}>
    <Icon size={20} /><span className={styles.controlLabel}>{children}</span><span className={styles.tooltip} aria-hidden="true">{label}</span>
  </button>;
}

function Participant({ tile, audioOnly, speaking, pinned, onPin, preview, onMove, frame }) {
  const { stream, username: name, local, isCameraOff: cameraOff, isScreenSharing: sharing, isMuted: muted } = tile;
  const media = useRef(null);
  const drag = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  useEffect(() => {
    const element = media.current;
    let cancelled = false;
    setVideoReady(false); setMediaReady(false); setBlocked(false);
    if (!element || !stream) return;
    element.srcObject = stream;
    const tracks = new Set();
    const play = () => element.play().then(() => { if (!cancelled) setBlocked(false); }).catch(() => { if (!cancelled) setBlocked(true); });
    const update = () => {
      setVideoReady(stream.getVideoTracks().some(t => t.readyState === 'live' && !t.muted));
      setMediaReady(stream.getTracks().some(t => t.readyState === 'live' && !t.muted));
    };
    const bind = () => {
      stream.getTracks().forEach(t => {
        if (tracks.has(t)) return;
        tracks.add(t);
        ['unmute', 'mute', 'ended'].forEach(event => t.addEventListener(event, update));
      });
      update(); play();
    };
    bind();
    stream.addEventListener('addtrack', bind);
    stream.addEventListener('removetrack', update);
    element.addEventListener('loadedmetadata', play);
    return () => {
      cancelled = true;
      stream.removeEventListener('addtrack', bind);
      stream.removeEventListener('removetrack', update);
      tracks.forEach(t => ['unmute', 'mute', 'ended'].forEach(event => t.removeEventListener(event, update)));
      element.removeEventListener('loadedmetadata', play);
      element.srcObject = null;
    };
  }, [stream, audioOnly]);
  const showVideo = !audioOnly && videoReady && (!cameraOff || sharing);
  const state = !audioOnly && cameraOff ? 'Camera off' : !mediaReady ? 'Connecting media...' : muted ? 'Microphone muted' : speaking ? 'Speaking' : audioOnly ? 'In the call' : 'Camera connecting...';
  return <article className={`${styles.tile} ${audioOnly ? styles.audioTile : ''} ${preview ? styles.preview : ''} ${speaking ? styles.speaking : ''}`}
    data-participant={local ? 'local' : 'remote'} data-peer-id={tile.peerId} data-speaking={Boolean(speaking)} data-camera-off={Boolean(cameraOff)} data-preview={Boolean(preview)} style={frame} aria-label={`${name}${local ? ' (you)' : ''}`}>
    {audioOnly ? <audio ref={media} autoPlay muted={local} /> : <video ref={media} autoPlay playsInline muted={local} aria-label={`${name}${local ? ' (you)' : ''}`} className={styles.video} style={{ opacity: showVideo ? 1 : 0, objectFit: sharing ? 'contain' : 'cover', transform: local && !sharing ? 'scaleX(-1)' : undefined }} />}
    {!showVideo && <div className={styles.avatar} data-call-avatar>
      <span className={styles.initials}>{getInitials(name)}</span>
      {audioOnly && <strong title={name}>{name}{local ? ' (you)' : ''}</strong>}
      <small>{state}</small>
    </div>}
    <div className={styles.tileLabel}>
      <span className={`${styles.micState} ${muted ? styles.muted : ''}`} role="img" aria-label={muted ? 'Microphone muted' : speaking ? 'Speaking' : 'Microphone on'}>
        {muted ? <MicOffIcon size={14} /> : speaking ? <span className={styles.wave} aria-hidden="true"><i /><i /><i /></span> : <MicIcon size={14} />}
      </span>
      {!audioOnly && <span title={name}>{name}{local ? ' (you)' : ''}</span>}
      {sharing && <ScreenShareIcon size={14} />}
    </div>
    {!audioOnly && !preview && <button className={styles.pin} onClick={onPin} aria-label={`${pinned ? 'Unpin' : 'Pin'} ${name}`} title={`${pinned ? 'Unpin' : 'Pin'} ${name}`} aria-pressed={pinned}><PinIcon size={15} /></button>}
    {preview && <button className={styles.dragHandle} aria-label="Move self preview" title="Drag to move. Arrow keys reposition preview."
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={event => {
        if (!drag.current) return;
        onMove(event.clientX - drag.current.x, event.clientY - drag.current.y);
        drag.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onKeyDown={event => {
        const delta = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
        if (delta) { event.preventDefault(); onMove(...delta); }
      }}><span aria-hidden="true" /></button>}
    {blocked && !local && <button className={styles.play} onClick={() => media.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true))}>Play {audioOnly ? 'audio' : 'audio & video'}</button>}
  </article>;
}

const statusLabels = { joining: 'Joining call', waiting: 'Waiting for participants', connecting: 'Connecting', connected: 'Connected', reconnecting: 'Reconnecting', failed: 'Connection failed' };

export default function MeetingPanel({ roomId, username, callType = 'video', localStream, screenStream, remoteStreams, peerMediaStates, mediaConnections, notice, isMuted, isCameraOff, isScreenSharing, duration, onMute, onCamera, onShare, onLeave, onInvite }) {
  const [view, setView] = useState('speaker');
  const [pinned, setPinned] = useState(null);
  const [showPeople, setShowPeople] = useState(false);
  const [position, setPosition] = useState({ x: 1, y: 1 });
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [connection, setConnection] = useState('joining');
  const [announcement, setAnnouncement] = useState('');
  const panel = useRef(null), stage = useRef(null), peopleButton = useRef(null);
  const previousPeople = useRef(new Map());
  const tiles = useMemo(() => [
    { peerId: 'local', username, stream: isScreenSharing ? screenStream : localStream, audioStream: localStream, local: true, isMuted, isCameraOff, isScreenSharing },
    ...remoteStreams.map(remote => ({ ...remote, ...peerMediaStates[remote.peerId] })),
  ], [username, localStream, screenStream, remoteStreams, peerMediaStates, isMuted, isCameraOff, isScreenSharing]);
  const { speaking, speaker } = useCallActivity(tiles);
  const presenter = tiles.find(t => t.isScreenSharing)?.peerId;
  const audioOnly = callType === 'audio' && !presenter && (!localStream || isCameraOff) && tiles.every(t => t.local || t.isCameraOff !== false);
  const validPin = tiles.some(t => t.peerId === pinned) ? pinned : null;
  const spotlight = view === 'gallery' ? null : validPin || presenter || speaker || tiles.find(t => !t.local)?.peerId;
  const floating = !audioOnly && tiles.length <= 2 && view !== 'gallery' && !tiles[0].isScreenSharing && spotlight !== 'local';
  const portrait = floating && !presenter && size.width < 600 && size.height > size.width;
  const frames = layoutCallTiles(tiles.map(t => t.peerId), size.width, size.height, { audio: audioOnly, spotlight, floating, portrait, position });
  const movePreview = (dx, dy) => setPosition(previous => ({
    x: Math.max(0, Math.min(1, previous.x + dx / Math.max(1, size.width - frames.local.width))),
    y: Math.max(0, Math.min(1, previous.y + dy / Math.max(1, size.height - frames.local.height))),
  }));
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const update = () => setConnection(getCallConnectionState(localStream, mediaConnections, remoteStreams.length));
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [localStream, mediaConnections, remoteStreams.length]);
  useEffect(() => {
    if (showPeople) panel.current.querySelector('[aria-label="Close participants"]')?.focus();
  }, [showPeople]);
  useEffect(() => {
    const current = new Map(remoteStreams.map(t => [t.peerId, t.username]));
    const joined = remoteStreams.filter(t => !previousPeople.current.has(t.peerId)).map(t => `${t.username} joined the call`);
    const left = [...previousPeople.current].filter(([id]) => !current.has(id)).map(([, name]) => `${name} left the call`);
    previousPeople.current = current;
    if (joined.length || left.length) setAnnouncement([...joined, ...left].join('. '));
    const timer = setTimeout(() => setAnnouncement(''), 5000);
    return () => clearTimeout(timer);
  }, [remoteStreams]);
  useEffect(() => {
    const previous = document.activeElement;
    const element = panel.current;
    const siblings = [...element.parentElement.children].filter(child => child !== element && !child.contains(element) && !child.classList.contains('toast-container'));
    const inert = siblings.map(child => child.inert);
    siblings.forEach(child => { child.inert = true; });
    element.focus();
    const trapFocus = event => {
      if (event.key !== 'Tab') return;
      const buttons = [...element.querySelectorAll('button:not(:disabled), [tabindex="0"]')].filter(button => button.getClientRects().length && !button.closest('[inert]'));
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    element.addEventListener('keydown', trapFocus);
    return () => {
      siblings.forEach((child, index) => { child.inert = inert[index]; });
      element.removeEventListener('keydown', trapFocus);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const closePeople = () => { setShowPeople(false); peopleButton.current?.focus(); };
  const canShare = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
  return <section ref={panel} className={styles.panel} role="dialog" aria-modal="true" aria-label="Meeting" tabIndex={-1} data-call-mode={audioOnly ? 'audio' : 'video'} data-connection={connection}
    onKeyDown={event => { if (event.key === 'Escape' && showPeople) { event.stopPropagation(); closePeople(); } }}>
    <header className={styles.header}>
      <div className={styles.identity}><span className={styles.brand}><MuvlkLogo size={22} /></span><div><h1>{audioOnly ? 'Audio call' : presenter ? 'Screen sharing' : 'Video call'}</h1><p>Room {roomId}</p></div></div>
      <div className={styles.connection} role="status"><span className={styles.statusDot} /><span>{statusLabels[connection]}</span><time aria-label="Call duration">{formatDuration(duration)}</time></div>
      <div className={styles.headerActions}>
        {!audioOnly && <Control label={view === 'gallery' ? 'Speaker view' : 'Gallery view'} icon={view === 'gallery' ? SpeakerViewIcon : GridIcon} onClick={() => { setView(view === 'gallery' ? 'speaker' : 'gallery'); setPinned(null); }} />}
        <button ref={peopleButton} className={styles.peopleToggle} onClick={() => setShowPeople(!showPeople)} aria-label={`Participants (${tiles.length})`} aria-expanded={showPeople} aria-controls="call-participants"><UsersIcon size={18} /><span>{tiles.length}</span></button>
        <button className={styles.invite} onClick={onInvite}><CopyIcon size={16} /><span>Invite</span></button>
      </div>
    </header>
    <div className={styles.statusLine} data-has-notice={Boolean(notice)}>
      <span className={styles.security}><LockIcon size={13} /> Encrypted connection</span>
      <span role="status" className={`${styles.announcement} ${notice ? styles.notice : ''}`} data-notice-type={notice?.type}>{notice?.message || announcement || (connection === 'reconnecting' ? 'Trying to restore your connection...' : connection === 'failed' ? 'Connection lost. Leave and rejoin the call.' : presenter ? `${tiles.find(t => t.peerId === presenter)?.username} is presenting` : audioOnly ? 'A little closer, wherever you are.' : 'Together, wherever you are.')}</span>
    </div>
    <div className={styles.workspace}>
      <div ref={stage} className={styles.stage} inert={showPeople ? '' : undefined} data-call-grid data-portrait-focus={portrait} data-layout={audioOnly ? 'audio' : spotlight ? 'spotlight' : 'gallery'} data-count={tiles.length}>
        {tiles.map(tile => <Participant key={tile.peerId} tile={tile} audioOnly={audioOnly} speaking={speaking[tile.peerId]} pinned={validPin === tile.peerId} preview={floating && tile.local} frame={frames[tile.peerId]} onMove={movePreview}
          onPin={() => { setView('speaker'); setPinned(validPin === tile.peerId ? null : tile.peerId); }} />)}
        {tiles.length === 1 && !audioOnly && <div className={styles.waiting}>
          <span className={styles.waitingIcon}><UsersIcon size={28} /></span><h2>{connection === 'joining' ? 'Getting you ready' : 'Your room is ready.'}</h2>
          <p>{connection === 'joining' ? 'Allow your microphone and camera to join.' : 'Invite someone to join the conversation.'}</p>
          {connection !== 'joining' && <button onClick={onInvite}><CopyIcon size={15} /> Copy secure invite</button>}
        </div>}
      </div>
      {showPeople && <aside className={styles.people} id="call-participants" aria-label="Call participants">
        <header><h2>Participants <span>{tiles.length}</span></h2><button aria-label="Close participants" onClick={closePeople}><CloseIcon size={18} /></button></header>
        <ul>{tiles.map(tile => <li key={tile.peerId}><span className={styles.personAvatar}>{getInitials(tile.username)}</span><div><strong>{tile.username}{tile.local ? ' (you)' : ''}</strong><small>{tile.isMuted ? 'Muted' : speaking[tile.peerId] ? 'Speaking' : tile.isScreenSharing ? 'Presenting' : 'In the call'}</small></div>{tile.isMuted ? <MicOffIcon size={16} /> : <MicIcon size={16} />}</li>)}</ul>
        <div className={styles.roomDetails}><LockIcon size={16} /><div><strong>Room {roomId}</strong><p>Your existing room permissions apply to everyone you invite.</p></div></div>
        <button className={styles.peopleInvite} onClick={onInvite}><CopyIcon size={16} /> Copy secure invite</button>
      </aside>}
    </div>
    <footer className={styles.footer}>
      <div className={styles.callHint} role="status">{isScreenSharing ? <><ScreenShareIcon size={14} /> You are sharing your screen <button onClick={onShare}>Stop sharing</button></> : connection === 'waiting' ? 'Ready when they are. Share your invite to get started.' : isMuted ? 'Your microphone is muted' : audioOnly ? 'Voice brings us together' : 'You are in control of your camera and microphone'}</div>
      <div className={styles.dock} role="group" aria-label="Call controls">
        <Control data-mute-control label={isMuted ? 'Unmute microphone' : 'Mute microphone'} title={isMuted ? 'Unmute' : 'Mute'} icon={isMuted ? MicOffIcon : MicIcon} className={isMuted ? styles.off : ''} onClick={onMute} aria-pressed={isMuted} disabled={!localStream}>{isMuted ? 'Unmute' : 'Microphone'}</Control>
        <Control label={isCameraOff ? 'Turn Camera On' : 'Turn Camera Off'} icon={isCameraOff ? VideoOffIcon : VideoIcon} className={isCameraOff ? styles.off : ''} onClick={onCamera} aria-pressed={!isCameraOff} disabled={!localStream}>{isCameraOff ? 'Start video' : 'Camera'}</Control>
        <Control label={canShare ? isScreenSharing ? 'Stop sharing screen' : 'Share screen' : 'Screen sharing is unavailable in this browser'} title="Share Screen" icon={ScreenShareIcon} className={isScreenSharing ? styles.active : ''} onClick={onShare} aria-pressed={isScreenSharing} disabled={!localStream || !canShare}>{isScreenSharing ? 'Stop share' : 'Share'}</Control>
        <span className={styles.dockDivider} />
        <Control label="Leave call" title="End Call" icon={PhoneOffIcon} className={styles.leave} onClick={onLeave}>Leave</Control>
      </div>
    </footer>
  </section>;
}
