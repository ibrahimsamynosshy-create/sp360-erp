/* =====================================================================
 * SP360 core — shared rules loaded BEFORE app.js (v5.0.0-dev)
 *
 * One source of truth for:
 *   SP360.version  — the app version shown everywhere
 *   SP360.evm      — EVM indices (CPI, SPI, EAC, ...) and portfolio roll-ups
 *   SP360.q        — Supabase query results that keep "failed" apart from "empty"
 *   SP360.libs     — on-demand loading of Chart.js / ExcelJS / jsPDF
 *
 * Works as a classic browser script (window.SP360) and as a CommonJS
 * module (require) so the unit tests run the exact same code.
 * ===================================================================== */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SP360 = Object.assign(root.SP360 || {}, api);
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var VERSION = '5.0.0-dev';

  // ── Numbers ────────────────────────────────────────────────────────
  // num(): a finite number, or null for "no value" (null, '', NaN, undefined).
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function round(v, dp) {
    if (v === null) return null;
    var f = Math.pow(10, dp == null ? 3 : dp);
    return Math.round(v * f) / f;
  }

  // ── EVM rules (PMBOK / AACE definitions) ───────────────────────────
  // An index that cannot be calculated is null, never 1.00:
  //   CPI = EV / AC  — needs AC > 0 (no actual cost recorded yet → N/A)
  //   SPI = EV / PV  — needs PV > 0 from an approved baseline (no baseline → N/A)
  var evm = {
    cpi: function (ev, ac) {
      ev = num(ev); ac = num(ac);
      return ev === null || ac === null || ac <= 0 ? null : ev / ac;
    },
    spi: function (ev, pv) {
      ev = num(ev); pv = num(pv);
      return ev === null || pv === null || pv <= 0 ? null : ev / pv;
    },
    cv: function (ev, ac) { ev = num(ev); ac = num(ac); return ev === null || ac === null ? null : ev - ac; },
    sv: function (ev, pv) { ev = num(ev); pv = num(pv); return ev === null || pv === null ? null : ev - pv; },
    // EAC methods (same four the app offers):
    //   1 = BAC / CPI   2 = AC + (BAC − EV)   3 = AC + (BAC − EV) / (CPI × SPI)
    eac: function (method, bac, ev, ac, pv) {
      bac = num(bac); ev = num(ev); ac = num(ac);
      if (bac === null) return null;
      var cpi = evm.cpi(ev, ac), spi = evm.spi(ev, pv);
      if (method === 2) return ac === null || ev === null ? null : ac + (bac - ev);
      if (method === 3) return cpi === null || spi === null || cpi * spi === 0 ? null : ac + (bac - ev) / (cpi * spi);
      return cpi === null || cpi === 0 ? null : bac / cpi;
    },
    etc: function (eac, ac) { eac = num(eac); ac = num(ac); return eac === null || ac === null ? null : eac - ac; },
    vac: function (bac, eac) { bac = num(bac); eac = num(eac); return bac === null || eac === null ? null : bac - eac; },
    tcpi: function (bac, ev, ac) {
      bac = num(bac); ev = num(ev); ac = num(ac);
      if (bac === null || ev === null || ac === null) return null;
      var d = bac - ac; return d <= 0 ? null : (bac - ev) / d;
    },
    // Portfolio roll-up. Each index uses only the projects that can support it,
    // so a project with no actual cost cannot inflate the portfolio CPI and a
    // project without an approved baseline cannot distort SPI.
    //   projects:    rows with ev, ac, pv
    //   hasBaseline: function(project) → true when it has an approved (current) baseline
    portfolio: function (projects, hasBaseline) {
      var cpiSet = [], spiSet = [], noAC = 0, noBL = 0;
      (projects || []).forEach(function (p) {
        var ev = num(p.ev), ac = num(p.ac), pv = num(p.pv);
        if (ev !== null && ac !== null && ac > 0) cpiSet.push(p); else noAC++;
        var bl = typeof hasBaseline === 'function' ? hasBaseline(p) : false;
        if (bl && ev !== null && pv !== null && pv > 0) spiSet.push(p); else noBL++;
      });
      var sum = function (arr, k) { return arr.reduce(function (s, p) { return s + (num(p[k]) || 0); }, 0); };
      return {
        cpi: evm.cpi(sum(cpiSet, 'ev'), sum(cpiSet, 'ac')),
        spi: evm.spi(sum(spiSet, 'ev'), sum(spiSet, 'pv')),
        cpiProjects: cpiSet.length, spiProjects: spiSet.length,
        excludedNoActualCost: noAC, excludedNoBaseline: noBL
      };
    },
    // Display: '0.86' or 'N/A'. Never shows a made-up 1.00.
    fmt: function (v, dp) { v = num(v); return v === null ? 'N/A' : v.toFixed(dp == null ? 2 : dp); },
    round: round
  };

  // ── Query results: ok / empty / failed ─────────────────────────────
  // run(): wraps one supabase-js call. Never throws.
  //   {ok:true,  data:[...], error:null}            — data may be an empty list (a real zero)
  //   {ok:false, data:[],   error:'message', label} — the query failed (NOT a zero)
  function run(label, fn) {
    return Promise.resolve().then(fn).then(function (r) {
      if (r && r.error) return { ok: false, data: [], error: r.error.message || String(r.error), label: label };
      var d = r ? r.data : null;
      return { ok: true, data: Array.isArray(d) ? d : (d == null ? [] : [d]), error: null, label: label };
    }, function (e) {
      return { ok: false, data: [], error: (e && e.message) || String(e), label: label };
    });
  }
  // all(): runs several {label: fn} queries in parallel; returns {results, failed:[labels]}.
  function all(map) {
    var keys = Object.keys(map);
    return Promise.all(keys.map(function (k) { return run(k, map[k]); })).then(function (arr) {
      var out = { failed: [] };
      arr.forEach(function (r, i) { out[keys[i]] = r; if (!r.ok) out.failed.push(r); });
      return out;
    });
  }
  // A value that came from a failed query shows as "Unavailable", not 0.
  function val(result, compute, fallback) {
    if (!result || !result.ok) return fallback === undefined ? 'Unavailable' : fallback;
    return compute(result.data);
  }
  // Fetch every row of a large table page by page (PostgREST returns at most
  // max-rows per request, 1000 by default, and silently cuts the rest).
  function fetchAll(build, pageSize, maxRows) {
    pageSize = pageSize || 1000; maxRows = maxRows || 50000;
    var rows = [];
    function page(from) {
      return Promise.resolve(build().range(from, from + pageSize - 1)).then(function (r) {
        if (r.error) throw r.error;
        var d = r.data || [];
        rows = rows.concat(d);
        if (d.length < pageSize || rows.length >= maxRows) return { data: rows, error: null, truncated: rows.length >= maxRows };
        return page(from + pageSize);
      });
    }
    return page(0).catch(function (e) { return { data: rows, error: e }; });
  }
  var q = { run: run, all: all, val: val, fetchAll: fetchAll };

  // ── On-demand libraries ────────────────────────────────────────────
  // Files are served from /vendor (same bytes as the npm releases, SRI-checked).
  var LIBS = {
    chart:   { test: function () { return typeof window.Chart !== 'undefined'; },
               files: [{ src: 'vendor/chart.umd-4.4.0.js', sri: 'sha384-FcQlsUOd0TJjROrBxhJdUhXTUgNJQxTMcxZe6nHbaEfFL1zjQ+bq/uRoBQxb0KMo' }] },
    excel:   { test: function () { return typeof window.ExcelJS !== 'undefined'; },
               files: [{ src: 'vendor/exceljs-4.4.0.min.js', sri: 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz' }] },
    pdf:     { test: function () { return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable); },
               files: [{ src: 'vendor/jspdf-2.5.1.umd.min.js', sri: 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk' },
                       { src: 'vendor/jspdf-autotable-3.8.2.min.js', sri: 'sha384-fCAW/rDWORTbQXSiB7mOg0QtQ5c+r0f544y6XoKjuVva0nMBlCpNUjiFeG5iMdS3' }] }
  };
  var pending = {};
  function loadScript(f) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = f.src; s.integrity = f.sri; s.crossOrigin = 'anonymous'; s.async = false;
      s.onload = res; s.onerror = function () { rej(new Error('Could not load ' + f.src)); };
      document.head.appendChild(s);
    });
  }
  function ensure(name) {
    var lib = LIBS[name];
    if (!lib) return Promise.reject(new Error('Unknown library ' + name));
    if (lib.test()) return Promise.resolve();
    if (!pending[name]) {
      pending[name] = lib.files.reduce(function (p, f) { return p.then(function () { return loadScript(f); }); }, Promise.resolve())
        .catch(function (e) { delete pending[name]; throw e; });
    }
    return pending[name];
  }
  // wrap(): replace global async functions so they load their library first.
  // soft: true → if the library cannot load, still run the function (pages show their data without charts).
  function wrap(names, libNames, soft) {
    names.forEach(function (n) {
      var orig = window[n];
      if (typeof orig !== 'function' || orig.__sp360Lazy) return;
      var w = function () {
        var self = this, a = arguments;
        return Promise.all(libNames.map(ensure)).then(function () { return orig.apply(self, a); }, function (e) {
          console.error(e);
          if (soft) return orig.apply(self, a);
          if (typeof window.showToast === 'function') window.showToast('Could not load a required component — check your connection and try again', 'error');
        });
      };
      w.__sp360Lazy = true;
      window[n] = w;
    });
  }
  var libs = { ensure: ensure, wrap: wrap, LIBS: LIBS };

  return { version: VERSION, num: num, evm: evm, q: q, libs: libs };
});
