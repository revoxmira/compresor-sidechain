// Compresor sidechain: entrada 0 = señal a comprimir, entrada 1 = llave.
class SidechainCompressor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'threshold', defaultValue: -32, minValue: -60, maxValue: 0 },
      { name: 'ratio',     defaultValue: 8,   minValue: 1,   maxValue: 20 },
      { name: 'attack',    defaultValue: 5,   minValue: 0.1, maxValue: 1000 },
      { name: 'release',   defaultValue: 240, minValue: 5,   maxValue: 3000 },
      { name: 'knee',      defaultValue: 6,   minValue: 0,   maxValue: 40 },
      { name: 'gain',      defaultValue: 0,   minValue: -24, maxValue: 24 },
      { name: 'mix',       defaultValue: 1,   minValue: 0,   maxValue: 1 },
      { name: 'sidechain', defaultValue: 1,   minValue: 0,   maxValue: 1 },
      { name: 'bypass',    defaultValue: 0,   minValue: 0,   maxValue: 1 }
    ];
  }
  constructor() {
    super();
    this.env = 0; this.count = 0; this.keyPeak = 0; this.outPeak = 0; this.gr = 0;
  }
  process(inputs, outputs, params) {
    const main = inputs[0], keyIn = inputs[1], out = outputs[0];
    if (!out.length) return true;
    const frames = out[0].length;
    const at = (arr, i) => (arr.length > 1 ? arr[i] : arr[0]);
    for (let i = 0; i < frames; i++) {
      const useKey = at(params.sidechain, i) > 0.5 && keyIn && keyIn.length;
      const src = useKey ? keyIn : main;
      let peak = 0;
      if (src) for (let c = 0; c < src.length; c++) {
        const v = Math.abs(src[c][i] || 0);
        if (v > peak) peak = v;
      }
      const atk = Math.exp(-1 / (Math.max(0.1, at(params.attack, i)) / 1000 * sampleRate));
      const rel = Math.exp(-1 / (Math.max(5, at(params.release, i)) / 1000 * sampleRate));
      const coeff = peak > this.env ? atk : rel;
      this.env = coeff * this.env + (1 - coeff) * peak;
      const levelDb = 20 * Math.log10(this.env + 1e-9);
      const thr = at(params.threshold, i);
      const ratio = Math.max(1, at(params.ratio, i));
      const knee = at(params.knee, i);
      const over = levelDb - thr;
      let gr = 0;
      if (knee > 0 && 2 * Math.abs(over) <= knee)
        gr = (1 / ratio - 1) * Math.pow(over + knee / 2, 2) / (2 * knee);
      else if (over > 0)
        gr = (1 / ratio - 1) * over;
      this.gr = gr;
      const wet = Math.pow(10, (gr + at(params.gain, i)) / 20);
      const mix = at(params.mix, i);
      const bypass = at(params.bypass, i) > 0.5;
      for (let c = 0; c < out.length; c++) {
        const dry = main && main.length ? (main[Math.min(c, main.length - 1)][i] || 0) : 0;
        const v = bypass ? dry : dry * (1 - mix) + dry * wet * mix;
        out[c][i] = v;
        const av = Math.abs(v);
        if (av > this.outPeak) this.outPeak = av;
      }
      if (peak > this.keyPeak) this.keyPeak = peak;
    }
    this.count += frames;
    if (this.count >= 1024) {
      this.port.postMessage({ key: this.keyPeak, gr: this.gr, out: this.outPeak });
      this.count = 0; this.keyPeak = 0; this.outPeak = 0;
    }
    return true;
  }
}
registerProcessor('sidechain-compressor', SidechainCompressor);
