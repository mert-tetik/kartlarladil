"use client";

import { useEffect, useRef } from "react";

const AUDIO_BAR_COUNT = 36;
const RMS_SILENCE_THRESHOLD = 2.5;
const RMS_FULL_SCALE = 30;
const DEFAULT_BAR_COLOR = "#111c3a";
const SPEAKING_BAR_COLOR = { r: 255, g: 61, b: 79 };
const IDLE_BAR_COLOR = { r: 17, g: 28, b: 58 };
type AudioDataArray = Uint8Array<ArrayBuffer>;

export interface AudioReactiveSignal {
  volume: number;
  frequencyBands: number[];
}

/** Converts microphone time-domain samples into a smoothed-looking 0–1 volume value. */
export function getMicrophoneVolumeLevel(samples: AudioDataArray): number {
  if (samples.length === 0) return 0;

  let average = 0;
  for (const sample of samples) average += sample;
  average /= samples.length;

  let sumSquares = 0;
  for (const sample of samples) {
    const centeredSample = sample - average;
    sumSquares += centeredSample * centeredSample;
  }

  const rms = Math.sqrt(sumSquares / samples.length);
  if (rms <= RMS_SILENCE_THRESHOLD) return 0;

  const normalized = clamp((rms - RMS_SILENCE_THRESHOLD) / (RMS_FULL_SCALE - RMS_SILENCE_THRESHOLD));
  return Math.pow(normalized, 0.68);
}

/** Averages neighboring frequency bins so every rendered bar follows its own part of the signal. */
export function getAudioFrequencyBands(frequencies: AudioDataArray, barCount = AUDIO_BAR_COUNT): number[] {
  if (frequencies.length === 0 || barCount <= 0) return [];

  return Array.from({ length: barCount }, (_, index) => {
    const start = Math.floor((index * frequencies.length) / barCount);
    const end = Math.max(start + 1, Math.floor(((index + 1) * frequencies.length) / barCount));
    let total = 0;

    for (let bin = start; bin < Math.min(end, frequencies.length); bin += 1) {
      total += frequencies[bin] ?? 0;
    }

    const average = total / Math.max(1, Math.min(end, frequencies.length) - start);
    return Math.pow(clamp(average / 100), 0.72);
  });
}

/** Returns null below the speech threshold; callers can keep their idle animation running. */
export function readAudioReactiveSignal(
  analyser: AnalyserNode | null,
  waveform: AudioDataArray | null,
  frequencies: AudioDataArray | null,
  barCount = AUDIO_BAR_COUNT,
): AudioReactiveSignal | null {
  if (!analyser || !waveform || !frequencies || waveform.length === 0 || frequencies.length === 0) {
    return null;
  }

  try {
    analyser.getByteTimeDomainData(waveform);
    const volume = getMicrophoneVolumeLevel(waveform);
    if (volume === 0) return null;

    analyser.getByteFrequencyData(frequencies);
    return { volume, frequencyBands: getAudioFrequencyBands(frequencies, barCount) };
  } catch {
    // The microphone may be closing while a frame is queued. Keep the idle animation alive.
    return null;
  }
}

export function getAudioBarColor(volume: number, frequencyLevel = 1): string {
  const strength = Math.pow(clamp(volume * (0.72 + clamp(frequencyLevel) * 0.28)), 0.72);
  const red = mix(IDLE_BAR_COLOR.r, SPEAKING_BAR_COLOR.r, strength);
  const green = mix(IDLE_BAR_COLOR.g, SPEAKING_BAR_COLOR.g, strength);
  const blue = mix(IDLE_BAR_COLOR.b, SPEAKING_BAR_COLOR.b, strength);
  return `rgb(${red}, ${green}, ${blue})`;
}

export function getIdleAudioBarHeight(index: number, time: number, containerHeight: number): number {
  const minHeight = containerHeight * 0.18;
  const maxHeight = containerHeight * 0.92;
  const wave = (Math.sin(time + index * 0.35) + 1) / 2;
  return minHeight + wave * (maxHeight - minHeight) * 0.55;
}

export function AudioVisualizer({ analyser }: { analyser: AnalyserNode | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef<number[]>([]);
  const volumeRef = useRef(0);
  const timeRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;

    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const waveform = analyser ? new Uint8Array(analyser.fftSize) : null;
    const frequencies = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    let animationId = 0;

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      const width = container!.clientWidth;
      const height = container!.clientHeight;

      canvas!.width = Math.max(1, Math.floor(width * dpr));
      canvas!.height = Math.max(1, Math.floor(height * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener("resize", resize);
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(resize);
    resizeObserver?.observe(container);

    function draw() {
      animationId = requestAnimationFrame(draw);

      const width = container!.clientWidth;
      const height = container!.clientHeight;
      if (width === 0 || height === 0) return;

      ctx!.clearRect(0, 0, width, height);

      const signal = readAudioReactiveSignal(analyser, waveform, frequencies);
      volumeRef.current = signal
        ? volumeRef.current + (signal.volume - volumeRef.current) * 0.34
        : 0;

      const barWidth = width / AUDIO_BAR_COUNT;
      const gap = Math.min(3, barWidth * 0.42);
      const minIdleHeight = height * 0.18;
      const maxBarHeight = height * 0.92;

      if (heightsRef.current.length !== AUDIO_BAR_COUNT) {
        heightsRef.current = new Array(AUDIO_BAR_COUNT).fill(minIdleHeight);
      }

      timeRef.current += 0.06;

      for (let index = 0; index < AUDIO_BAR_COUNT; index += 1) {
        const frequencyLevel = signal?.frequencyBands[index] ?? 0;
        const targetHeight = signal
          ? minIdleHeight + (maxBarHeight - minIdleHeight)
            * (0.1 + frequencyLevel * 0.9)
            * (0.55 + signal.volume * 0.45)
          : getIdleAudioBarHeight(index, timeRef.current, height);

        const previousHeight = heightsRef.current[index] ?? targetHeight;
        const smoothing = targetHeight > previousHeight ? 0.42 : 0.2;
        const smoothedHeight = previousHeight + (targetHeight - previousHeight) * smoothing;
        heightsRef.current[index] = smoothedHeight;

        const x = index * barWidth + gap / 2;
        const drawWidth = Math.max(1, barWidth - gap);
        const y = height - smoothedHeight;

        ctx!.fillStyle = signal
          ? getAudioBarColor(volumeRef.current, frequencyLevel)
          : DEFAULT_BAR_COLOR;
        ctx!.beginPath();
        ctx!.roundRect(x, y, drawWidth, smoothedHeight, drawWidth / 2);
        ctx!.fill();
      }
    }

    draw();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener("resize", resize);
      resizeObserver?.disconnect();
    };
  }, [analyser]);

  return (
    <div ref={containerRef} className="h-10 w-full" data-audio-visualizer>
      <canvas ref={canvasRef} className="h-full w-full" aria-hidden="true" />
    </div>
  );
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function mix(start: number, end: number, amount: number): number {
  return Math.round(start + (end - start) * amount);
}
