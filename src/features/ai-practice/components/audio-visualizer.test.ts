import { render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  AudioVisualizer,
  getAudioBarColor,
  getIdleAudioBarHeight,
  getMicrophoneVolumeLevel,
  readAudioReactiveSignal,
} from "@/features/ai-practice/components/audio-visualizer";

describe("audio visualizer signal", () => {
  it("keeps quiet input below the speech threshold so the idle animation can continue", () => {
    const analyser = createAnalyser(makeWaveform(1), new Uint8Array(256).fill(0));

    expect(getMicrophoneVolumeLevel(makeWaveform(1))).toBe(0);
    expect(readAudioReactiveSignal(analyser, new Uint8Array(512), new Uint8Array(256))).toBeNull();
  });

  it("uses microphone loudness and frequency bands to produce a changing bar shape", () => {
    const frequencies = Uint8Array.from({ length: 256 }, (_, index) => (
      Math.floor(index / 24) % 2 === 0 ? 18 : 190
    ));
    const analyser = createAnalyser(makeWaveform(24), frequencies);
    const signal = readAudioReactiveSignal(analyser, new Uint8Array(512), new Uint8Array(256));

    expect(signal).not.toBeNull();
    expect(signal!.volume).toBeGreaterThan(0);
    expect(new Set(signal!.frequencyBands.map((level) => Math.round(level * 100))).size).toBeGreaterThan(2);
  });

  it("brightens and reddens the bars as microphone volume rises", () => {
    const low = getRgb(getAudioBarColor(getMicrophoneVolumeLevel(makeWaveform(8)), 0.6));
    const high = getRgb(getAudioBarColor(getMicrophoneVolumeLevel(makeWaveform(32)), 0.6));

    expect(high.red).toBeGreaterThan(low.red);
    expect(high.red - high.blue).toBeGreaterThan(low.red - low.blue);
  });

  it("keeps idle bars moving with the default wave when no voice is detected", () => {
    const firstFrame = getIdleAudioBarHeight(5, 0.2, 40);
    const nextFrame = getIdleAudioBarHeight(5, 0.8, 40);
    const neighboringBar = getIdleAudioBarHeight(12, 0.2, 40);

    expect(nextFrame).not.toBe(firstFrame);
    expect(neighboringBar).not.toBe(firstFrame);
  });

  it("renders audio-driven bar colors and heights on the canvas", () => {
    const colors: string[] = [];
    const heights: number[] = [];
    const context = createCanvasContext(colors, heights);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(360);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(40);
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

    const frequencies = Uint8Array.from({ length: 256 }, (_, index) => (
      Math.floor(index / 24) % 2 === 0 ? 18 : 190
    ));
    const analyser = createAnalyser(makeWaveform(32), frequencies);

    const result = render(createElement(AudioVisualizer, { analyser }));

    expect(context.roundRect).toHaveBeenCalledTimes(36);
    expect(colors).toHaveLength(36);
    expect(new Set(colors).size).toBeGreaterThan(2);
    expect(colors.every((color) => {
      const [red, , blue] = color.match(/\d+/g)?.map(Number) ?? [];
      return red > blue;
    })).toBe(true);
    expect(new Set(heights.map((height) => Math.round(height))).size).toBeGreaterThan(2);

    result.unmount();
  });
});

function createAnalyser(waveform: Uint8Array<ArrayBuffer>, frequencies: Uint8Array<ArrayBuffer>): AnalyserNode {
  return {
    fftSize: waveform.length,
    frequencyBinCount: frequencies.length,
    getByteTimeDomainData: vi.fn((target: Uint8Array<ArrayBuffer>) => target.set(waveform)),
    getByteFrequencyData: vi.fn((target: Uint8Array<ArrayBuffer>) => target.set(frequencies)),
  } as unknown as AnalyserNode;
}

function createCanvasContext(colors: string[], heights: number[]) {
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn((_x: number, _y: number, _width: number, height: number) => heights.push(height)),
    fill: vi.fn(),
  };
  let fillStyle = "";
  Object.defineProperty(context, "fillStyle", {
    get: () => fillStyle,
    set: (value: string) => {
      fillStyle = value;
      colors.push(value);
    },
  });
  return context as unknown as CanvasRenderingContext2D;
}

function makeWaveform(amplitude: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length: 512 }, (_, index) => (
    128 + Math.round(Math.sin(index * 0.21) * amplitude)
  ));
}

function getRgb(color: string) {
  const [red, green, blue] = color.match(/\d+/g)?.map(Number) ?? [];
  return { red: red ?? 0, green: green ?? 0, blue: blue ?? 0 };
}
