import { useEffect, useRef, useState, type JSX } from 'react';

import { clockOf } from '@/screens/content/model';
import { Icon } from '@/shell/Icon';

/** What her phone records in, among the types a drop takes; a browser that writes neither keeps the file picker alone. */
const RECORDS_IN = 'audio/mp4';

const canRecord = (): boolean =>
  typeof MediaRecorder !== 'undefined' &&
  MediaRecorder.isTypeSupported(RECORDS_IN) &&
  'mediaDevices' in navigator;

/**
 * Her voice, recorded in the sheet (maquette du 24/12): a touch starts, a touch stops, and it joins the sheet as a file
 * from her phone would, with the same checks. Again: it takes the last one's place, she removes what she does not want.
 */
export function VoiceRecorder({ onRecorded }: { onRecorded: (file: File) => void }): JSX.Element | null {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [refused, setRefused] = useState(false);
  const running = seconds !== null;

  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => {
      setSeconds((count) => (count === null ? null : count + 1));
    }, 1_000);
    return () => {
      clearInterval(timer);
    };
  }, [running]);

  // The sheet closed while she records: the microphone goes off, nothing is kept.
  useEffect(
    () => () => {
      const live = recorder.current;
      recorder.current = null;
      live?.stream.getTracks().forEach((track) => {
        track.stop();
      });
    },
    [],
  );

  if (!canRecord()) return null;

  const start = async (): Promise<void> => {
    setRefused(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const live = new MediaRecorder(stream, { mimeType: RECORDS_IN });
      const parts: Blob[] = [];
      live.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) parts.push(event.data);
      });
      live.addEventListener('stop', () => {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        // Closed meanwhile: what it recorded is nobody's.
        if (recorder.current !== live) return;
        recorder.current = null;
        setSeconds(null);
        if (parts.length > 0)
          onRecorded(new File(parts, `vocal-${String(Date.now())}.m4a`, { type: RECORDS_IN }));
      });
      recorder.current = live;
      live.start();
      setSeconds(0);
    } catch {
      setRefused(true);
    }
  };

  return (
    <div className="hp-voice">
      <span className="hp-voice__time nv-num">
        {seconds === null || seconds === 0 ? '0:00' : clockOf(seconds * 1_000)}
      </span>
      <button
        type="button"
        className="hp-voice__mic"
        aria-label={running ? 'Arrêter' : 'Enregistrer'}
        aria-pressed={running}
        onClick={() => {
          if (running) recorder.current?.stop();
          else void start();
        }}
      >
        {running ? <span className="hp-voice__stop" aria-hidden="true" /> : <Icon name="voice" size={20} />}
      </button>
      <p className="hp-quiet" role="status">
        {refused
          ? 'Ton téléphone n’a pas donné le micro. Autorise-le dans ses réglages, ou choisis un vocal déjà enregistré.'
          : running
            ? 'Touche pour arrêter'
            : 'Touche pour enregistrer'}
      </p>
    </div>
  );
}
