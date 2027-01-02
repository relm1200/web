/* Reads the genre tag from an audio file, entirely on this device. Nothing is sent anywhere.
   Understands ID3v2 / ID3v1 (MP3), FLAC and Ogg (Vorbis, Opus) comments, MP4/M4A (©gen, gnre)
   and WAV (LIST/INFO IGNR). Reads at most the first 512 KB and the last 128 bytes of a file.
   Exposes window.readGenreTag(blob) -> Promise<string> ('' when there's no genre) and
   window.normalizeGenre(text). */
'use strict';
(() => {
  const ID3V1 = ['Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal',
    'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial',
    'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk',
    'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise',
    'Alternative Rock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic',
    'Darkwave', 'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
    'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychedelic', 'Rave', 'Showtunes',
    'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock'];
  // Spellings that mean the same genre, so they land in one group
  const ALIASES = {
    hiphop: 'Hip-Hop', rnb: 'R&B', randb: 'R&B', rhythmandblues: 'R&B', rb: 'R&B',
    electronica: 'Electronic', electro: 'Electronic', lofi: 'Lo-Fi', lofihiphop: 'Lo-Fi',
    alternrock: 'Alternative Rock', altrock: 'Alternative Rock', alternativerock: 'Alternative Rock', alt: 'Alternative',
    rocknroll: 'Rock & Roll', rockandroll: 'Rock & Roll', ost: 'Soundtrack', score: 'Soundtrack', filmscore: 'Soundtrack',
    gamemusic: 'Video Game', videogame: 'Video Game', videogamemusic: 'Video Game', vgm: 'Video Game', game: 'Video Game',
    triphop: 'Trip-Hop', drumandbass: 'Drum & Bass', drumnbass: 'Drum & Bass', dnb: 'Drum & Bass',
    kpop: 'K-Pop', jpop: 'J-Pop', edm: 'EDM', rap: 'Rap', country: 'Country', classical: 'Classical',
    other: '', unknown: '', genre: '', none: '', misc: '',
  };
  const SMALL = new Set(['and', 'of', 'the', 'n']);
  function normalizeGenre(raw) {
    let g = String(raw || '').replace(/\0/g, ' ').trim();
    if (!g) return '';
    const num = /^\(?(\d{1,3})\)?$/.exec(g) || /^\((\d{1,3})\)/.exec(g); // "(17)" or "17" or "(17)Rock"
    if (num && !/^\(\d+\)\D/.test(g)) g = ID3V1[Number(num[1])] || '';
    else g = g.replace(/^\(\d{1,3}\)/, '');
    g = g.split(/\s*[;/\\|,]\s*/)[0].trim(); // first of several
    if (!g || g.length > 40) return '';
    const key = g.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key in ALIASES) return ALIASES[key];
    const known = ID3V1.find((x) => x.toLowerCase().replace(/[^a-z0-9]/g, '') === key);
    if (known) return known === 'Game' ? 'Video Game' : known;
    // Title Case, keeping short joining words lower case and acronyms as written
    return g.split(/\s+/).map((w, i) => (w === w.toUpperCase() && w.length <= 4 ? w
      : (i && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))).join(' ');
  }

  const latin1 = (b, s, e) => { let o = ''; for (let i = s; i < e; i++) o += String.fromCharCode(b[i]); return o; };
  const utf8 = (b, s, e) => new TextDecoder('utf-8').decode(b.subarray(s, e));
  const find = (b, sig, from = 0, to = b.length) => {
    outer: for (let i = from; i <= to - sig.length; i++) { for (let j = 0; j < sig.length; j++) if (b[i + j] !== sig[j]) continue outer; return i; }
    return -1;
  };
  const bytes = (s) => [...s].map((c) => c.charCodeAt(0));

  function id3v2(b) {
    if (latin1(b, 0, 3) !== 'ID3') return '';
    const ver = b[3];
    const synch = (i) => ((b[i] & 127) << 21) | ((b[i + 1] & 127) << 14) | ((b[i + 2] & 127) << 7) | (b[i + 3] & 127);
    const end = Math.min(b.length, 10 + synch(6));
    let p = 10;
    if (b[5] & 0x40 && ver >= 3) p += ver === 4 ? synch(10) : (((b[10] << 24) | (b[11] << 16) | (b[12] << 8) | b[13]) >>> 0) + 4; // extended header
    const idLen = ver === 2 ? 3 : 4; const hdr = ver === 2 ? 6 : 10;
    while (p + hdr <= end) {
      const id = latin1(b, p, p + idLen);
      if (!/^[A-Z0-9]+$/.test(id)) break;
      const size = ver === 2 ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5]
        : ver === 4 ? synch(p + 4) : (((b[p + 4] << 24) | (b[p + 5] << 16) | (b[p + 6] << 8) | b[p + 7]) >>> 0);
      const s = p + hdr; const e = Math.min(end, s + size);
      if (size <= 0 || s >= end) break;
      if (id === 'TCON' || id === 'TCO') {
        const enc = b[s];
        let text;
        if (enc === 1 || enc === 2) {
          let q = s + 1; let le = enc === 1 ? true : false;
          if (enc === 1 && b[q] === 0xfe && b[q + 1] === 0xff) { le = false; q += 2; } else if (enc === 1 && b[q] === 0xff && b[q + 1] === 0xfe) { le = true; q += 2; }
          text = new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(b.subarray(q, e - ((e - q) % 2)));
        } else text = enc === 3 ? utf8(b, s + 1, e) : latin1(b, s + 1, e);
        return normalizeGenre(text);
      }
      p = e;
    }
    return '';
  }
  function vorbisComments(b, p) { // p = start of vendor length
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (p + 8 > b.length) return '';
    p += 4 + dv.getUint32(p, true);
    if (p + 4 > b.length) return '';
    let n = Math.min(dv.getUint32(p, true), 500); p += 4;
    while (n-- > 0 && p + 4 <= b.length) {
      const len = dv.getUint32(p, true); p += 4;
      if (p + len > b.length) break;
      const c = utf8(b, p, p + len); p += len;
      const eq = c.indexOf('=');
      if (eq > 0 && c.slice(0, eq).toUpperCase() === 'GENRE') return normalizeGenre(c.slice(eq + 1));
    }
    return '';
  }
  function flac(b) {
    if (latin1(b, 0, 4) !== 'fLaC') return '';
    let p = 4;
    while (p + 4 <= b.length) {
      const last = b[p] & 0x80; const type = b[p] & 0x7f;
      const len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
      if (type === 4) return vorbisComments(b, p + 4);
      if (last) break;
      p += 4 + len;
    }
    return '';
  }
  function ogg(b) {
    if (latin1(b, 0, 4) !== 'OggS') return '';
    let i = find(b, [3, ...bytes('vorbis')], 0, Math.min(b.length, 65536));
    if (i >= 0) return vorbisComments(b, i + 7);
    i = find(b, bytes('OpusTags'), 0, Math.min(b.length, 65536));
    return i >= 0 ? vorbisComments(b, i + 8) : '';
  }
  function mp4(b) {
    if (latin1(b, 4, 8) !== 'ftyp') return '';
    let i = find(b, [0xa9, ...bytes('gen')]);
    if (i >= 0) {
      const d = find(b, bytes('data'), i, Math.min(b.length, i + 32));
      if (d >= 4) {
        const size = ((b[d - 4] << 24) | (b[d - 3] << 16) | (b[d - 2] << 8) | b[d - 1]) >>> 0;
        return normalizeGenre(utf8(b, d + 12, Math.min(b.length, d - 4 + size)));
      }
    }
    i = find(b, bytes('gnre'));
    if (i >= 0) {
      const d = find(b, bytes('data'), i, Math.min(b.length, i + 32));
      if (d >= 0 && d + 14 <= b.length) { const n = (b[d + 12] << 8) | b[d + 13]; return n > 0 ? normalizeGenre(ID3V1[n - 1] || '') : ''; }
    }
    return '';
  }
  function wav(b) {
    if (latin1(b, 0, 4) !== 'RIFF' || latin1(b, 8, 12) !== 'WAVE') return '';
    const i = find(b, bytes('IGNR'));
    if (i < 0 || i + 8 > b.length) return '';
    const len = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
    return normalizeGenre(latin1(b, i + 8, Math.min(b.length, i + 8 + len)));
  }

  async function readGenreTag(blob) {
    if (!blob || !blob.slice) return '';
    try {
      const head = new Uint8Array(await blob.slice(0, 512 * 1024).arrayBuffer());
      let g = id3v2(head) || flac(head) || ogg(head) || mp4(head) || wav(head);
      if (!g && blob.size >= 128) {
        const tail = new Uint8Array(await blob.slice(blob.size - 128).arrayBuffer());
        if (latin1(tail, 0, 3) === 'TAG' && tail[127] < ID3V1.length) g = normalizeGenre(ID3V1[tail[127]]);
      }
      return g || '';
    } catch { return ''; }
  }
  // A folder named after a genre ("Music/Jazz/...") counts as that genre. Only well-known names.
  function knownGenre(name) {
    const key = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key) return '';
    if (key in ALIASES) return ALIASES[key];
    const k = ID3V1.find((x) => x.toLowerCase().replace(/[^a-z0-9]/g, '') === key);
    return k && !['Other', 'Pranks', 'Sound Clip', 'Trailer', 'Cult', 'Space', 'Dream', 'Retro', 'Acid', 'Bass', 'Noise'].includes(k) ? (k === 'Game' ? 'Video Game' : k) : '';
  }
  window.knownGenre = knownGenre;
  window.readGenreTag = readGenreTag;
  window.normalizeGenre = normalizeGenre;
})();
