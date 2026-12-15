export function createStereoMeter(element) {
  const levels = [0, 0];
  let context, channels, frame, previousFrame, external;

  async function enable() {
    if (!channels) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      try {
        context = new AudioContext();
        const source = context.createMediaElementSource(element);
        source.connect(context.destination);

        // Upmix mono the same way the speakers do so both sides show the mono signal.
        const stereo = context.createGain();
        stereo.channelCount = 2;
        stereo.channelCountMode = 'explicit';
        stereo.channelInterpretation = 'speakers';
        const splitter = context.createChannelSplitter(2);
        source.connect(stereo).connect(splitter);
        const silent = context.createGain();
        silent.gain.value = 0;
        silent.connect(context.destination);
        channels = levels.map((_, index) => {
          const analyser = context.createAnalyser();
          analyser.fftSize = 1024;
          splitter.connect(analyser, index);
          analyser.connect(silent);
          return {analyser, samples:new Float32Array(analyser.fftSize)};
        });
      } catch {
        return false;
      }
    }
    if (context.state === 'running') return true;
    const resuming = context.resume().then(()=>context.state === 'running',()=>false);
    // Some browsers leave resume pending when playback activation is unavailable.
    let timeout;
    try {
      return await Promise.race([resuming,new Promise(resolve=>{ timeout = setTimeout(()=>resolve(false),700); })]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function render() {
    const status = document.querySelector('.console-level-status');
    if (status) {
      const text = !external || external.unavailable ? '레벨 신호 연결 불가' : '';
      if (status.textContent !== text) status.textContent = text;
      status.hidden = !text;
    }
    document.querySelectorAll('.radio-console [data-channel]').forEach(node=>{
      const level = levels[node.dataset.channel === 'L' ? 0 : 1];
      node.style.setProperty('--needle', `${-54 + 108 * level}deg`);
      node.style.setProperty('--lights', Math.round(level * 12));
    });
  }

  function sample(now) {
    const elapsed = previousFrame ? Math.min(100, now - previousFrame) : 16;
    previousFrame = now;
    const measurements = external ? external.read() : channels.map(({analyser,samples})=>{
      if (context.state !== 'running') return -Infinity;
      analyser.getFloatTimeDomainData(samples);
      const squares = samples.reduce((total,value)=>total + value * value,0);
      return 10 * Math.log10(squares / samples.length);
    });
    levels.forEach((_,index)=>{
      const db = measurements?.[index] ?? -Infinity;
      const target = Math.max(0,Math.min(1,(db + 55) / 52));
      const response = target > levels[index] ? 45 : 230;
      levels[index] += (target - levels[index]) * (1 - Math.exp(-elapsed / response));
    });
    render();
    frame = requestAnimationFrame(sample);
  }

  return {
    enable,
    start(reader) {
      external = reader;
      if ((channels || external) && !frame) frame = requestAnimationFrame(sample);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = previousFrame = undefined;
      levels.fill(0);
      render();
      external = undefined;
    }
  };
}
