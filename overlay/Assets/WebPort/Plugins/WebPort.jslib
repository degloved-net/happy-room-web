mergeInto(LibraryManager.library, {
	$saves: {
		busy: false,
		again: false,
		store: function () {
			if (saves.busy) { saves.again = true; return; }
			saves.busy = true;
			setTimeout(function () {
				saves.again = false;
				FS.syncfs(false, function (error) {
					var changed = error && error.errno;
					saves.busy = false;
					if (error && !changed) console.error('could not store saves:', error);
					if (changed || saves.again) saves.store();
				});
			});
		}
	},

	SyncFiles__deps: ['$saves', '$FS'],
	SyncFiles: function () { saves.store(); },

	$mixer__deps: ['$WEBAudio', '$jsAudioCreateChannel'],
	$mixer__postset: 'mixer.patch();',
	$mixer: {
		OPEN: 22000,
		UNDERWATER: 1374,
		FADE: 0.05,
		SLOWEST_MEDIA: 0.0625,
		selected: '',
		channels: null,
		context: null,
		filters: null,
		pitches: { Music: 1, Sound: 1, Direct: 1 },
		cutoff: 22000,

		patch: function () {
			mixer.channels = new Set();
			var create = jsAudioCreateChannel;
			jsAudioCreateChannel = function (callback, userData) {
				var channel = create(callback, userData);
				var setupPanning = channel.setupPanning, play = channel.playSoundClip, setPitch = channel.setPitch, release = channel.release;
				var pitch = 1;
				mixer.channels.add(channel);
				channel.bus = 'Sound';
				channel.held = null;

				channel.connect = function () {
					if (!this.source) return;
					this.gain.disconnect();
					var output = mixer.output(this.bus);
					if (!this.held) this.gain.connect(output);
				};
				channel.setupPanning = function () {
					setupPanning.call(this);
					this.connect();
				};
				channel.updatePitch = function () {
					var total = Math.max(0.01, pitch * mixer.pitches[this.bus]), media = this.source && this.source.mediaElement;
					if (media) {
						media.preservesPitch = false;
						media.muted = total < mixer.SLOWEST_MEDIA;
						total = Math.max(total, mixer.SLOWEST_MEDIA);
					}
					setPitch.call(this, total);
				};
				channel.setPitch = function (value) {
					if (!mixer.selected) pitch = value;
					else if (mixer.selected === this.bus) return;
					else {
						this.bus = mixer.selected;
						this.connect();
					}
					this.updatePitch();
				};
				channel.playSoundClip = function (clip, time, offset) {
					var waits = WEBAudio.audioContext.state === 'suspended' && clip.buffer && !this.loop;
					this.held = waits ? { clip: clip, offset: offset, since: performance.now() + 1000 * (time - WEBAudio.audioContext.currentTime) } : null;
					play.call(this, clip, time, offset);
					if (this.source) this.updatePitch();
				};
				channel.resumeHeld = function () {
					var held = this.held;
					this.held = null;
					if (!held || !this.source || this.source.isPausedMockNode) return;
					var elapsed = (performance.now() - held.since) / 1000 * this.source.playbackRate.value + held.offset;
					if (elapsed < held.clip.buffer.duration) {
						this.stop(0);
						play.call(this, held.clip, WEBAudio.audioContext.currentTime, Math.max(0, elapsed));
					} else if (this.source.onended) this.source.onended();
				};
				channel.release = function () {
					mixer.channels.delete(this);
					release.call(this);
				};
				return channel;
			};
		},

		output: function (bus) {
			var context = WEBAudio.audioContext;
			if (mixer.context !== context) {
				mixer.context = context;
				mixer.filters = [0.5411961, 1.3065630].map(function (q) {
					var filter = context.createBiquadFilter();
					filter.type = 'lowpass';
					filter.frequency.value = mixer.cutoff;
					filter.Q.value = 20 * Math.log10(q);
					return filter;
				});
				mixer.filters[0].connect(mixer.filters[1]);
				mixer.filters[1].connect(context.destination);
				context.addEventListener('statechange', function () {
					if (context.state === 'running') Array.from(mixer.channels).forEach(function (channel) { channel.resumeHeld(); });
				});
			}
			return bus === 'Direct' ? context.destination : mixer.filters[0];
		}
	},

	SelectMixerBus__deps: ['$mixer'],
	SelectMixerBus: function (bus) { mixer.selected = UTF8ToString(bus); },

	SetMixerPitch__deps: ['$mixer'],
	SetMixerPitch: function (bus, pitch) {
		bus = UTF8ToString(bus);
		mixer.pitches[bus] = pitch;
		mixer.channels.forEach(function (channel) { if (channel.bus === bus) channel.updatePitch(); });
	},

	SetMixerUnderwater__deps: ['$mixer'],
	SetMixerUnderwater: function (underwater) {
		mixer.cutoff = underwater ? mixer.UNDERWATER : mixer.OPEN;
		if (!mixer.context) return;
		var now = mixer.context.currentTime;
		mixer.filters.forEach(function (filter) {
			filter.frequency.cancelScheduledValues(now);
			filter.frequency.setValueAtTime(filter.frequency.value, now);
			filter.frequency.linearRampToValueAtTime(mixer.cutoff, now + mixer.FADE);
		});
	}
});
