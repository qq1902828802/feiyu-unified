/*
 * 桌宠内嵌语音输入。
 *
 * globalShortcut 在 main.js 中注册，触发后通过 IPC 发 'pet-voice:hotkey'；
 * 这里在桌宠自己的 Electron renderer 里完成提示音、录音、VAD、转写和气泡回复。
 * 不经过 DSH 页面，也不使用 TTS。
 */
(function () {
  'use strict';

  let voiceState = 'idle';
  let session = null;
  let shotMode = false; // Ctrl+Alt+X：语音输入 + 发送时附一张屏幕截图

  window.__dshPetVoiceDebug = { state: 'idle', lastError: '', lastText: '', micOpen: false };

  function setState(next) {
    voiceState = next;
    window.__dshPetVoiceDebug.state = next;
  }

  function sprite() {
    return Array.isArray(sprites) && sprites[0] ? sprites[0] : null;
  }

  function showBubble(text, duration) {
    const s = sprite();
    if (!s || typeof s.showWhisper !== 'function') return;
    try { s.showWhisper(String(text), '', '', duration || 60000, false); } catch (e) { console.warn('[pet-voice] bubble', e); }
  }

  function clearBubble() {
    const s = sprite();
    if (!s || typeof s.clearWhisper !== 'function') return;
    try { s.clearWhisper(); } catch {}
  }

  function playBeep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      if (ac.state === 'suspended') void ac.resume().catch(() => {});
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      const t = ac.currentTime;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain);
      gain.connect(ac.destination);
      let closed = false;
      const close = () => { if (closed) return; closed = true; try { const p = ac.close(); if (p?.catch) p.catch(() => {}); } catch {} };
      osc.onended = close;
      osc.start(t);
      osc.stop(t + 0.13);
      setTimeout(close, 800);
    } catch {}
  }

  async function openMic() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new Error('麦克风不可用');
    }
    const nextStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('AudioContext 不可用');
      const ac = new AC();
      const source = ac.createMediaStreamSource(nextStream);
      const an = ac.createAnalyser();
      an.fftSize = 2048;
      an.smoothingTimeConstant = 0.4;
      source.connect(an);
      if (ac.state === 'suspended') await ac.resume().catch(() => {});
      window.__dshPetVoiceDebug.micOpen = true;
      return { stream: nextStream, audioCtx: ac, analyser: an };
    } catch (e) {
      try { nextStream.getTracks().forEach((track) => track.stop()); } catch {}
      throw e;
    }
  }

  function releaseMic(sess) {
    try { sess?.stream?.getTracks?.().forEach((track) => track.stop()); } catch {}
    try { const p = sess?.audioCtx?.close?.(); if (p?.catch) p.catch(() => {}); } catch {}
    if (sess) { sess.stream = null; sess.audioCtx = null; sess.analyser = null; }
    window.__dshPetVoiceDebug.micOpen = false;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').replace(/^data:[^,]+,/, ''));
      reader.onerror = () => reject(reader.error || new Error('读取录音失败'));
      reader.readAsDataURL(blob);
    });
  }

  async function voiceApi(path, body) {
    const res = await window.petBridge.voiceApi(path, { body: JSON.stringify(body) });
    if (!res || res.status !== 200 || !res.data || res.data.ok === false) {
      throw new Error(String(res && res.data && res.data.error || 'voice api failed'));
    }
    return res.data;
  }

  async function broadcastPetReply(text) {
    const s = sprite();
    const petId = String(s && s.pet && s.pet.id || '');
    if (!petId) throw new Error('没有桌宠 id');
    const res = await fetch(BASE + '/broadcast?pet=' + encodeURIComponent(petId) + '&surface=desktop', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: String(text), duration: 20000 }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(String(data.message || data.error || ('broadcast HTTP ' + res.status)));
  }

  async function handleRecorded(sess) {
    try {
      const blob = new Blob(sess.chunks, { type: sess.recorder.mimeType || 'audio/webm' });
      if (!blob.size) throw new Error('empty audio');
      const audio = await blobToBase64(blob);
      const tb = await voiceApi('/dsh-surfcore-unified/api/pet/voice/transcribe', {
        audio,
        mime: blob.type,
        durationMs: Date.now() - sess.startedAt,
      });
      const said = String(tb.text || '').trim();
      if (!said) throw new Error('empty transcript');
      window.__dshPetVoiceDebug.lastText = said;
      let image = null;
      if (shotMode) {
        try {
          const shot = await window.petBridge.captureScreen();
          if (shot && shot.data) image = { data: shot.data, mediaType: shot.mediaType || 'image/jpeg' };
        } catch (e) { console.warn('[pet-voice] screenshot failed', e); }
      }
      const cb = await voiceApi('/dsh-surfcore-unified/api/pet/chat', image ? { text: said, image } : { text: said });
      shotMode = false;
      const reply = String(cb.reply || '').trim() || '……';
      // 最终回复走桌宠正常 say 路径：气泡 + 语音（TTS）。
      // 「在听…」「收到，容我想想」仍用 showWhisper 直接显示，不朗读。
      try { await broadcastPetReply(reply); }
      catch (e) {
        console.warn('[pet-voice] broadcast reply failed', e);
        showBubble(reply, 20000);
      }
      setState('idle');
    } catch (e) {
      shotMode = false;
      window.__dshPetVoiceDebug.lastError = String(e && e.message ? e.message : e);
      console.warn('[pet-voice] failed', e);
      clearBubble();
      setState('idle');
    }
  }

  function finishRecording(sess, cancelled) {
    if (!sess || sess.finished) return;
    sess.finished = true;
    try { clearInterval(sess.timer); } catch {}
    session = null;
    if (cancelled) {
      sess.cancelled = true;
      try { if (sess.recorder.state !== 'inactive') sess.recorder.stop(); } catch {}
      releaseMic(sess);
      clearBubble();
      setState('idle');
      return;
    }
    setState('thinking');
    showBubble('收到，容我想想', 60000);
    try {
      if (sess.recorder.state !== 'inactive') sess.recorder.stop();
      else void handleRecorded(sess);
    } catch {
      void handleRecorded(sess);
    }
    releaseMic(sess);
  }

  async function startListening(withScreenshot) {
    if (voiceState !== 'idle') return;
    if (!sprite()) return;
    shotMode = withScreenshot === true;
    setState('starting');
    showBubble(shotMode ? '📸 在听…' : '🎤 在听…', 60000);
    playBeep();
    let mic = null;
    try {
      mic = await openMic();
      let mime = 'audio/webm';
      try { if (window.MediaRecorder && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) mime = 'audio/webm;codecs=opus'; } catch {}
      const recorder = new MediaRecorder(mic.stream, { mimeType: mime });
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const sess = { recorder, chunks, stream: mic.stream, audioCtx: mic.audioCtx, analyser: mic.analyser, timer: null, finished: false, cancelled: false, heard: false, silenceStart: 0, startedAt: Date.now() };
      session = sess;
      recorder.onstop = () => { if (!sess.cancelled) void handleRecorded(sess); };
      recorder.start();
      sess.startedAt = Date.now();
      setState('listening');
      const analyser = sess.analyser;
      const samples = new Float32Array(analyser.fftSize);
      const started = Date.now();
      sess.timer = setInterval(() => {
        if (sess.finished) return;
        try {
          analyser.getFloatTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
          const rms = Math.sqrt(sum / samples.length);
          const t = Date.now();
          if (rms > 0.02) { sess.heard = true; sess.silenceStart = 0; }
          else if (sess.heard) {
            if (!sess.silenceStart) sess.silenceStart = t;
            if (t - sess.silenceStart >= 1000) finishRecording(sess, false);
          }
          if (!sess.heard && t - started >= 3000) finishRecording(sess, true);
          else if (t - started >= 30000) finishRecording(sess, false);
        } catch {}
      }, 50);
    } catch (e) {
      window.__dshPetVoiceDebug.lastError = String(e && e.message ? e.message : e);
      console.warn('[pet-voice] start failed', e);
      if (session) { releaseMic(session); session = null; }
      else if (mic) releaseMic(mic);
      clearBubble();
      setState('idle');
    }
  }

  if (window.petBridge && typeof window.petBridge.onVoiceHotkey === 'function') {
    window.petBridge.onVoiceHotkey((payload) => { void startListening(Boolean(payload && payload.screenshot)); });
  }

  window.__dshPetVoiceStart = startListening;
})();
