/* ============================================================
   LessFun WebGPU helper
   Prefers WebGPU (three.js WebGPURenderer) and transparently
   falls back to WebGL when WebGPU is not available.
   Loaded before app.js; exposes window.LFGPU.
   ============================================================ */
(function (global) {
    'use strict';

    // three r187 ships a WebGPU build (three.webgpu.min.js) that contains both
    // WebGPURenderer and the classic WebGLRenderer, so a single global THREE
    // works for every game. It is an ES module, so load it via dynamic import.
    var THREE_WEBGPU_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.min.js';

    var threePromise = null;

    var LFGPU = {
        backend: 'webgl', // becomes 'webgpu' once a WebGPU adapter is actually rendering
        threeRevision: null,
        supported: function () {
            return !!(global.navigator && global.navigator.gpu);
        },
        isWebGPU: function () {
            return LFGPU.backend === 'webgpu';
        }
    };

    /* Resolve a global THREE. When WebGPU is exposed we load the r187 WebGPU
       build (which also includes WebGLRenderer); otherwise the caller's
       legacy UMD build is loaded exactly as before. */
    LFGPU.loadThree = function (fallbackUrl) {
        if (global.THREE) return Promise.resolve(global.THREE);
        if (threePromise) return threePromise;
        threePromise = (LFGPU.supported()
            ? import(THREE_WEBGPU_URL).then(function (m) {
                if (!global.THREE) global.THREE = m;
                LFGPU.threeRevision = m.REVISION || null;
                return global.THREE;
            })
            : Promise.reject(new Error('WebGPU not exposed')))
            .catch(function () {
                return new Promise(function (resolve, reject) {
                    var s = document.createElement('script');
                    s.src = fallbackUrl;
                    s.async = true;
                    s.onload = function () { resolve(global.THREE); };
                    s.onerror = function () {
                        threePromise = null;
                        reject(new Error('Could not load ' + fallbackUrl));
                    };
                    document.head.appendChild(s);
                });
            });
        return threePromise;
    };

    /* Create a three.js renderer, preferring WebGPU. Resolves once the renderer
       is ready to draw — WebGPURenderer needs an async init and may itself fall
       back to its built-in WebGL2 backend when no WebGPU adapter exists. */
    LFGPU.createRenderer = function (opts) {
        opts = opts || {};
        var THREE = global.THREE;
        if (!THREE) return Promise.reject(new Error('THREE is not loaded'));
        if (THREE.WebGPURenderer && LFGPU.supported() && !opts.forceWebGL) {
            var gpuRenderer = null;
            try {
                gpuRenderer = new THREE.WebGPURenderer({
                    canvas: opts.canvas || undefined,
                    antialias: opts.antialias !== false,
                    powerPreference: opts.powerPreference || 'high-performance'
                });
            } catch (e) {
                gpuRenderer = null;
            }
            if (gpuRenderer) {
                return gpuRenderer.init().then(function () {
                    LFGPU.backend = (gpuRenderer.backend && gpuRenderer.backend.isWebGPUBackend) ? 'webgpu' : 'webgl';
                    return gpuRenderer;
                }).catch(function () {
                    try { gpuRenderer.dispose(); } catch (e2) {}
                    LFGPU.backend = 'webgl';
                    return new THREE.WebGLRenderer(opts);
                });
            }
        }
        LFGPU.backend = 'webgl';
        return Promise.resolve(new THREE.WebGLRenderer(opts));
    };

    global.LFGPU = LFGPU;
})(window);
