// Sound effects for songs as they play (Player → ✨). The phone applies them (utils/playerExtras.js):
//   rate:   speed multiplier (on top of the listener's speed)
//   pitch:  true = the pitch moves with the speed (that's what makes "slowed" sound slowed)
//   reverb: Android's preset reverb, 1 small room … 5 large hall, 6 plate (0 = none)
export const SOUND_EFFECTS = [
  { key: 'none', label: 'Off', icon: 'close-circle-outline', hint: 'Songs as they are' },
  { key: 'slowedReverb', label: 'Slowed + reverb', icon: 'moon-outline', rate: 0.85, pitch: true, reverb: 5, reverbLevel: 0.8, hint: 'Slower, deeper, with a big room sound' },
  { key: 'slowed', label: 'Slowed', icon: 'hourglass-outline', rate: 0.85, pitch: true, hint: 'Slower and deeper' },
  { key: 'sped', label: 'Sped up', icon: 'flash-outline', rate: 1.2, pitch: true, hint: 'Faster and higher' },
  { key: 'hall', label: 'Concert hall', icon: 'business-outline', reverb: 5, reverbLevel: 0.7, hint: 'Reverb like a big hall' },
  { key: 'room', label: 'Small room', icon: 'home-outline', reverb: 1, reverbLevel: 0.7, hint: 'A little reverb' },
  { key: 'plate', label: 'Studio plate', icon: 'disc-outline', reverb: 6, reverbLevel: 0.6, hint: 'Bright studio reverb' },
];

export const effectOf = (key) => SOUND_EFFECTS.find((e) => e.key === key) || SOUND_EFFECTS[0];
