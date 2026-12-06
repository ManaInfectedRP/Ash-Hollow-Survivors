import { create } from 'zustand';

/**
 * Clip recorder (?debug only): F2 or the ● button records up to CLIP_SECONDS of the game and downloads
 * it. It captures the tab (canvas, HUD and sound) through getDisplayMedia; the first clip asks once which
 * tab to share, and the share is kept so later clips start at once (Chrome's "Stop sharing" ends it).
 * Where tab capture is missing it falls back to the bare canvas, without HUD or sound.
 *
 * The countdown is shown in the tab title, and the debug buttons hide while recording, so neither ends
 * up in the clip.
 */

export const CLIP_SECONDS = 30;

type RecState = { recording: boolean; left: number; busy: boolean };
export const useRec = create<RecState>(() => ({ recording: false, left: 0, busy: false }));

let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let tick = 0;
let baseTitle = '';

const MIME = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

function live(s: MediaStream | null) {
  return !!s && s.getVideoTracks().some((t) => t.readyState === 'live');
}

async function getStream(): Promise<MediaStream | null> {
  if (live(stream)) return stream;
  stream = null;
  const md = navigator.mediaDevices;
  if (md?.getDisplayMedia) {
    try {
      const s = await md.getDisplayMedia({
        video: { frameRate: 60, cursor: 'never' } as MediaTrackConstraints,
        audio: { suppressLocalAudioPlayback: false } as MediaTrackConstraints,
        // Chrome: offer this tab first, never other windows' audio
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
        systemAudio: 'exclude',
      } as DisplayMediaStreamOptions);
      s.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (stream === s) stream = null;
        stop();
      });
      return (stream = s);
    } catch (e) {
      // the player closed the picker: record nothing
      if ((e as DOMException)?.name === 'NotAllowedError' || (e as DOMException)?.name === 'AbortError') return null;
      console.warn('[rec] tab capture failed, recording the canvas only', e);
    }
  }
  const canvas = document.querySelector<HTMLCanvasElement>('.game-root canvas');
  if (!canvas?.captureStream) return null;
  // the canvas stream is fresh per clip: it ends with the clip
  return canvas.captureStream(60);
}

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

function save(chunks: Blob[], mime: string) {
  if (!chunks.length) return;
  const type = mime.split(';')[0] || 'video/webm';
  const blob = new Blob(chunks, { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ash-hollow-clip_${stamp()}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function start() {
  const st = useRec.getState();
  if (st.recording || st.busy) return;
  if (typeof MediaRecorder === 'undefined') {
    console.warn('[rec] MediaRecorder is not supported here');
    return;
  }
  useRec.setState({ busy: true });
  const s = await getStream();
  useRec.setState({ busy: false });
  if (!s) return;

  const mime = pickMime();
  const rec = new MediaRecorder(s, { mimeType: mime || undefined, videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 192_000 });
  const chunks: Blob[] = [];
  const own = s !== stream; // the canvas fallback: stop its tracks with the clip
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    save(chunks, rec.mimeType || mime);
    if (own) s.getTracks().forEach((t) => t.stop());
  };
  recorder = rec;
  rec.start(1000);

  baseTitle = document.title;
  const t0 = performance.now();
  const update = () => {
    const left = Math.max(0, Math.ceil(CLIP_SECONDS - (performance.now() - t0) / 1000));
    useRec.setState({ recording: true, left });
    document.title = `● REC ${left}s – ${baseTitle}`;
    if (left <= 0) stop();
  };
  update();
  tick = window.setInterval(update, 250);
}

export function stop() {
  clearInterval(tick);
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  recorder = null;
  if (useRec.getState().recording) document.title = baseTitle;
  useRec.setState({ recording: false, left: 0 });
}

export function toggle() {
  if (useRec.getState().recording) stop();
  else void start();
}
