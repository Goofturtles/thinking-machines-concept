// The lab keeps the visitor's time.
// From the clock on their device this works out how high the sun stands for them right now, and from that the
// light in the room: a white sun and a bright sky at midday, a low orange sun in the evening, blue dusk, and at
// night a dark room lit by the three tubes and a little moonlight. Nothing switches: the height of the sun moves
// smoothly, and every colour here is read off that one number.
//
// Nobody is asked where they are. The time zone of the device gives a rough longitude (so that "noon" is when the
// sun is highest for them, daylight saving or not) and which half of the world they are in; the latitude is a guess.
// Sunrise and sunset come out right to within about half an hour for most people, which is all a mood needs.

const RAD = Math.PI / 180;

/** Rough position on Earth from the device's time zone: degrees east, degrees north. (Asked every frame, worked out once a year.) */
let where = null;
function whereabouts(date) {
  const year = date.getFullYear();
  if (where && where.year === year) return where;
  const january = new Date(year, 0, 1).getTimezoneOffset(), july = new Date(year, 6, 1).getTimezoneOffset();
  const winter = Math.max(january, july);                       // minutes behind Greenwich without daylight saving
  let zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* the offsets alone will do */ }
  const south = january < july ||
    /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Fiji|Tongatapu|Apia|Chatham|Noumea|Port_Moresby)|^Africa\/(Johannesburg|Maputo|Harare|Lusaka|Windhoek|Gaborone|Maseru|Mbabane|Luanda|Lubumbashi|Blantyre)|^America\/(Sao_Paulo|Argentina|Buenos_Aires|Santiago|Montevideo|Asuncion|La_Paz|Lima)|^Indian\/(Mauritius|Reunion|Antananarivo)/.test(zone);
  const tropics = /^Asia\/(Singapore|Kolkata|Calcutta|Bangkok|Jakarta|Manila|Ho_Chi_Minh|Saigon|Kuala_Lumpur|Dhaka|Colombo|Yangon)|^Africa\/(Lagos|Nairobi|Accra|Abidjan|Kinshasa|Addis_Ababa|Dar_es_Salaam|Kampala)|^America\/(Bogota|Lima|Caracas|Panama|Guayaquil|Mexico_City|Costa_Rica|Manaus|Belem|Fortaleza|Recife|Bahia)|^Pacific\/(Honolulu|Guam)/.test(zone);
  return (where = { year, east: -winter / 4, north: (south ? -1 : 1) * (tropics ? 12 : 38) });
}

/** How high the sun stands at `date` for this device, in degrees above the horizon (negative = below). */
export function sunElevation(date) {
  const { east, north } = whereabouts(date);
  const day = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
  const tilt = -23.44 * Math.cos(2 * Math.PI * (day + 10) / 365) * RAD;                          // the sun's declination
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600 + east / 15;   // local solar time
  const turn = (hours - 12) * 15 * RAD;
  const lat = north * RAD;
  return Math.asin(Math.sin(lat) * Math.sin(tilt) + Math.cos(lat) * Math.cos(tilt) * Math.cos(turn)) / RAD;
}

// What the light is like with the sun at each height. `sky` multiplies the baked light of the sky and the room,
// `sun` the baked sunlight (below the horizon what little is left is the moon's).
const KEYS = [
  // height   sky                      sun
  [-18, [0.042, 0.058, 0.110], [0.056, 0.072, 0.110]],
  [-12, [0.052, 0.072, 0.130], [0.042, 0.054, 0.084]],
  [-6,  [0.130, 0.170, 0.300], [0.008, 0.010, 0.016]],
  [-2,  [0.340, 0.330, 0.430], [0.010, 0.006, 0.004]],
  [0.5, [0.520, 0.440, 0.440], [0.300, 0.130, 0.050]],
  [3,   [0.700, 0.620, 0.570], [0.720, 0.380, 0.170]],
  [7,   [0.850, 0.800, 0.760], [0.950, 0.660, 0.400]],
  [14,  [0.950, 0.940, 0.920], [1.000, 0.860, 0.680]],
  [25,  [1.000, 1.000, 1.000], [1.000, 0.970, 0.900]],
  [40,  [1.000, 1.000, 1.000], [1.000, 1.000, 1.000]],
];
export const LOWEST = KEYS[0][0], HIGHEST = KEYS[KEYS.length - 1][0];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/** The light with the sun `height` degrees above the horizon. */
export function lookAt(height) {
  const h = Math.min(HIGHEST, Math.max(LOWEST, height));
  let i = 1;
  while (i < KEYS.length - 1 && KEYS[i][0] < h) i++;
  const a = KEYS[i - 1], b = KEYS[i], t = (h - a[0]) / (b[0] - a[0]);
  const sky = a[1].map((v, k) => mix(v, b[1][k], t)), sunlight = a[2].map((v, k) => mix(v, b[2][k], t));
  const day = smooth(-6, 6, h);                                  // 0 at night, 1 by day
  return {
    height: h, day, sky, sun: sunlight,
    envDay: sky.map((v, k) => 0.62 * v + 0.38 * sunlight[k]),    // the daytime room as the lacquer reflects it
    envDark: 1 - smooth(-8, 3, h),                              // the night-time room
    tube: mix(1.28, 1.55, day),                                 // how bright the tubes are run
    glow: mix(4.4, 1.0, day),                                   // how strongly their light shows on the room, as eyes and cameras adapt to the dark
    bloomAt: mix(1.16, 1.5, day), bloom: mix(0.62, 0.5, day),      // at night the white pages are just short of blooming, so their type stays black
  };
}

const two = n => String(n).padStart(2, '0');

export class Sky {
  /** `fixed` = minutes after midnight to hold the clock at (asked for with ?t=HH:MM), or null to run on real time. */
  constructor({ fixed = null } = {}) {
    this.fixed = fixed;
    this.offset = 0;              // hours the time knob has added
    this.shown = null;            // the height of the sun being shown, easing toward the real one
  }

  /** The moment the room is lit for. */
  date() {
    const d = new Date();
    if (this.fixed !== null) d.setHours(0, this.fixed, 0, 0);
    return new Date(d.getTime() + this.offset * 36e5);
  }

  target() { return Math.min(HIGHEST, Math.max(LOWEST, sunElevation(this.date()))); }

  /** Jump the shown height (the opening starts the day from the horizon). */
  start(height) { this.shown = height; }

  /** Move the shown height on by `dt` seconds toward where the sun really is; returns the light. */
  step(dt, rate = 1.15) {
    const goal = this.target();
    if (this.shown === null) this.shown = goal;
    this.shown += (goal - this.shown) * (1 - Math.exp(-dt * rate));
    if (Math.abs(goal - this.shown) < 0.02) this.shown = goal;
    return lookAt(this.shown);
  }

  /** "15:20" */
  clock() { const d = this.date(); return two(d.getHours()) + ':' + two(d.getMinutes()); }

  /** A word for the hour: night, first light, sunrise, morning, midday, afternoon, golden hour, dusk */
  word() {
    const d = this.date(), h = sunElevation(d), early = d.getHours() < 12;
    if (h < -6) return 'night';
    if (h < 0) return early ? 'first light' : 'dusk';
    if (h < 8) return early ? 'sunrise' : 'golden hour';
    return d.getHours() < 11 ? 'morning' : d.getHours() < 14 ? 'midday' : 'afternoon';
  }
}
