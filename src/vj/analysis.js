// 以頻率劃分頻帶，讓不同輸出取樣率使用相同的邊界。能量為 0–1 的顯示尺度。
export function spectrumReader(analyser) {
  const bins = new Float32Array(analyser.frequencyBinCount)
  const pcm = new Float32Array(analyser.fftSize)
  const binSize = analyser.context.sampleRate / analyser.fftSize
  const last = { low: 0, mid: 0, high: 0, rms: 0 }
  function power(from, to) {
    let sum = 0
    for (let i = Math.ceil(from / binSize); i * binSize < to && i < bins.length; i++) {
      sum += 10 ** (bins[i] / 10)
    }
    return Math.sqrt(sum)
  }
  return () => {
    analyser.getFloatFrequencyData(bins)
    analyser.getFloatTimeDomainData(pcm)
    let total = 0
    for (const v of pcm) total += v*v
    const energy = {
      low: power(30, 165) * 15, mid: power(165, 2200) * 27,
      high: power(2200, 14000) * 95, rms: Math.sqrt(total / pcm.length) * 9,
    }
    for (const k in last) last[k] += (Math.min(1, energy[k]) - last[k]) * (energy[k] > last[k] ? .76 : .19)
    return last
  }
}
