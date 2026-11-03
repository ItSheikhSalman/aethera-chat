import assert from 'node:assert/strict';
import test from 'node:test';
import { getCallConnectionState, layoutCallTiles } from '../src/components/callPresentation.js';

test('Every supported participant fits the canvas at portrait, landscape and desktop sizes', () => {
  for (const [width, height] of [[336,526],[366,570],[720,750],[976,510],[1392,700],[2512,1180],[796,230]]) {
    for (let count = 1; count <= 10; count++) {
      const ids = ['local', ...Array.from({ length: count - 1 }, (_, i) => `peer-${i}`)];
      for (const options of [{}, { audio: true }, { spotlight: ids[1] }]) {
        const frames = Object.values(layoutCallTiles(ids, width, height, options));
        assert.equal(frames.length, count);
        for (const frame of frames) {
          assert.ok(frame.width > 0 && frame.height > 0);
          assert.ok(frame.left >= 0 && frame.top >= 0);
          assert.ok(frame.left + frame.width <= width + .01 && frame.top + frame.height <= height + .01);
          assert.ok(Math.abs(frame.width / frame.height - (options.audio ? 1 : 16 / 9)) < .001);
        }
        for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
          const a = frames[i], b = frames[j];
          assert.ok(a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top, 'Participant frames never overlap');
        }
      }
    }
  }
});

test('Self preview keeps a 16:9 ratio inside the resized canvas at every corner', () => {
  for (const [width, height] of [[336,526],[1392,700],[796,230]]) for (const x of [0,.5,1]) for (const y of [0,.5,1]) {
    const frame = layoutCallTiles(['local','remote'], width, height, { floating: true, position: { x, y } }).local;
    assert.ok(frame.left >= 0 && frame.top >= 0);
    assert.ok(frame.left + frame.width <= width + .01 && frame.top + frame.height <= height + .01);
    assert.ok(Math.abs(frame.width / frame.height - 16 / 9) < .001);
  }
});

test('Portrait phones use a bounded 3:4 camera focus while screen sharing keeps 16:9', () => {
  const camera = layoutCallTiles(['local','remote'], 366, 570, { floating: true, portrait: true });
  assert.equal(camera.remote.width / camera.remote.height, 3 / 4);
  assert.ok(camera.remote.height <= 570 && camera.remote.width <= 366);
  const screen = layoutCallTiles(['local','remote'], 366, 570, { floating: true });
  assert.equal(screen.remote.width / screen.remote.height, 16 / 9);
});

test('Call status reports the existing media connection state without mutating it', () => {
  const stream = {};
  const connections = states => new Map(states.map((connectionState, id) => [id, { peerConnection: { connectionState } }]));
  assert.equal(getCallConnectionState(null, connections([]), 0), 'joining');
  assert.equal(getCallConnectionState(stream, connections([]), 0), 'waiting');
  assert.equal(getCallConnectionState(stream, connections(['new']), 0), 'connecting');
  assert.equal(getCallConnectionState(stream, connections(['connected']), 1), 'connected');
  assert.equal(getCallConnectionState(stream, connections(['connected','disconnected']), 2), 'reconnecting');
  assert.equal(getCallConnectionState(stream, connections(['connected','failed']), 2), 'failed');
  const current = connections(['disconnected']);
  getCallConnectionState(stream, current, 1);
  assert.equal(current.get(0).peerConnection.connectionState, 'disconnected');
});
