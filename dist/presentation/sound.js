export class Sound {
    on;
    volume;
    ctx;
    master;
    noise;
    rain;
    insects;
    active = false;
    constructor(on, volume = 1) {
        this.on = on;
        this.volume = volume;
    }
    /** Create the audio graph inside a user gesture (iOS requires it). */
    unlock() {
        if (this.ctx || typeof AudioContext === 'undefined')
            return;
        const ctx = this.ctx = new AudioContext(), master = this.master = ctx.createGain();
        master.gain.value = this.on ? this.volume : 0;
        master.connect(ctx.destination);
        const n = this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = n.getChannelData(0);
        for (let i = 0; i < d.length; i++)
            d[i] = Math.random() * 2 - 1; // visual-only randomness, never the game RNG
        // Rain bed: looped noise through a low-pass, silent until it rains.
        const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        src.buffer = n;
        src.loop = true;
        filter.type = 'lowpass';
        gain.gain.value = 0;
        src.connect(filter).connect(gain).connect(master);
        src.start();
        this.rain = { gain, filter };
        // Night insects: a high tone pulsed by a fast LFO.
        const tone = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain(), am = ctx.createGain(), out = ctx.createGain();
        tone.frequency.value = 4300;
        lfo.frequency.value = 28;
        depth.gain.value = .5;
        am.gain.value = .5;
        out.gain.value = 0;
        lfo.connect(depth).connect(am.gain);
        tone.connect(am).connect(out).connect(master);
        tone.start();
        lfo.start();
        this.insects = out;
        this.setActive(this.active);
    }
    setOn(on, volume = this.volume) {
        this.on = on;
        this.volume = volume;
        if (this.master)
            this.master.gain.value = on ? volume : 0;
    }
    /** Game running (not paused, in a menu or in the background): audio plays only then. */
    setActive(active) {
        this.active = active;
        if (!this.ctx)
            return;
        if (active && this.ctx.state === 'suspended')
            void this.ctx.resume();
        if (!active && this.ctx.state === 'running')
            void this.ctx.suspend();
    }
    /** Ambient beds: rain 0 none, 1 rain, 2 storm; insects at night. */
    ambient(rain, night) {
        if (!this.ctx || !this.rain || !this.insects)
            return;
        const t = this.ctx.currentTime;
        this.rain.gain.gain.setTargetAtTime([0, .09, .2][rain], t, .8);
        this.rain.filter.frequency.setTargetAtTime(rain === 2 ? 900 : 1800, t, .8);
        this.insects.gain.setTargetAtTime(night && rain < 2 ? .012 : 0, t, 1.5);
    }
    /** One footstep; in water it splashes. */
    step(wet) {
        this.burst(wet ? 2200 : 700, wet ? .14 : .05, wet ? .07 : .05, 0);
    }
    /** A sound from the world: `pan` -1..1 left/right, `near` 0..1 loudness from distance. */
    cue(kind, pan, near) {
        const ctx = this.ctx, master = this.master;
        if (!ctx || !master || near <= 0)
            return;
        const t = ctx.currentTime, p = ctx.createStereoPanner(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        lp.type = 'lowpass';
        lp.connect(g).connect(p).connect(master);
        const voice = (type, f0, f1, at, len, peak) => {
            const o = ctx.createOscillator(), e = ctx.createGain();
            o.type = type;
            o.frequency.setValueAtTime(f0, t + at);
            o.frequency.exponentialRampToValueAtTime(f1, t + at + len);
            e.gain.setValueAtTime(0, t + at);
            e.gain.linearRampToValueAtTime(peak, t + at + .03);
            e.gain.exponentialRampToValueAtTime(.001, t + at + len);
            o.connect(e).connect(lp);
            o.start(t + at);
            o.stop(t + at + len + .05);
        };
        if (kind === 'boar') { // two low grunts
            lp.frequency.value = 500;
            g.gain.value = .5 * near;
            voice('sawtooth', 95, 60, 0, .22, .6);
            voice('sawtooth', 90, 55, .3, .2, .5);
        }
        else if (kind === 'charge') { // fast grunts and a squeal
            lp.frequency.value = 1400;
            g.gain.value = .6 * near;
            for (let i = 0; i < 3; i++)
                voice('sawtooth', 130, 80, i * .14, .12, .6);
            voice('square', 900, 420, .42, .25, .25);
        }
        else if (kind === 'rotor') { // distant rotor thumps
            lp.frequency.value = 300;
            g.gain.value = .5 * near;
            for (let i = 0; i < 8; i++)
                voice('square', 70, 50, i * .11, .08, .5);
        }
        else if (kind === 'mosquito') { // a thin whine that wavers
            lp.frequency.value = 4000;
            g.gain.value = .12 * near;
            voice('sawtooth', 620, 560, 0, .5, .5);
            voice('sawtooth', 580, 640, .5, .5, .4);
        }
        else { // a long falling human groan
            lp.frequency.value = 700;
            g.gain.value = .45 * near;
            voice('triangle', 230, 160, 0, 1.3, .7);
        }
    }
    /** Short one-shots: work at hand, a crackle by the fire, getting hurt, a button tap. */
    fx(kind) {
        const ctx = this.ctx;
        if (!ctx)
            return;
        if (kind === 'rustle') {
            this.burst(3200, .3, .06, 0);
            this.burst(2400, .25, .04, 0, .12);
        }
        else if (kind === 'knock') {
            this.burst(260, .07, .18, 0);
            this.burst(240, .07, .15, 0, .22);
        }
        else if (kind === 'splash')
            this.burst(1800, .35, .1, 0);
        else if (kind === 'crackle')
            this.burst(2500 + Math.random() * 2500, .02, .05 + Math.random() * .05, Math.random() * .4 - .2);
        else if (kind === 'tap')
            this.burst(1500, .025, .05, 0);
        else if (kind === 'thunder') {
            this.burst(120, 1.8, .5, 0);
            this.burst(80, 2.4, .35, 0, .3);
        }
        else
            this.tone(kind === 'gulp' ? 320 : 150, kind === 'gulp' ? 190 : 70, kind === 'gulp' ? .12 : .35, kind === 'gulp' ? .12 : .3, kind === 'gulp' ? 'sine' : 'square');
        if (kind === 'hurt')
            this.burst(180, .12, .25, 0);
    }
    tone(f0, f1, len, peak, type) {
        const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), e = ctx.createGain(), lp = ctx.createBiquadFilter();
        o.type = type;
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f1, t + len);
        e.gain.setValueAtTime(peak, t);
        e.gain.exponentialRampToValueAtTime(.001, t + len);
        o.connect(lp).connect(e).connect(this.master);
        o.start(t);
        o.stop(t + len + .02);
    }
    burst(freq, len, peak, pan, delay = 0) {
        const ctx = this.ctx, master = this.master;
        if (!ctx || !master || !this.noise)
            return;
        const t = ctx.currentTime + delay, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), e = ctx.createGain(), p = ctx.createStereoPanner();
        src.buffer = this.noise;
        src.loop = true;
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        p.pan.value = pan;
        e.gain.setValueAtTime(peak, t);
        e.gain.exponentialRampToValueAtTime(.001, t + len);
        src.connect(bp).connect(e).connect(p).connect(master);
        src.start(t, Math.random());
        src.stop(t + len + .02);
    }
}
