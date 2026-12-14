/* Hearth hero: an isometric "billing core" that opens into its five stages on hover.
   A vanilla port of the Syntra hero idea, re-themed for hostel billing. No dependencies.
   All markup below is built from constants in this file; nothing comes from user input. */
(function () {
  'use strict';

  var visual = document.getElementById('hxVisual');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Isometric geometry (shared 2:1 projection) ----------
  var IX = 0.866, IY = 0.5, CX = 500, CY = 500, FLAT = 0.57, RINGS = [400, 530];
  var BASE = { half: 168, radius: 40, top: 475, depth: 34 }, GAP = 9;
  var MID = { half: 151, radius: 36, top: BASE.top - GAP - 28, depth: 28 };
  var CAP = { half: 101, radius: 28, top: MID.top - 14, depth: 14 };
  var ORANGE = '#FF7A2F';
  var FM = { left: '0.866 0.5 0 1', right: '0.866 -0.5 0 1', top: '0.866 0.5 -0.866 0.5' };

  function r(n) { return Math.round(n * 100) / 100; }
  function ext(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
  function project(x, y, cy) { return [CX + (x - y) * IX, cy + (x + y) * IY]; }

  function footprint(half, radius) {
    var rad = Math.min(radius, half), c = half - rad, out = [], steps = 10;
    [[c, c, 0], [-c, c, 90], [-c, -c, 180], [c, -c, 270]].forEach(function (k) {
      for (var i = 0; i <= steps; i++) {
        var a = ((k[2] + (90 * i) / steps) * Math.PI) / 180;
        out.push([k[0] + rad * Math.cos(a), k[1] + rad * Math.sin(a)]);
      }
    });
    return out;
  }
  function toPath(pts) { return 'M' + pts.map(function (p) { return r(p[0]) + ' ' + r(p[1]); }).join('L') + 'Z'; }
  function topPath(s, inset, dy) {
    inset = inset || 0;
    return toPath(footprint(s.half - inset, Math.max(s.radius - inset, 1)).map(function (p) {
      return project(p[0], p[1], s.top + (dy || 0));
    }));
  }
  function hull(pts) {
    pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    function build(list) {
      var out = [];
      list.forEach(function (p) {
        while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
        out.push(p);
      });
      out.pop();
      return out;
    }
    return build(pts).concat(build(pts.slice().reverse()));
  }
  function bodyPath(s) {
    var fp = footprint(s.half, s.radius);
    var up = fp.map(function (p) { return project(p[0], p[1], s.top); });
    var lo = fp.map(function (p) { return project(p[0], p[1], s.top + s.depth); });
    return toPath(hull(up.concat(lo)));
  }
  function facePoint(s, side, u, v) {
    var p = side === 'left'
      ? project(-s.half + 2 * s.half * u, s.half, s.top)
      : project(s.half, s.half - 2 * s.half * u, s.top);
    return [p[0], p[1] + s.depth * v];
  }

  // ---------- SVG parts ----------
  function body(s) {
    var d = bodyPath(s);
    return '<path d="' + d + '" fill="url(#hx-side)"/><path d="' + d + '" fill="url(#hx-shade)"/>' +
      '<path d="' + d + '" fill="none" stroke="#CFCBC1" opacity=".85"/>';
  }
  function slabTop(s, groove) {
    return '<path d="' + topPath(s) + '" fill="url(#hx-bevel)" stroke="#D9D6D0"/>' +
      '<path d="' + topPath(s, 4.5) + '" fill="url(#hx-top)" stroke="#fff"/>' +
      (groove ? '<path d="' + topPath(s, groove) + '" fill="none" stroke="#DAD6CE" stroke-width="1.2"/>' : '');
  }
  function faceMark(s, side, u, v, w, h, fill, glow) {
    var p = facePoint(s, side, u, v);
    var g = glow ? '<rect x="' + (-w / 2 - 2) + '" y="' + (-h / 2 - 3) + '" width="' + (w + 4) + '" height="' + (h + 6) +
      '" rx="' + h + '" fill="' + fill + '" filter="url(#hx-blur-sm)" opacity=".75"/>' : '';
    return '<g transform="translate(' + r(p[0]) + ' ' + r(p[1]) + ') matrix(' + FM[side] + ' 0 0)">' + g +
      '<rect x="' + (-w / 2) + '" y="' + (-h / 2) + '" width="' + w + '" height="' + h + '" rx="' + h / 2 + '" fill="' + fill + '"/></g>';
  }
  function panelLine(s, side, v) {
    var a = facePoint(s, side, 0.14, v), b = facePoint(s, side, 0.86, v);
    return '<line x1="' + r(a[0]) + '" y1="' + r(a[1]) + '" x2="' + r(b[0]) + '" y2="' + r(b[1]) + '" stroke="#A7A298" stroke-width=".9" opacity=".55"/>';
  }
  function bolt(s, x, y) {
    var p = project(x, y, s.top);
    return '<g transform="translate(' + r(p[0]) + ' ' + r(p[1]) + ') matrix(' + FM.top + ' 0 0)"><circle r="6.5" fill="url(#hx-hole)" stroke="#C9C5BB"/></g>';
  }
  function inlay(s) {
    return '<path d="' + topPath(s, 19) + '" fill="url(#hx-inlay)" stroke="#DDD9D1" stroke-width="1.2"/>' +
      '<path d="' + topPath(s, 20.5) + '" fill="none" stroke="#fff" opacity=".9"/>';
  }
  function plateNumber(s, n, main) {
    var k = s.half * 0.56, p = project(k, k, s.top);
    var plane = 'matrix(' + FM.top + ' 0 0) rotate(-45)';
    var a = 'text-anchor="middle" dominant-baseline="central" font-size="25" font-weight="500" letter-spacing="2.5"';
    var label = '0' + n;
    return '<g transform="translate(' + r(p[0]) + ' ' + r(p[1]) + ')">' +
      '<text ' + a + ' transform="translate(0 .9) ' + plane + '" fill="#fff" opacity=".95">' + label + '</text>' +
      '<text ' + a + ' transform="' + plane + '" fill="' + (main ? '#FF8C4D' : '#CBC6BC') + '">' + label + '</text></g>';
  }

  // The house mark, extruded in steps and stood on the cap like a small solid object.
  var HOUSE = 'M0 -21.5L21 -4.6Q23 -3 21.6 -1.2Q20.8 0 19 0H18V16Q18 21 13 21H-13Q-18 21 -18 16V0H-19Q-20.8 0 -21.6 -1.2Q-23 -3 -21 -4.6Z';
  var DOOR = 'M-5 21V9.5Q-5 5 0 5Q5 5 5 9.5V21Z';
  var LOGO_SIDE = ['#B24C19', '#C3531C', '#D15A1F', '#DC6022', '#E46525', '#EA6A28'];
  function logo(x, y) {
    function plane(lift) { return 'translate(' + x + ' ' + (y - lift) + ') matrix(' + FM.top + ' 0 0) scale(1.42)'; }
    var out = '<g transform="' + plane(0) + ' translate(2.4 2.4)" opacity=".22" filter="url(#hx-blur-sm)"><path d="' + HOUSE + '" fill="#6E6556"/></g>';
    LOGO_SIDE.forEach(function (c, k) { out += '<g transform="' + plane(k) + '"><path d="' + HOUSE + '" fill="' + c + '"/></g>'; });
    return out + '<g transform="' + plane(LOGO_SIDE.length) + '"><path d="' + HOUSE + '" fill="url(#hx-logo)" stroke="#FFD3B4" stroke-width=".6"/>' +
      '<path d="' + DOOR + '" fill="#FFF4EC" opacity=".92"/></g>';
  }

  var DEFS = '<defs>' +
    '<linearGradient id="hx-side" x1="0" x2="1"><stop offset="0" stop-color="#F3F1EB"/><stop offset=".46" stop-color="#E9E6DF"/><stop offset=".5" stop-color="#DAD6CD"/><stop offset="1" stop-color="#E3DFD7"/></linearGradient>' +
    '<linearGradient id="hx-shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#7C7566" stop-opacity="0"/><stop offset="1" stop-color="#7C7566" stop-opacity=".16"/></linearGradient>' +
    '<linearGradient id="hx-bevel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#E6E2DA"/></linearGradient>' +
    '<linearGradient id="hx-top" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#F2EFE9"/></linearGradient>' +
    '<linearGradient id="hx-inlay" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EFEBE4"/><stop offset="1" stop-color="#fff"/></linearGradient>' +
    '<linearGradient id="hx-seam" x1="0" x2="1"><stop offset="0" stop-color="#FFC59F"/><stop offset=".5" stop-color="' + ORANGE + '"/><stop offset="1" stop-color="#FFA470"/></linearGradient>' +
    '<linearGradient id="hx-slot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5F5A52"/><stop offset="1" stop-color="#8E897F"/></linearGradient>' +
    '<linearGradient id="hx-logo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB07C"/><stop offset=".55" stop-color="#FF8442"/><stop offset="1" stop-color="#FF6E24"/></linearGradient>' +
    '<radialGradient id="hx-hole" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#D9D5CC"/><stop offset="1" stop-color="#F3F1EB"/></radialGradient>' +
    '<filter id="hx-blur-sm" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3.5"/></filter>' +
    '<filter id="hx-blur-glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>' +
    '<filter id="hx-blur-spill" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="18"/></filter>' +
    '</defs>';

  // ---------- The five plates: stacked they form the core, apart they are the stages ----------
  var PLATES = [
    ext(BASE, { top: BASE.top + 17, depth: 17 }), ext(BASE, { depth: 17 }), MID,
    ext(CAP, { top: CAP.top + 7, depth: 7 }), ext(CAP, { depth: 7 })
  ];
  var SCALES = [0.63, 0.62, 0.7, 1.07, 1.06], SKIRT = [0, 4, 0, 10, 10], AI = 2;
  var TARGET = PLATES.map(function (s, i) { return 230 + (4 - i) * 94 - (i === AI ? 12 : 0); });
  var seam = { half: MID.half - 2, radius: MID.radius - 2, top: MID.top + MID.depth - 1, depth: GAP + 1 };
  var slot = 'url(#hx-slot)';

  var emphasis = '<g class="hx-emph" transform="translate(' + CX + ' ' + MID.top + ') matrix(' + FM.top + ' 0 0)">' +
    '<circle r="86" fill="' + ORANGE + '" filter="url(#hx-blur-spill)" opacity=".2"/>' +
    '<circle r="56" fill="none" stroke="' + ORANGE + '" stroke-width="1.4" opacity=".9"/>' +
    '<circle r="38" fill="none" stroke="' + ORANGE + '" stroke-dasharray="3 6" opacity=".55"/>' +
    '<circle r="9" fill="' + ORANGE + '"/></g>';

  var content = [
    body(PLATES[0]) + slabTop(PLATES[0], 10) + plateNumber(PLATES[0], 1) +
      faceMark(BASE, 'right', 0.5, 0.62, 4.5, 4.5, slot) + faceMark(BASE, 'right', 0.58, 0.62, 4.5, 4.5, slot) +
      faceMark(BASE, 'right', 0.66, 0.62, 4.5, 4.5, slot) + faceMark(BASE, 'left', 0.32, 0.62, 4.5, 4.5, slot) +
      faceMark(BASE, 'left', 0.4, 0.62, 4.5, 4.5, slot),
    body(PLATES[1]) + slabTop(PLATES[1], 10) + plateNumber(PLATES[1], 2) +
      panelLine(BASE, 'left', 0.3) + panelLine(BASE, 'right', 0.3),
    '<g class="hx-pulse"><path d="' + topPath(MID, 4, BASE.top - MID.top) + '" fill="' + ORANGE + '" opacity=".24" filter="url(#hx-blur-spill)"/>' +
      '<path d="' + bodyPath(seam) + '" fill="' + ORANGE + '" opacity=".6" filter="url(#hx-blur-glow)"/></g>' +
      '<path class="hx-strong" d="' + bodyPath(seam) + '" fill="' + ORANGE + '" filter="url(#hx-blur-glow)"/>' +
      '<path d="' + bodyPath(seam) + '" fill="url(#hx-seam)"/>' +
      body(MID) + slabTop(MID, 11) + plateNumber(MID, 3, true) +
      panelLine(MID, 'left', 0.78) + panelLine(MID, 'right', 0.78) +
      faceMark(MID, 'left', 0.62, 0.42, 34, 7.5, slot) + faceMark(MID, 'left', 0.34, 0.42, 5, 5, slot) +
      faceMark(MID, 'left', 0.42, 0.42, 5, 5, slot) + faceMark(MID, 'right', 0.44, 0.42, 5, 5, slot) +
      faceMark(MID, 'right', 0.52, 0.42, 5, 5, slot) + faceMark(MID, 'right', 0.68, 0.42, 22, 4.5, slot) +
      '<g class="hx-pulse">' + faceMark(MID, 'left', 0.2, 0.42, 7, 2.6, ORANGE, true) + '</g>' +
      bolt(MID, 0, -MID.half + 28) + bolt(MID, -MID.half + 28, 0) + bolt(MID, MID.half - 28, 0) + bolt(MID, 0, MID.half - 28) +
      emphasis,
    body(PLATES[3]) + slabTop(PLATES[3]) + inlay(PLATES[3]) + plateNumber(PLATES[3], 4),
    body(PLATES[4]) + slabTop(PLATES[4]) + inlay(CAP) + logo(CX, CAP.top)
  ];

  var platesSvg = content.map(function (inner, i) {
    var s = PLATES[i];
    var skirt = SKIRT[i] ? '<g class="hx-skirt">' + body(ext(s, { top: s.top + s.depth - 1, depth: SKIRT[i] + 1 })) + '</g>' : '';
    return '<g class="hx-plate" style="--ty:' + (TARGET[i] - s.top) + ';--oy:' + s.top + 'px;--s:' + SCALES[i] + ';--d:' + Math.abs(i - AI) * 45 + 'ms">' + skirt + inner + '</g>';
  }).join('');

  // ---------- Stage data: what the bill is built from, bottom to top ----------
  var ICON = {
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    meal: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    drop: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>';
  }

  var STAGES = [
    { title: 'Residents & Rooms', items: 'Students · Rooms · Blocks', icon: 'users', side: 'right' },
    { title: 'Rates & Usage', items: 'Mess days · Electricity · Water', icon: 'zap', side: 'left' },
    { title: 'Bill Engine', items: 'Rent · Shared costs · Fines', side: 'right', main: true },
    { title: 'Payments & Receipts', items: 'Cash · UPI · Receipts', icon: 'wallet', side: 'left' },
    { title: 'Reports & Insights', items: 'Collections · Dues · PDF', icon: 'chart', side: 'right' }
  ];
  var CARD = { left: { edge: -2, width: 31 }, right: { edge: 0, width: 29 } };

  function cardBody(i) {
    var st = STAGES[i];
    var head = '<span class="hx-c-num">0' + (i + 1) + '</span><div class="hx-c-title' + (st.main ? ' is-main' : '') + '"><p>' + st.title + '</p>' +
      (st.main ? '<span class="hx-c-tag">Main layer</span>' : '') + '</div>';
    var ic = st.icon ? '<span class="hx-c-icon">' + icon(st.icon) + '</span>' : '';
    var tiles = st.main ? '<div class="hx-c-tiles">' + ['home', 'meal', 'drop'].map(function (n) { return '<span>' + icon(n) + '</span>'; }).join('') + '</div>' : '';
    return '<div class="hx-c-grid">' + head + ic + '<div class="hx-c-items' + (st.main ? ' is-main' : '') + '"><p>' + st.items + '</p>' + tiles + '</div></div>';
  }

  // Mobile: the stages sit below the visual as a grid.
  var list = document.getElementById('hxStageList');
  if (list) list.insertAdjacentHTML('beforeend', STAGES.map(function (s, i) { return '<li class="hx-card">' + cardBody(i) + '</li>'; }).join(''));

  if (!visual) return;

  // ---------- Supporting layers ----------
  function ringPath(rx) {
    var ry = rx * FLAT;
    return 'M' + (CX + rx) + ' ' + CY + 'A' + rx + ' ' + ry + ' 0 1 1 ' + (CX - rx) + ' ' + CY + 'A' + rx + ' ' + ry + ' 0 1 1 ' + (CX + rx) + ' ' + CY + 'Z';
  }
  var BEADS = [[0, 20, 7], [0, 110, 5.5], [0, 200, 8], [0, 290, 6], [1, 60, 6], [1, 132, 8], [1, 204, 5.5], [1, 276, 7], [1, 348, 6.5]];
  function beads(half) {
    var clip = half === 'back' ? '<rect x="-200" y="-200" width="1400" height="' + (CY + 200) + '"/>' : '<rect x="-200" y="' + CY + '" width="1400" height="700"/>';
    var out = '<svg class="hx-layer" viewBox="0 0 1000 1000" aria-hidden="true"><defs><clipPath id="hx-clip-' + half + '">' + clip + '</clipPath>' +
      '<linearGradient id="hx-bead-' + half + '" x1=".15" y1=".1" x2=".85" y2=".95"><stop offset="0" stop-color="#FFE7D8"/><stop offset=".5" stop-color="#FFA56E"/><stop offset="1" stop-color="#F2661F"/></linearGradient></defs>' +
      '<g clip-path="url(#hx-clip-' + half + ')">';
    BEADS.forEach(function (b) {
      var rx = RINGS[b[0]], dur = [70, 95][b[0]], rev = b[0] === 1, start = b[1] / 360, size = b[2];
      var a = (b[1] * Math.PI) / 180, x = r(CX + rx * Math.cos(a)), y = r(CY + rx * FLAT * Math.sin(a));
      var crystal = '<circle r="' + size * 1.55 + '" fill="' + ORANGE + '" opacity=".1"/><circle r="' + size + '" fill="url(#hx-bead-' + half + ')"/>' +
        '<ellipse cx="' + -size * 0.32 + '" cy="' + -size * 0.4 + '" rx="' + size * 0.36 + '" ry="' + size * 0.2 + '" fill="#fff" opacity=".95"/>';
      out += reduce
        ? '<g transform="translate(' + x + ' ' + y + ')">' + crystal + '</g>'
        : '<g>' + crystal + '<animateMotion dur="' + dur + 's" begin="' + -dur * (rev ? 1 - start : start) + 's" repeatCount="indefinite" path="' + ringPath(rx) + '"' +
          (rev ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : '') + '/></g>';
    });
    return out + '</g></svg>';
  }

  var dots = '';
  for (var i = 0; i < 26; i++) {
    var a = (i * 137.5 * Math.PI) / 180, rr = 160 + ((i * 53) % 340);
    dots += '<circle cx="' + r(CX + rr * Math.cos(a) * 1.02) + '" cy="' + r(CY + rr * Math.sin(a) * FLAT * 1.6) + '" r="' + (0.8 + (i % 3) * 0.5) + '" opacity="' + (0.35 + (i % 4) * 0.12) + '"/>';
  }
  var backdrop = '<svg class="hx-layer" viewBox="0 0 1000 1000" aria-hidden="true"><defs>' +
    '<linearGradient id="hx-axis-v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9C5BC" stop-opacity="0"/><stop offset=".5" stop-color="#C9C5BC" stop-opacity=".45"/><stop offset="1" stop-color="#C9C5BC" stop-opacity="0"/></linearGradient>' +
    '<linearGradient id="hx-axis-h" x1="0" x2="1"><stop offset="0" stop-color="#C9C5BC" stop-opacity="0"/><stop offset=".5" stop-color="#C9C5BC" stop-opacity=".7"/><stop offset="1" stop-color="#C9C5BC" stop-opacity="0"/></linearGradient></defs>' +
    '<rect x="499.5" y="110" width="1" height="780" fill="url(#hx-axis-v)"/><rect x="70" y="499.5" width="860" height="1" fill="url(#hx-axis-h)"/>' +
    '<g fill="#C9C5BC">' + dots + '</g><g stroke="#C9C5BC" opacity=".5">' +
    [[212, 292], [790, 690], [860, 430], [150, 560]].map(function (p) { return '<path d="M' + (p[0] - 5) + ' ' + p[1] + 'h10M' + p[0] + ' ' + (p[1] - 5) + 'v10"/>'; }).join('') +
    '</g></svg>';

  var orbits = '<svg class="hx-layer" viewBox="0 0 1000 1000" aria-hidden="true"><g fill="none" stroke="#D9D6D0">' +
    '<ellipse cx="500" cy="500" rx="400" ry="' + 400 * FLAT + '" opacity=".8"/><ellipse cx="500" cy="500" rx="530" ry="' + 530 * FLAT + '" opacity=".65"/></g></svg>';

  var floor = ext(BASE, { top: BASE.top + BASE.depth + 30 });
  var shadow = '<svg class="hx-layer" viewBox="0 0 1000 1000" aria-hidden="true"><defs>' +
    '<filter id="hx-blur-lg" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="26"/></filter>' +
    '<filter id="hx-blur-md" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter></defs>' +
    '<path d="' + topPath(floor, -14) + '" fill="#8A8377" opacity=".2" filter="url(#hx-blur-lg)"/>' +
    '<path d="' + topPath(floor, 6) + '" fill="#5D574D" opacity=".22" filter="url(#hx-blur-md)"/></svg>';

  function tipX(i, side) {
    var s = PLATES[i], off = 0.866 * (2 * s.half - 0.586 * s.radius) * SCALES[i];
    return CX + (side === 'right' ? 1 : -1) * off;
  }
  function cornerY(i) { return TARGET[i] + PLATES[i].depth / 2; }

  var connectors = '<svg class="hx-layer hx-connectors" viewBox="0 0 1000 1000" aria-hidden="true">' + STAGES.map(function (st, i) {
    var c = CARD[st.side], dir = st.side === 'right' ? 1 : -1;
    var edge = st.side === 'left' ? (c.edge + c.width) * 10 : (100 - c.edge - c.width) * 10;
    var px = r(tipX(i, st.side) + dir * 7), nx = edge - dir * 10, y = r(cornerY(i)), begin = (0.5 + i * 0.25) + 's';
    return '<g class="hx-conn" data-i="' + i + '"><line x1="' + px + '" x2="' + nx + '" y1="' + y + '" y2="' + y + '" stroke="#CFCAC1"/>' +
      '<line class="hx-conn-lit" x1="' + px + '" x2="' + nx + '" y1="' + y + '" y2="' + y + '" stroke="' + ORANGE + '" stroke-width="1.2"/>' +
      '<circle cx="' + px + '" cy="' + y + '" r="2.6" fill="#A8A399"/><circle class="hx-conn-halo" cx="' + nx + '" cy="' + y + '" r="' + (st.main ? 10 : 8) + '" fill="' + ORANGE + '"/>' +
      '<circle cx="' + nx + '" cy="' + y + '" r="3.6" fill="' + ORANGE + '"/>' +
      (reduce ? '' : '<circle cy="' + y + '" cx="' + nx + '" r="2.6" fill="' + ORANGE + '" opacity="0">' +
        '<animate attributeName="cx" values="' + nx + ';' + px + ';' + px + '" keyTimes="0;.53;1" dur="3s" begin="' + begin + '" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values="0;1;0;0" keyTimes="0;.27;.53;1" dur="3s" begin="' + begin + '" repeatCount="indefinite"/></circle>') +
      '</g>';
  }).join('') + '</svg>';

  var cards = '<ul class="hx-cards" aria-label="How a hostel bill is built">' + STAGES.map(function (st, i) {
    var c = CARD[st.side], left = st.side === 'left' ? c.edge : 100 - c.edge - c.width;
    return '<li style="top:' + cornerY(i) / 10 + '%;left:' + left + '%;width:' + c.width + '%"><div class="hx-card hx-card--' + st.side + '" data-i="' + i + '">' + cardBody(i) + '</div></li>';
  }).join('') + '</ul>';

  visual.insertAdjacentHTML('afterbegin',
    '<div class="hx-halo" aria-hidden="true"></div>' +
    '<div class="hx-fade"><div class="hx-par" data-reach="-5">' + backdrop + '</div></div>' +
    '<div class="hx-par" data-reach="12"><div class="hx-orbits">' + orbits + beads('back') + '</div></div>' +
    '<div class="hx-shadow">' + shadow + '</div>' +
    '<div class="hx-tilt"><div class="hx-float"><svg class="hx-layer hx-core" viewBox="0 0 1000 1000" role="img" aria-label="The billing core: five layers that build a hostel bill">' + DEFS + platesSvg + '</svg>' + connectors + '</div></div>' +
    '<div class="hx-par" data-reach="12"><div class="hx-orbits">' + beads('front') + '</div></div>' +
    '<div class="hx-tilt"><div class="hx-float">' + cards + '</div></div>');

  // ---------- Interaction: open on hover (mouse) or toggle (touch / keyboard) ----------
  var hit = document.getElementById('hxHit');
  var beadSvgs = visual.querySelectorAll('.hx-orbits svg');
  var open = false, lastPointer = 'mouse';

  function syncBeads() {
    var stop = open || document.hidden;
    beadSvgs.forEach(function (s) { if (s.pauseAnimations) { if (stop) s.pauseAnimations(); else s.unpauseAnimations(); } });
  }
  function setOpen(v) {
    if (open === v) return;
    open = v;
    visual.classList.toggle('hx-open', v);
    if (hit) hit.setAttribute('aria-expanded', String(v));
    syncBeads();
  }
  function light(i) {
    visual.querySelectorAll('.hx-conn').forEach(function (g) { g.classList.toggle('is-lit', g.getAttribute('data-i') === String(i)); });
    visual.querySelectorAll('.hx-card').forEach(function (c) { c.classList.toggle('is-lit', c.getAttribute('data-i') === String(i)); });
  }
  document.addEventListener('visibilitychange', syncBeads);

  if (hit) {
    hit.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType; });
    hit.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && !reduce) setOpen(true); });
    hit.addEventListener('click', function (e) { if (e.detail === 0 || lastPointer !== 'mouse') setOpen(!open); });
    hit.addEventListener('blur', function () { setOpen(false); });
  }
  visual.querySelectorAll('.hx-card').forEach(function (c) {
    c.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      light(c.getAttribute('data-i'));
      if (!reduce) setOpen(true);
    });
    c.addEventListener('pointerleave', function () { light(null); });
  });

  // Tilt toward the cursor and slide the layers against it, which is what reads as depth.
  var tilts = visual.querySelectorAll('.hx-tilt'), pars = visual.querySelectorAll('.hx-par'), frame = 0;
  function move(nx, ny) {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(function () {
      tilts.forEach(function (t) { t.style.transform = 'perspective(1400px) rotateX(' + (ny * -3.5) + 'deg) rotateY(' + nx * 3.5 + 'deg)'; });
      pars.forEach(function (p) { var k = +p.getAttribute('data-reach'); p.style.transform = 'translate3d(' + nx * k + 'px,' + ny * k + 'px,0)'; });
    });
  }
  visual.addEventListener('pointermove', function (e) {
    if (reduce || e.pointerType !== 'mouse') return;
    var b = visual.getBoundingClientRect();
    move(((e.clientX - b.left) / b.width - 0.5) * 2, ((e.clientY - b.top) / b.height - 0.5) * 2);
  });
  visual.addEventListener('pointerleave', function () { move(0, 0); setOpen(false); light(null); });

  // ---------- Floor grid spotlight: an orange copy of the grid seen through a round window ----------
  var hero = document.getElementById('hxHero'), spot = document.getElementById('hxSpot'), lit = document.getElementById('hxLit'), floorEl = document.getElementById('hxFloor');
  if (hero && spot && lit && floorEl && !reduce && 'ResizeObserver' in window) {
    var SPOT = 340, sf = 0;
    new ResizeObserver(function (en) { lit.style.width = en[0].contentRect.width + 'px'; lit.style.height = en[0].contentRect.height + 'px'; }).observe(hero);
    hero.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      cancelAnimationFrame(sf);
      sf = requestAnimationFrame(function () {
        var b = hero.getBoundingClientRect(), x = e.clientX - b.left - SPOT / 2, y = e.clientY - b.top - SPOT / 2;
        spot.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        lit.style.transform = 'translate3d(' + -x + 'px,' + -y + 'px,0)';
        floorEl.setAttribute('data-spot', 'on');
      });
    });
    hero.addEventListener('pointerleave', function () { floorEl.setAttribute('data-spot', 'off'); });
  }
})();

/* Mobile menu: independent of the hero so it works even if the visual is absent. */
(function () {
  var burger = document.getElementById('hxBurger'), menu = document.getElementById('hxMenu'), nav = document.getElementById('navWrap');
  if (!burger || !menu) return;
  burger.addEventListener('click', function () {
    var show = menu.hasAttribute('hidden');
    if (show) menu.removeAttribute('hidden'); else menu.setAttribute('hidden', '');
    burger.setAttribute('aria-expanded', String(show));
    if (nav) nav.classList.toggle('is-menu', show);
  });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) burger.click(); });
})();
