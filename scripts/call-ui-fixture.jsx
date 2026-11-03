import React, { useState } from 'react';
import MeetingPanel from './MeetingPanel';

const names = ['Alex Morgan', 'Sam Rivera', 'Jordan Lee', 'Taylor Chen', 'Robin James', 'Casey Patel', 'Jamie Park', 'Drew Thomas', 'Quinn Ali', 'Reese Khan'];
const streams = [];
const sources = [];
const context = new AudioContext();
for (let index = 0; index < 10; index++) {
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 540;
  const paint = canvas.getContext('2d');
  const draw = () => {
    const gradient = paint.createLinearGradient(0, 0, 960, 540);
    gradient.addColorStop(0, ['#b8c9bf', '#bec5df', '#d4c6b9'][index % 3]);
    gradient.addColorStop(1, ['#617c72', '#686f98', '#968376'][index % 3]);
    paint.fillStyle = gradient; paint.fillRect(0, 0, 960, 540);
    paint.fillStyle = '#ffffff24'; paint.fillRect(60, 50, 220, 310);
    paint.fillStyle = '#2f3946'; paint.beginPath(); paint.ellipse(480, 545, 190, 210, 0, 0, Math.PI * 2); paint.fill();
    paint.fillStyle = '#d5b5a0'; paint.beginPath(); paint.ellipse(480, 245, 83, 105, 0, 0, Math.PI * 2); paint.fill();
    paint.fillStyle = '#424047'; paint.beginPath(); paint.ellipse(480, 155, 84, 44, 0, Math.PI, Math.PI * 2); paint.fill();
    paint.fillStyle = '#ffffffb0'; paint.font = '16px sans-serif'; paint.fillText('Synthetic test video', 30, 505);
  };
  draw();
  setInterval(draw, 100);
  const video = canvas.captureStream(10);
  const destination = context.createMediaStreamDestination();
  const oscillator = context.createOscillator();
  const gain = context.createGain(); gain.gain.value = 0;
  oscillator.frequency.value = 180 + index * 60;
  oscillator.connect(gain); gain.connect(destination); oscillator.start();
  const audio = destination.stream;
  sources.push(gain);
  streams.push({ video: new MediaStream([...video.getVideoTracks(), ...audio.getAudioTracks()]), audio });
}
window.testTracks = streams.flatMap(s => s.video.getTracks());
window.speak = async (index, enabled) => { await context.resume(); sources[index].gain.value = enabled ? .2 : 0; };

function Fixture() {
  const [config, setConfig] = useState({ mode: 'video', count: 2, state: 'connected', muted: false, cameraOff: false, share: false, ended: false });
  window.configureCall = patch => setConfig(previous => ({ ...previous, ...patch }));
  const audio = config.mode === 'audio';
  const peers = React.useMemo(() => names.slice(1, config.count).map((username, index) => ({ peerId: `peer-${index + 1}`, username, stream: audio ? streams[index + 1].audio : streams[index + 1].video })), [config.count, audio]);
  const states = React.useMemo(() => Object.fromEntries(peers.map(peer => [peer.peerId, { isCameraOff: audio || config.cameraOff, isMuted: false, isScreenSharing: config.share && peer.peerId === 'peer-1' }])), [peers, audio, config.cameraOff, config.share]);
  const connections = new Map(peers.map(peer => [peer.peerId, { peerConnection: { connectionState: config.state } }]));
  if (config.ended) return <p role="status">Call ended</p>;
  return <MeetingPanel roomId="MUV234" username={names[0]} callType={audio ? 'audio' : 'video'} localStream={config.state === 'joining' ? null : audio ? streams[0].audio : streams[0].video}
    screenStream={streams[0].video} remoteStreams={peers} peerMediaStates={states} mediaConnections={connections} notice={config.notice} isMuted={config.muted} isCameraOff={audio || config.cameraOff} isScreenSharing={false} duration={754}
    onMute={() => { streams[0].audio.getAudioTracks().forEach(t => { t.enabled = config.muted; }); setConfig(previous => ({ ...previous, muted: !previous.muted })); }}
    onCamera={() => setConfig(previous => ({ ...previous, mode: 'video', cameraOff: !previous.cameraOff && previous.mode !== 'audio' }))}
    onShare={() => setConfig(previous => ({ ...previous, share: !previous.share }))}
    onLeave={() => setConfig(previous => ({ ...previous, ended: true }))}
    onInvite={() => { window.inviteCopied = true; }} />;
}

ReactDOM.createRoot(document.getElementById('root')).render(<Fixture />);
