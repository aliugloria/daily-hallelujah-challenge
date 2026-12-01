/* global AudioWorkletProcessor, registerProcessor */

class MicrophoneCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(4096);
    this.offset = 0;
    this.port.onmessage = () => {
      this.sendSamples();
      this.port.postMessage("flushed");
    };
  }

  sendSamples() {
    if (this.offset === 0) return;
    const samples = this.buffer.subarray(0, this.offset);
    this.port.postMessage(samples, [samples.buffer]);
    this.buffer = new Float32Array(4096);
    this.offset = 0;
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
