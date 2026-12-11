'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../desktop/home-android/app/src/main');
const script = fs.readFileSync(path.join(root, 'assets/filter/page-video-visibility.js'), 'utf8');

class Video {
  constructor(props) {
    Object.assign(this, {videoWidth: 640, videoHeight: 360, paused: false, ended: false,
      srcObject: null, isConnected: true, pauses: 0}, props);
  }
  pause() { this.pauses++; this.paused = true; }
  play() { assert.fail('the extension must never start or resume playback'); }
}

function frame(url = 'https://example.org/movie') {
  const documentEvents = new Map(), windowEvents = new Map(), ports = [], elements = new Set();
  const document = {
    addEventListener(type, fn, capture) { assert.equal(capture, true); documentEvents.set(type, fn); },
    querySelectorAll(selector) { assert.equal(selector, 'video'); return [...elements]; }
  };
  const window = {addEventListener(type, fn) { windowEvents.set(type, fn); }};
  const browser = {runtime: {connectNative(name) {
    assert.equal(name, 'mouse_video_visibility');
    const port = {
      onMessage: {addListener(fn) { port.receive = fn; }},
      onDisconnect: {addListener(fn) { port.disconnect = fn; }}
    };
    ports.push(port);
    return port;
  }}};
  const location = new URL(url);
  vm.runInNewContext(script, {browser, document, window, location, HTMLVideoElement: Video});
  return {
    ports, location,
    event(target, type = 'play', isTrusted = true) {
      elements.add(target);
      documentEvents.get(type)?.({target, isTrusted});
    },
    visibility(hidden) { ports.at(-1).receive({type: 'mouse-video-visibility', hidden}); },
    history(type) { windowEvents.get(type)({isTrusted: true, persisted: true}); }
  };
}

test('only an owned native visibility channel carries the state, with no page data sent to Android', () => {
  assert.doesNotMatch(script, /\b(postMessage|sendNativeMessage|sendMessage|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|cookie|innerHTML|textContent|currentSrc|src|href|title|console)\b/);
  const bridge = fs.readFileSync(path.join(root, 'java/black/mouse/home/media/VideoVisibility.kt'), 'utf8');
  assert.match(bridge, /sender\.session !== session/);
  assert.match(bridge, /sender\.webExtension\.id != "mouse-filter@mouse.black"/);
  assert.match(bridge, /sender\.environmentType != WebExtension\.MessageSender\.ENV_TYPE_CONTENT_SCRIPT/);
  assert.match(bridge, /APP = "mouse_video_visibility"/);
  assert.doesNotMatch(bridge, /override fun on(?:Port)?Message/);
});

test('minimizing pauses only the video in the hidden frame, preserving simultaneous audio and other windows', () => {
  const one = frame('http://127.0.0.1:8080/movie'), two = frame();
  const song = {pause() { assert.fail('audio must never receive Pause'); }};
  const other = new Video(), movie = new Video();
  one.event(song);
  assert.equal(one.ports.length, 0);
  one.event(movie); two.event(other);
  one.visibility(false); two.visibility(false);
  one.event(movie, 'playing');
  assert.equal(movie.pauses, 0);
  one.visibility(true); one.visibility(true);
  assert.equal(movie.pauses, 1);
  assert.equal(other.pauses, 0);
  one.visibility(false);
  assert.equal(movie.paused, true);
  movie.paused = false;
  one.event(movie);
  assert.equal(movie.pauses, 1);
});

test('music services, audio-only video wrappers and real-time calls are left playing', () => {
  for (const url of ['https://music.youtube.com/watch?v=1', 'https://music.yandex.ru/album/1',
    'https://m.vk.com/audios-42', 'https://vk.ru/music/playlist', 'https://music.vk.com/',
    'https://open.spotify.com/track/test']) {
    const page = frame(url), song = new Video();
    page.event(song);
    assert.equal(page.ports.length, 0, url);
    assert.equal(song.pauses, 0);
  }
  const page = frame(), audio = new Video({videoWidth: 0, videoHeight: 0});
  const call = new Video({srcObject: {}});
  page.event(audio); page.event(call);
  assert.equal(page.ports.length, 0);
  page.event(new Video()); page.visibility(true);
  assert.equal(audio.pauses + call.pauses, 0);
});

test('YouTube videos, Shorts and VK videos pause even if pictures arrive after the tab switch', () => {
  for (const url of ['https://www.youtube.com/watch?v=1', 'https://m.youtube.com/shorts/id',
    'https://music.youtube.com.example.org/', 'https://vk.com/video1_2']) {
    const page = frame(url), movie = new Video({videoWidth: 0, videoHeight: 0});
    page.event(movie); assert.equal(page.ports.length, 0);
    movie.videoWidth = 480; movie.videoHeight = 800;
    page.event(movie, 'loadedmetadata');
    page.visibility(true);
    assert.equal(movie.pauses, 1, url);
    const next = new Video();
    page.event(next, 'playing');
    assert.equal(next.pauses, 1);
    page.visibility(false);
    const live = new Video();
    page.event(live, 'play');
    assert.equal(live.pauses, 0);
  }
});

test('forged events, malformed commands and a stale history entry cannot pause the new document', () => {
  const page = frame(), movie = new Video();
  page.event(movie, 'play', false);
  assert.equal(page.ports.length, 0);
  page.event(movie);
  const old = page.ports[0];
  old.receive({type: 'mouse-video-visibility', hidden: 'true'});
  old.receive({type: 'other', hidden: true});
  assert.equal(movie.pauses, 0);
  page.history('pagehide'); page.history('pageshow');
  assert.equal(page.ports.length, 2);
  old.receive({type: 'mouse-video-visibility', hidden: true});
  assert.equal(movie.pauses, 0);
  page.visibility(true);
  assert.equal(movie.pauses, 1);
});

test('media changes before hiding are rechecked, including SPA music routes', () => {
  const page = frame('https://vk.com/video1_2'), movie = new Video();
  page.event(movie);
  page.location.pathname = '/music';
  page.visibility(true);
  assert.equal(movie.pauses, 0);
  page.location.pathname = '/video1_2';
  movie.videoWidth = 0;
  page.visibility(true);
  assert.equal(movie.pauses, 0);
  movie.videoWidth = 640;
  page.event(movie, 'resize');
  assert.equal(movie.pauses, 1);
});
