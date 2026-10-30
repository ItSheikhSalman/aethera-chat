'use client';

import { useEffect, useRef, useState } from 'react';
import { getInitials, formatDuration } from '@/lib/utils';
import { MicIcon, MicOffIcon, VideoIcon, VideoOffIcon, ScreenShareIcon, PhoneOffIcon, LockIcon, UsersIcon, GridIcon, PinIcon } from './Icons';

function Participant({ stream, name, local, cameraOff, sharing, muted, onPin }) {
  const media = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const play = () => media.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  useEffect(() => {
    const element = media.current;
    setVideoReady(false);
    setBlocked(false);
    if (!element || !stream) return;
    element.srcObject = stream;
    const boundTracks = new Set();
    const update = () => setVideoReady(stream.getVideoTracks().some(t => t.readyState === 'live' && !t.muted));
    const bind = () => { stream.getTracks().forEach(t => { if (boundTracks.has(t)) return; boundTracks.add(t); t.addEventListener('unmute', update); t.addEventListener('mute', update); t.addEventListener('ended', update); }); update(); play(); };
    bind();
    stream.addEventListener('addtrack', bind);
    stream.addEventListener('removetrack', update);
    element.addEventListener('loadedmetadata', play);
    return () => {
      stream.removeEventListener('addtrack', bind);
      stream.removeEventListener('removetrack', update);
      boundTracks.forEach(t => { t.removeEventListener('unmute', update); t.removeEventListener('mute', update); t.removeEventListener('ended', update); });
      element.removeEventListener('loadedmetadata', play);
      element.srcObject = null;
    };
  }, [stream]);
  const showVideo = videoReady && (!cameraOff || sharing);
  return <article className={`meeting-tile ${sharing ? 'is-sharing' : ''}`} data-participant={local ? 'local' : 'remote'}>
    <video ref={media} autoPlay playsInline muted={local} aria-label={`${name}${local ? ' (you)' : ''}`} style={{ opacity: showVideo ? 1 : 0, objectFit: sharing ? 'contain' : 'cover', transform: local && !sharing ? 'scaleX(-1)' : undefined }} />
    {!showVideo && <div className="meeting-avatar"><span>{getInitials(name)}</span><small>{cameraOff ? 'Camera off' : local ? 'You are in the room' : 'Connecting media...'}</small></div>}
    <div className="meeting-tile-label"><span>{name}{local ? ' (you)' : ''}</span>{muted && <MicOffIcon size={14} />}{sharing && <ScreenShareIcon size={14} />}</div>
    <button className="meeting-pin" onClick={onPin} title={`Pin ${name}`}><PinIcon size={15} /></button>
    {blocked && !local && <button className="meeting-play" onClick={play}>Play audio &amp; video</button>}
  </article>;
}

export default function MeetingPanel({ roomId, username, localStream, screenStream, remoteStreams, peerMediaStates, isMuted, isCameraOff, isScreenSharing, duration, onMute, onCamera, onShare, onLeave, onInvite }) {
  const [pinned, setPinned] = useState(null);
  const panel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = panel.current;
    element.querySelector('button')?.focus();
    const trapFocus = event => {
      if (event.key !== 'Tab') return;
      const buttons = [...element.querySelectorAll('button:not(:disabled)')];
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    element.addEventListener('keydown', trapFocus);
    return () => { element.removeEventListener('keydown', trapFocus); if (previous?.isConnected) previous.focus(); };
  }, []);
  const tiles = [{ peerId: 'local', username, stream: isScreenSharing ? screenStream : localStream, local: true, isMuted, isCameraOff, isScreenSharing },
    ...remoteStreams.map(remote => ({ ...remote, ...peerMediaStates[remote.peerId] }))];
  const presenter = tiles.find(t => t.isScreenSharing)?.peerId;
  const spotlight = pinned === 'gallery' ? null : pinned || presenter;
  const active = tiles.find(t => t.peerId === spotlight);
  const ordered = active ? [active, ...tiles.filter(t => t !== active)] : tiles;
  return <section ref={panel} className="meeting-panel" role="dialog" aria-modal="true" aria-label="Meeting">
    <header className="meeting-header"><div><span className="meeting-live-dot" /><strong>Room {roomId}</strong><span className="meeting-time">{formatDuration(duration)}</span></div><div><span className="meeting-security"><LockIcon size={13} /> Encrypted connection</span><button onClick={onInvite}><UsersIcon size={15} /> Invite</button><button title="Gallery view" onClick={() => setPinned('gallery')}><GridIcon size={16} /></button></div></header>
    <div className={`meeting-grid ${active ? 'has-spotlight' : ''} ${tiles.length === 1 ? 'solo' : ''}`} data-count={tiles.length}>
      {ordered.map(tile => <Participant key={tile.peerId} stream={tile.stream} name={tile.username} local={tile.local} cameraOff={tile.isCameraOff} sharing={tile.isScreenSharing} muted={tile.isMuted} onPin={() => setPinned(pinned === tile.peerId ? null : tile.peerId)} />)}
      {tiles.length === 1 && <div className="meeting-waiting"><UsersIcon size={30} /><h2>Your room is ready.</h2><p>Invite someone to join the conversation.</p><button onClick={onInvite}>Copy secure invite</button></div>}
    </div>
    {isScreenSharing && <div className="meeting-share-notice">You are sharing your screen.<button onClick={onShare}>Stop sharing</button></div>}
    <footer className="meeting-controls">
      <span className="meeting-count"><UsersIcon size={15} /> {tiles.length} in this call</span>
      <div><button className={isMuted ? 'is-off' : ''} onClick={onMute} title={isMuted ? 'Unmute' : 'Mute'} aria-pressed={isMuted}>{isMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}<span>{isMuted ? 'Unmute' : 'Microphone'}</span></button>
        <button className={isCameraOff ? 'is-off' : ''} onClick={onCamera} title={isCameraOff ? 'Turn Camera On' : 'Turn Camera Off'} aria-pressed={!isCameraOff}>{isCameraOff ? <VideoOffIcon size={20} /> : <VideoIcon size={20} />}<span>Camera</span></button>
        <button className={isScreenSharing ? 'is-active' : ''} onClick={onShare} title="Share Screen" aria-pressed={isScreenSharing}><ScreenShareIcon size={20} /><span>{isScreenSharing ? 'Stop sharing' : 'Share screen'}</span></button></div>
      <button className="meeting-leave" onClick={onLeave} title="End Call"><PhoneOffIcon size={19} /><span>Leave call</span></button>
    </footer>
  </section>;
}
