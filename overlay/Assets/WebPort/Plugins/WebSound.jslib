mergeInto(LibraryManager.library, {
	$silence__postset: 'if (Module.lite) window.AudioContext = silence.Context;',
	$silence: {
		nothing: function () { },

		setting: function () {
			var nothing = silence.nothing;
			return { value: 1, cancelScheduledValues: nothing, setValueAtTime: nothing, linearRampToValueAtTime: nothing };
		},

		node: function () {
			var nothing = silence.nothing, setting = silence.setting;
			return { gain: setting(), frequency: setting(), Q: setting(), connect: nothing, disconnect: nothing, setPosition: nothing };
		},

		source: function (context) {
			var source = silence.node(), rate = 1, loop = false, position = 0, since = null, timer = 0;
			function end() {
				since = null;
				if (source.onended) source.onended();
			}
			function wait() {
				var now = context.currentTime;
				if (since === null) return;
				if (now > since) {
					position += (now - since) * rate;
					since = now;
				}
				clearTimeout(timer);
				if (!loop && rate > 0) timer = setTimeout(end, 1000 * (since - now + Math.max(0, source.buffer.duration - position) / rate));
			}
			Object.defineProperty(source, 'loop', { get: function () { return loop; }, set: function (value) { wait(); loop = value; wait(); } });
			source.playbackRate = { get value() { return rate; }, set value(value) { wait(); rate = value; wait(); } };
			source.start = function (when, offset) {
				since = Math.max(when, context.currentTime);
				position = offset;
				wait();
			};
			source.stop = function (when) {
				clearTimeout(timer);
				timer = setTimeout(end, 1000 * Math.max(0, when - context.currentTime));
			};
			return source;
		},

		Context: function () {
			var context = this;
			this.state = 'running';
			this.sampleRate = 44100;
			this.listener = { setPosition: silence.nothing, setOrientation: silence.nothing };
			this.addEventListener = silence.nothing;
			this.createGain = this.createPanner = this.createBiquadFilter = silence.node;
			this.createBufferSource = function () { return silence.source(context); };
			this.decodeAudioData = function (data, done) {
				var seconds = new Float32Array(data, 0, 1)[0];
				done({ duration: seconds, length: Math.round(seconds * 44100), sampleRate: 44100, numberOfChannels: 1 });
			};
			Object.defineProperty(this, 'currentTime', { get: function () { return performance.now() / 1000; } });
		}
	}
});
