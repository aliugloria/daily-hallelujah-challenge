/* global AudioWorkletProcessor, registerProcessor */

const noiseFloor = 0.0015;
const targetRms = 0.045;
const maxGain = 3.5;
const peakCeiling = 0.92;
const blockSize = 2048;
const gainRampSamples = 512;

class MicrophoneCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(blockSize);
    this.offset = 0;
    this.gain = 1;
    this.port.onmessage = () => {
      this.sendSamples();
      this.port.postMessage("flushed");
    };
  }

  sendSamples() {
    if (this.offset === 0) return;
    const samples = this.buffer.subarray(0, this.offset);
    this.boostQuietAudio(samples);
    this.port.postMessage(samples, [samples.buffer]);
    this.buffer = new Float32Array(blockSize);
    this.offset = 0;
  }

  boostQuietAudio(samples) {
    let power = 0;
    let peak = 0;
    for (const sample of samples) {
      power += sample * sample;
      peak = Math.max(peak, Math.abs(sample));
    }

    const rms = Math.sqrt(power / samples.length);
    if (rms < noiseFloor) {
      this.gain = 1;
      return;
    }

    // Limit the entire block by its loudest sample to avoid clipping transients.
    const gainLimit = Math.max(1, Math.min(maxGain, peakCeiling / peak));
    const target = Math.max(1, Math.min(gainLimit, targetRms / rms));
    const initial = Math.min(this.gain, gainLimit);
    // Reach the new gain near the start of the block so quiet syllables aren't lost.
    const ramp = Math.min(samples.length, gainRampSamples);
    for (let index = 0; index < samples.length; index++) {
      const gain = initial + (target - initial) * Math.min(1, (index + 1) / ramp);
      samples[index] *= gain;
    }
    this.gain = target;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    let read = 0;
    while (read < channel.length) {
      const length = Math.min(channel.length - read, this.buffer.length - this.offset);
      this.buffer.set(channel.subarray(read, read + length), this.offset);
      this.offset += length;
      read += length;
      if (this.offset === this.buffer.length) this.sendSamples();
    }
    return true;
  }
}

registerProcessor("microphone-capture", MicrophoneCapture);
