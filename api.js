var GAS_API_URL = 'https://script.google.com/macros/s/AKfycbywi_pRui6PHQJgIo6coVQSZxgvHlgHacqsKxIgvY27xt4gkGewsiijRIm2UXdOdLWI/exec';
var OFFLINE_QUEUE_KEY = 'NUMERIA_OFFLINE_QUEUE_V1';

function callApi(action, args, retryCount) {
  var attempt = Number(retryCount || 0);
  var maxRetries = 1;

  return fetch(GAS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: action,
      args: Array.isArray(args) ? args : []
    }),
    redirect: 'follow'
  })
  .then(function(res) { return res.text(); })
  .then(function(text) {
    var json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error('Respons server tidak valid.');
    }
    if (!json.ok) {
      throw new Error(json.error || 'Terjadi kesalahan di server.');
    }
    return json.data;
  })
  .catch(function(err) {
    var isNetworkErr = err && (
      err.name === 'TypeError' ||
      /failed to fetch|network/i.test(String(err.message || ''))
    );
    if (isNetworkErr && attempt < maxRetries) {
      return new Promise(function(resolve) {
        setTimeout(function() {
          resolve(callApi(action, args, attempt + 1));
        }, 1500);
      });
    }
    throw err;
  });
}

// ===== ANTREAN OFFLINE UNTUK AUTOSAVE & SUBMIT =====
function tambahAntreanOffline(action, args) {
  try {
    var q = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    q.push({ action: action, args: args, ts: Date.now() });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q));
  } catch (e) {}
}

function prosesAntreanOffline() {
  if (!navigator.onLine) return;
  var q = [];
  try {
    q = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
  } catch (e) {}
  if (!q.length) return;

  var sisa = [];
  var chain = Promise.resolve();
  q.forEach(function(item) {
    chain = chain.then(function() {
      return callApi(item.action, item.args).catch(function() {
        sisa.push(item);
      });
    });
  });
  chain.then(function() {
    try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(sisa)); } catch (e) {}
  });
}

window.addEventListener('online', prosesAntreanOffline);

// ===== JEMBATAN OTOMATIS google.script.run KE fetch() =====
function buatRunner_() {
  var onOk = function() {};
  var onErr = function(e) { console.error(e); };
  var obj = {
    withSuccessHandler: function(fn) {
      if (typeof fn === 'function') onOk = fn;
      return proxy;
    },
    withFailureHandler: function(fn) {
      if (typeof fn === 'function') onErr = fn;
      return proxy;
    }
  };
  var proxy = new Proxy(obj, {
    get: function(target, prop) {
      if (prop in target) return target[prop];
      return function() {
        var args = Array.prototype.slice.call(arguments);
        callApi(String(prop), args)
          .then(function(data) { onOk(data); })
          .catch(function(err) {
            var isNet = !navigator.onLine || /failed to fetch|network/i.test(String(err && err.message || ''));
            if (isNet && prop === 'simpanAutosaveUjian') {
              tambahAntreanOffline(String(prop), args);
            }
            onErr(err);
          });
      };
    }
  });
  return proxy;
}

if (typeof window.google === 'undefined' || !window.google.script || !window.google.script.run) {
  window.google = window.google || {};
  window.google.script = {
    get run() { return buatRunner_(); },
    url: {
      getLocation: function(cb) {
        var params = {};
        try {
          new URLSearchParams(window.location.search).forEach(function(v, k) {
            params[k] = v;
          });
        } catch (e) {}
        if (typeof cb === 'function') cb({ parameter: params });
      }
    }
  };
}

// ===== REGISTRASI SERVICE WORKER =====
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('./sw.js').catch(function() {});
  });
}