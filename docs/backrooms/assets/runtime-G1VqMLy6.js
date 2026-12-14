import{D as me,P as Ge,a as rn,b as tn,C as x,R as gi,c as yi,d as Ti,e as Si,E as Sn,l as xi,f as wi,T as Co,W as Ro,s as bi,g as Mi,h as Di,i as gt,F as rt,G as Ai}from"./models-BbbyD7kG.js";import{r as d,a as he,S as Ei,s as W,g as Pi,l as Ci,b as Ri,c as ko,d as ki,e as Vn,f as zn,h as Lo,i as nn,u as Li,j as Ii,p as Bi,D as _i,k as Ni,m as Vi,T as zi,n as Fi,R as Oi}from"./index-CNejka9r.js";import{U as Io,R as Gi,d as Ui,e as qi,L as Wi,f as Hi,g as Yi,h as Bo,i as Xi,j as ji,a as _o,k as At,l as Ki,b as P,m as ge,G as Fn,c as Qi,D as No,P as to,M as ot,S as Zi,n as Re,o as $i,p as Ji,q as ea,r as ta,V as Vo,s as na,t as oa,u as ia,C as aa}from"./three-9uOksu_R.js";import{P as sa,F as ra,E as la,R as ca,U as ua,S as ln}from"./three-postprocessing-7ROwBqBl.js";const fa={name:"OutputShader",uniforms:{tDiffuse:{value:null},toneMappingExposure:{value:1}},vertexShader:`
		precision highp float;

		uniform mat4 modelViewMatrix;
		uniform mat4 projectionMatrix;

		attribute vec3 position;
		attribute vec2 uv;

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`
	
		precision highp float;

		uniform sampler2D tDiffuse;

		#include <tonemapping_pars_fragment>
		#include <colorspace_pars_fragment>

		varying vec2 vUv;

		void main() {

			gl_FragColor = texture2D( tDiffuse, vUv );

			// tone mapping

			#ifdef LINEAR_TONE_MAPPING

				gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb );

			#elif defined( REINHARD_TONE_MAPPING )

				gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb );

			#elif defined( CINEON_TONE_MAPPING )

				gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb );

			#elif defined( ACES_FILMIC_TONE_MAPPING )

				gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );

			#elif defined( AGX_TONE_MAPPING )

				gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb );

			#elif defined( NEUTRAL_TONE_MAPPING )

				gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb );

			#endif

			// color space

			#ifdef SRGB_TRANSFER

				gl_FragColor = sRGBTransferOETF( gl_FragColor );

			#endif

		}`};class da extends sa{constructor(){super();const t=fa;this.uniforms=Io.clone(t.uniforms),this.material=new Gi({name:t.name,uniforms:this.uniforms,vertexShader:t.vertexShader,fragmentShader:t.fragmentShader}),this.fsQuad=new ra(this.material),this._outputColorSpace=null,this._toneMapping=null}render(t,n,o){this.uniforms.tDiffuse.value=o.texture,this.uniforms.toneMappingExposure.value=t.toneMappingExposure,(this._outputColorSpace!==t.outputColorSpace||this._toneMapping!==t.toneMapping)&&(this._outputColorSpace=t.outputColorSpace,this._toneMapping=t.toneMapping,this.material.defines={},Ui.getTransfer(this._outputColorSpace)===qi&&(this.material.defines.SRGB_TRANSFER=""),this._toneMapping===Wi?this.material.defines.LINEAR_TONE_MAPPING="":this._toneMapping===Hi?this.material.defines.REINHARD_TONE_MAPPING="":this._toneMapping===Yi?this.material.defines.CINEON_TONE_MAPPING="":this._toneMapping===Bo?this.material.defines.ACES_FILMIC_TONE_MAPPING="":this._toneMapping===Xi?this.material.defines.AGX_TONE_MAPPING="":this._toneMapping===ji&&(this.material.defines.NEUTRAL_TONE_MAPPING=""),this.material.needsUpdate=!0),this.renderToScreen===!0?(t.setRenderTarget(null),this.fsQuad.render(t)):(t.setRenderTarget(n),this.clear&&t.clear(t.autoClearColor,t.autoClearDepth,t.autoClearStencil),this.fsQuad.render(t))}dispose(){this.material.dispose(),this.fsQuad.dispose()}}const pa={uniforms:{tDiffuse:{value:null},time:{value:0},sanity:{value:1}},vertexShader:`
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,fragmentShader:`
        uniform sampler2D tDiffuse;
        uniform float time;
        uniform float sanity;
        varying vec2 vUv;

        float random(vec2 p) {
            return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
        }

        float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = random(i);
            float b = random(i + vec2(1.0, 0.0));
            float c = random(i + vec2(0.0, 1.0));
            float d = random(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
            vec2 uv = vUv;
            float sFac = clamp(1.0 - sanity, 0.0, 1.0);
            vec2 centeredUv = uv - 0.5;
            float d = length(centeredUv);

            // === LEVEL 1: sanity <= 80% - Subtle wave distortion ===
            float level1 = (1.0 - smoothstep(0.7, 0.8, sanity));
            float wave1 = sin(uv.y * 15.0 + time * 2.0) * 0.003 * level1;
            uv.x += wave1;

            // === LEVEL 2: sanity <= 50% - Chromatic aberration + stronger waves ===
            float level2 = (1.0 - smoothstep(0.4, 0.5, sanity));
            float wave2 = sin(uv.x * 20.0 + time * 3.0) * cos(uv.y * 10.0 + time) * 0.006 * level2;
            uv += vec2(wave2, wave2 * 0.5);

            // === LEVEL 3: sanity <= 30% - Tunnel vision + pulsing + heavy distortion ===
            float level3 = (1.0 - smoothstep(0.2, 0.3, sanity));
            float pulse = sin(time * 4.0) * 0.5 + 0.5;
            float tunnel = d * d * 0.15 * level3 * (1.0 + pulse * 0.3);
            uv += centeredUv * tunnel;

            // Spiral distortion
            float angle = atan(centeredUv.y, centeredUv.x);
            float spiral = sin(angle * 3.0 + time * 2.0 + d * 10.0) * 0.008 * level3;
            uv += vec2(cos(angle), sin(angle)) * spiral;

            // === LEVEL 4: sanity <= 10% - Complete insanity ===
            float level4 = (1.0 - smoothstep(0.0, 0.1, sanity));

            // Violent screen shake
            float shake = level4 * 0.02;
            uv.x += (random(vec2(time * 10.0, 0.0)) - 0.5) * shake;
            uv.y += (random(vec2(0.0, time * 10.0)) - 0.5) * shake;

            // Reality fracturing
            float fracture = sin(time * 8.0 + uv.y * 30.0) * 0.015 * level4;
            uv.x += fracture;

            // Base barrel distortion
            uv += centeredUv * d * d * 0.04;

            // Base sanity warp
            float warp = sin(uv.x * 10.0 + time) * 0.002 * sFac;
            uv.y += warp;

            // Sample the texture
            vec4 col = texture2D(tDiffuse, uv);

            // === Chromatic aberration (levels 2-4) ===
            float chromaStrength = level2 * 0.008 + level3 * 0.015 + level4 * 0.03;
            if (chromaStrength > 0.0) {
                vec2 chromaDir = centeredUv / max(length(centeredUv), 0.001) * chromaStrength;
                col.r = texture2D(tDiffuse, uv + chromaDir).r;
                col.b = texture2D(tDiffuse, uv - chromaDir).b;
            }

            // === Film grain ===
            float grain = (random(uv + time) - 0.5) * (0.012 + sFac * 0.05);
            col.rgb += grain;

            // === Color shifts ===
            float gray = dot(col.rgb, vec3(0.299, 0.587, 0.114));
            col.rgb = mix(col.rgb, vec3(gray), sFac * 0.4);
            col.g += level2 * 0.03;

            // Level 3+: Color cycling
            if (level3 > 0.0) {
                vec3 tint = vec3(
                    sin(time * 1.5) * 0.5 + 0.5,
                    sin(time * 1.5 + 2.094) * 0.5 + 0.5,
                    sin(time * 1.5 + 4.188) * 0.5 + 0.5
                );
                col.rgb = mix(col.rgb, col.rgb * tint, level3 * 0.2);
            }

            // === Vignette ===
            float vignetteBase = (1.0 - smoothstep(0.35, 1.0, d));
            float vignettePulse = level3 > 0.0 ? (sin(time * 3.0) * 0.1 + 0.9) : 1.0;
            float vignetteStrength = vignetteBase * vignettePulse;
            vignetteStrength = mix(vignetteStrength, vignetteStrength * 0.7, level4);
            col.rgb *= vignetteStrength;

            // === Scan lines (level 4) ===
            if (level4 > 0.0) {
                float scanline = sin(vUv.y * 400.0 + time * 50.0) * 0.5 + 0.5;
                col.rgb *= 1.0 - scanline * 0.15 * level4;
            }

            // === Double vision (level 3+) ===
            if (level3 > 0.0) {
                vec2 offset = vec2(0.01 + level4 * 0.02, 0.005) * (sin(time * 2.0) * 0.5 + 0.5);
                vec4 ghost = texture2D(tDiffuse, uv + offset);
                col.rgb = mix(col.rgb, ghost.rgb, level3 * 0.25);
            }

            gl_FragColor = col;
        }
    `},ma={uniforms:{tDiffuse:{value:null},fadeAmount:{value:0}},vertexShader:`
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,fragmentShader:`
        uniform sampler2D tDiffuse;
        uniform float fadeAmount;
        varying vec2 vUv;

        void main() {
            vec4 col = texture2D(tDiffuse, vUv);
            col.rgb = mix(col.rgb, vec3(0.0), fadeAmount);
            gl_FragColor = col;
        }
    `},ha={uniforms:{tDiffuse:{value:null},eyeOpen:{value:0},blurAmount:{value:1},effectOpacity:{value:1}},vertexShader:`
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,fragmentShader:`
        uniform sampler2D tDiffuse;
        uniform float eyeOpen;
        uniform float blurAmount;
        uniform float effectOpacity;
        varying vec2 vUv;

        void main() {
            vec2 uv = vUv;
            vec2 center = vec2(0.5, 0.5);
            vec2 centered = uv - center;

            // Get original color for blending at the end
            vec4 original = texture2D(tDiffuse, uv);

            // Blur effect (simple box blur approximation)
            vec4 col = vec4(0.0);
            float blurSize = blurAmount * 0.02;
            col += texture2D(tDiffuse, uv + vec2(-blurSize, -blurSize)) * 0.0625;
            col += texture2D(tDiffuse, uv + vec2(0.0, -blurSize)) * 0.125;
            col += texture2D(tDiffuse, uv + vec2(blurSize, -blurSize)) * 0.0625;
            col += texture2D(tDiffuse, uv + vec2(-blurSize, 0.0)) * 0.125;
            col += texture2D(tDiffuse, uv) * 0.25;
            col += texture2D(tDiffuse, uv + vec2(blurSize, 0.0)) * 0.125;
            col += texture2D(tDiffuse, uv + vec2(-blurSize, blurSize)) * 0.0625;
            col += texture2D(tDiffuse, uv + vec2(0.0, blurSize)) * 0.125;
            col += texture2D(tDiffuse, uv + vec2(blurSize, blurSize)) * 0.0625;

            // Eye shape - elliptical opening
            float aspectRatio = 2.5;
            vec2 eyeCoord = vec2(centered.x, centered.y * aspectRatio);
            float eyeDist = length(eyeCoord);

            // Create eyelid curve
            float eyeRadius = eyeOpen * 0.8;

            // Smooth edge for eyelids
            float edgeSoftness = 0.05 + (1.0 - eyeOpen) * 0.1;
            float eyeMask = smoothstep(eyeRadius, eyeRadius - edgeSoftness, eyeDist);

            // Darken everything outside the eye opening
            col.rgb = mix(vec3(0.0), col.rgb, eyeMask);

            // Eyelid shadow
            float shadowMask = smoothstep(eyeRadius - edgeSoftness * 2.0, eyeRadius, eyeDist);
            col.rgb *= mix(1.0, 0.7, shadowMask * (1.0 - eyeOpen * 0.5));

            // Blend between effect and original based on effectOpacity
            gl_FragColor = mix(original, col, effectOpacity);
        }
    `};new _o(11118693);const cn={uniforms:{time:{value:0},glitchIntensity:{value:1}},vertexShader:`
        uniform float time;
        uniform float glitchIntensity;

        varying vec3 vNormal;
        varying vec3 vPosition;
        varying vec3 vViewPosition;

        float random(float x) {
            return fract(sin(x * 12.9898) * 43758.5453);
        }

        void main() {
            vNormal = normalMatrix * normal;
            vPosition = position;

            vec3 pos = position;

            // Horizontal slice glitch
            float sliceY = floor(pos.y * 20.0);
            float glitchTime = floor(time * 10.0);
            float sliceRand = random(sliceY + glitchTime);

            if (sliceRand > 0.88) {
                float offset = (random(sliceY * glitchTime) - 0.5) * 0.04 * glitchIntensity;
                pos.x += offset;
            }

            // Vertical slice glitch
            float sliceX = floor(pos.x * 15.0);
            float sliceRandX = random(sliceX + glitchTime * 1.3);
            if (sliceRandX > 0.92) {
                pos.y += (random(sliceX * glitchTime) - 0.5) * 0.02 * glitchIntensity;
            }

            // Random vertex displacement
            float dispTime = floor(time * 15.0);
            float disp = step(0.95, random(dispTime + pos.y * 50.0 + pos.x * 30.0));
            pos += normal * disp * 0.015 * glitchIntensity;

            vViewPosition = -(modelViewMatrix * vec4(pos, 1.0)).xyz;

            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
    `,fragmentShader:`
        uniform float time;
        uniform float glitchIntensity;

        varying vec3 vNormal;
        varying vec3 vPosition;
        varying vec3 vViewPosition;

        float random(vec2 p) {
            return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
        }

        void main() {
            vec3 color = vec3(0.0);
            vec3 darkGray = vec3(0.03);
            vec3 midGray = vec3(0.06);

            // Subtle scan lines
            float scanLine = step(0.5, fract(vPosition.y * 60.0));
            color += darkGray * scanLine * 0.3;

            // Digital block noise
            vec2 blockUV = floor(vPosition.xy * 25.0);
            float blockNoise = random(blockUV + floor(time * 12.0));
            float block = step(0.94, blockNoise);
            color += midGray * block;

            // Glitch lines
            float glitchLine = step(0.98, random(vec2(floor(vPosition.y * 40.0), floor(time * 20.0))));
            color += vec3(0.08) * glitchLine * glitchIntensity;

            // Static noise
            float staticNoise = random(vPosition.xy * 100.0 + time * 50.0);
            color += vec3(staticNoise * 0.02);

            // Edge highlight
            vec3 viewDir = normalize(vViewPosition);
            float fresnel = pow(1.0 - max(dot(normalize(vNormal), viewDir), 0.0), 3.0);
            color += vec3(0.05) * fresnel;

            // Black-out flicker
            float blackout = step(0.98, random(vec2(floor(time * 25.0), 0.0)));
            color *= (1.0 - blackout * 0.9);

            gl_FragColor = vec4(color, 1.0);
        }
    `};let a=null,Ue=null,xn=null,_t=null,je=null,E=null,N=null,Ke=null,z=null,w=null,Ve=null,On=.7,X=null,U=null,xe=null,F=null,ze=null,Fe=null,Ee=!1,ae=null,O=null,De=null,Ae=null,Pe=null,A=null,fe=0;const un=new Map,zo={ambientBell:!1,ambientDoor:!0,ambientSteps:!0,humGain:1,humRate:1,lowSanityVoice:"laugh",music:null,reverb:null,stepLowpass:0,stepSprite:null,steps:"shoes",water:!1};let T={...zo};const Oe=new Map;let on=!1,J=null,we=null,no=null,be=null,ne=null,oo=null,ee=null,K=null,_e=null,Ne=null,Et=null,Pt=0,it=0,ye=null,yt=null;const fn=new Map,at=new Map;let io=-1,Tt=null,wn=0;function va(){if(!a){const e=globalThis.AudioContext||globalThis.webkitAudioContext;a=new e,ga()}return a}function ga(){!a||A||(A=a.createGain(),A.gain.value=On,A.connect(a.destination),Pe=a.createGain(),Pe.gain.value=1,Pe.connect(A),ae=a.createWaveShaper(),ae.curve=mt(0),ae.oversample="4x",O=a.createBiquadFilter(),O.type="lowpass",O.frequency.value=22e3,O.Q.value=1,De=a.createDelay(),De.delayTime.value=0,Ae=a.createGain(),Ae.gain.value=0,ae.connect(O),O.connect(A),O.connect(De),De.connect(Ae),Ae.connect(A))}function ya(){return Pe||(a?a.destination:null)}function I(){return ae||ya()}function Ta(e,t){if(!a||!ae)return;const n=t>=0?me[t]:e;fe=n>50?0:1-n/50;const o=fe*30;ae.curve=mt(o);const i=22e3-fe*18e3;O.frequency.setTargetAtTime(i,a.currentTime,.1),O.Q.setTargetAtTime(1+fe*8,a.currentTime,.1),De.delayTime.setTargetAtTime(.05+fe*.12,a.currentTime,.1),Ae.gain.setTargetAtTime(fe*.35,a.currentTime,.1),Pe.gain.setTargetAtTime(1-fe*.3,a.currentTime,.1)}function qe(){a&&a.state==="suspended"&&a.resume()}async function Sa(){try{const[e,t,n,o]=await Promise.all([fetch("/sounds/footsteps.mp3"),fetch("/sounds/door-close.mp3"),fetch("/sounds/light-hum.mp3"),fetch("/sounds/phone-ring.mp3")]),[i,s,r,l]=await Promise.all([e.arrayBuffer(),t.arrayBuffer(),n.arrayBuffer(),o.arrayBuffer()]);Ue=await a.decodeAudioData(i),xn=await a.decodeAudioData(s),je=await a.decodeAudioData(r),Ke=await a.decodeAudioData(l),xa(),wa(),on=!0,Gn(),Yo()}catch(e){console.warn("Failed to load ambient sounds:",e)}}function xa(){!je||!a||(N=a.createBufferSource(),N.buffer=je,N.loop=!0,N.playbackRate.value=T.humRate,E=a.createGain(),E.gain.value=.12*T.humGain,N.connect(E),E.connect(I()),N.start())}function wa(){!Ke||!a||(z=a.createBufferSource(),z.buffer=Ke,z.loop=!0,w=a.createGain(),w.gain.value=0,z.connect(w),Ve??=a.createStereoPanner(),Ve.disconnect(),w.connect(Ve),Ve.connect(I()),z.start())}function ba(){!je||!a||(an(N),N=a.createBufferSource(),N.buffer=je,N.loop=!0,N.playbackRate.value=T.humRate,E||(E=a.createGain(),E.connect(I())),E.gain.value=.12*T.humGain,N.connect(E),N.start())}function Ma(){!Ke||!a||(an(z),z=a.createBufferSource(),z.buffer=Ke,z.loop=!0,w||(w=a.createGain(),w.connect(I())),w.gain.value=0,z.connect(w),z.start())}async function Da(){try{const t=await(await fetch("/sounds/kids-laugh.mp3")).arrayBuffer();_t=await a.decodeAudioData(t)}catch(e){console.warn("Failed to load kids laughing sound:",e)}}function Aa(e,t){if(!E||!e)return;if(T.humGain===0){E.gain.setTargetAtTime(0,a.currentTime,.1);return}if(t.length===0)return;let n=1/0;const o=e.position,i=5,s=i*i;for(const c of t){if(!c.userData.powered)continue;const f=c.userData.worldPosition,p=o.distanceToSquared(f);if(p<n&&(n=p),n<=s*.04)break}const r=Math.sqrt(n),u=(.015+Math.max(0,1-r/i)*.45)*T.humGain;E.gain.setTargetAtTime(u,a.currentTime,.1)}function Ea(e,t){if(!w||!e||t.length===0)return w&&w.gain.setTargetAtTime(0,a.currentTime,.1),1/0;let n=1/0,o=null;const i=e.position,s=Ge*Ge;for(const u of t){const c=i.distanceToSquared(u);c<n&&(n=c,o=u)}const r=n>s?Ge:Math.sqrt(n),l=za(r);if(o&&Ve){const u=Math.atan2(o.x-i.x,-(o.z-i.z))+e.rotation.y;Ve.pan.setTargetAtTime(Math.sin(u)*.85,a.currentTime,.1)}return w.gain.setTargetAtTime(l,a.currentTime,.1),r}function Pa(){an(z),z=null,w&&(w.gain.value=0)}function Fo(e){if(!a)return;const t=a.currentTime,n=t+e;E&&(E.gain.setValueAtTime(E.gain.value,t),E.gain.linearRampToValueAtTime(0,n)),w&&(w.gain.setValueAtTime(w.gain.value,t),w.gain.linearRampToValueAtTime(0,n)),U&&(U.gain.setValueAtTime(U.gain.value,t),U.gain.linearRampToValueAtTime(0,n));for(const o of[ne,K])o&&(o.gain.cancelScheduledValues(t),o.gain.setValueAtTime(o.gain.value,t),o.gain.linearRampToValueAtTime(0,n));A&&(A.gain.setValueAtTime(A.gain.value,t),A.gain.linearRampToValueAtTime(0,n)),setTimeout(()=>{Oo()},e*1e3)}function Oo(){N=Ce(N),z=Ce(z),X=Ce(X),Ee=!1,on=!1,jo(),Un(),E&&(E.gain.value=0),w&&(w.gain.value=0),U&&(U.gain.value=0),A&&(A.gain.value=0)}function Go(){a&&(Oo(),fe=0,ae&&(ae.curve=mt(0)),O&&(O.frequency.value=22e3,O.Q.value=1),De&&(De.delayTime.value=0),Ae&&(Ae.gain.value=0),Pe&&(Pe.gain.value=1))}function Ca(){a&&(A&&(A.gain.value=On),je&&ba(),Ke&&Ma(),on=!0,Gn(),Yo())}function Ra(){if(a)for(const[e,t]of[[480,0],[620,.16],[440,.32]]){const n=a.createOscillator(),o=a.createGain();n.frequency.value=e;const i=a.currentTime+t;o.gain.setValueAtTime(0,i),o.gain.linearRampToValueAtTime(.08,i+.01),o.gain.exponentialRampToValueAtTime(.001,i+.15),n.connect(o),o.connect(I()),n.start(i),n.stop(i+.16),n.addEventListener("ended",()=>{n.disconnect(),o.disconnect()})}}function ka(e,t=0){if(!a||a.state!=="running")return;if(t>.05){Xa(e,Math.min(1,t));return}if(T.steps==="barefoot"){Ya(e);return}if(!Ue)return;const n=a.createBufferSource(),o=a.createGain();n.buffer=Ue,n.playbackRate.value=e?1.15:.9,o.gain.setValueAtTime(e?.16:.1,a.currentTime),o.gain.exponentialRampToValueAtTime(.001,a.currentTime+.23);let i=null;T.stepLowpass>0?(i=a.createBiquadFilter(),i.type="lowpass",i.frequency.value=T.stepLowpass,n.connect(i),i.connect(o)):n.connect(o),o.connect(I()),n.start(0,0,Math.min(.25,Ue.duration)),n.addEventListener("ended",()=>{n.disconnect(),i?.disconnect(),o.disconnect()})}function La(e){On=e,A&&a&&A.gain.setTargetAtTime(e,a.currentTime,.05)}function Uo(){a?.state==="running"&&a.suspend()}function Ia(e){if(!e||!a||!Ue||!T.ambientSteps)return;a.state==="suspended"&&a.resume();const t=a.createBufferSource();t.buffer=Ue;const n=a.createStereoPanner();n.pan.value=d(-1,1);const o=a.createGain();o.gain.value=d(.3,.8);const i=a.createBiquadFilter();i.type="lowpass",i.frequency.value=d(600,1400),t.connect(i),i.connect(o),o.connect(n),n.connect(I()),t.start()}function mt(e){const t=Math.round(e);if(un.has(t))return un.get(t);const n=44100,o=new Float32Array(n),i=Math.PI/180;for(let s=0;s<n;s++){const r=s*2/n-1;o[s]=(3+e)*r*20*i/(Math.PI+e*Math.abs(r))}return un.set(t,o),o}function Ba(){!_t||!a||Ee||(Ee=!0,X=a.createBufferSource(),X.buffer=_t,X.loop=!0,U=a.createGain(),U.gain.value=.15,xe=a.createWaveShaper(),xe.curve=mt(0),xe.oversample="4x",F=a.createBiquadFilter(),F.type="bandpass",F.frequency.value=1e3,F.Q.value=2,ze=a.createDelay(),ze.delayTime.value=.1,Fe=a.createGain(),Fe.gain.value=.2,X.connect(xe),xe.connect(F),F.connect(U),F.connect(ze),ze.connect(Fe),Fe.connect(U),U.connect(I()),X.start())}function qo(){X&&(X=Ce(X)),Ee=!1}function _a(e,t){const n=t>=0?me[t]:e;if($a(n),T.lowSanityVoice!=="none"){if(T.lowSanityVoice==="whispers"){ts(n);return}Na(n)}}function Na(e){if(e<=50&&_t&&!Ee&&Ba(),e>50&&Ee&&qo(),!Ee||!a)return;const t=1-e/50;if(U){const n=.15+t*.5;U.gain.setTargetAtTime(n,a.currentTime,.3)}if(xe){const n=t*50;xe.curve=mt(n)}if(F&&(e<=20?(F.type="lowpass",F.frequency.setTargetAtTime(600+(1-t)*400,a.currentTime,.3),F.Q.setTargetAtTime(5+t*10,a.currentTime,.3)):(F.type="bandpass",F.frequency.setTargetAtTime(800+(1-t)*400,a.currentTime,.3),F.Q.setTargetAtTime(2+t*5,a.currentTime,.3))),ze&&ze.delayTime.setTargetAtTime(.1+t*.15,a.currentTime,.3),Fe&&Fe.gain.setTargetAtTime(.2+t*.3,a.currentTime,.3),X){const n=1-t*.3;X.playbackRate.setTargetAtTime(n,a.currentTime,.3)}}function Va(e,t,n){if(!e||!a||!xn)return d(15e3,4e4);a.state==="suspended"&&a.resume();const o=n>=0?me[n]:t;if(T.ambientBell&&he()<.3)return ns(),d(15e3,4e4);if(!T.ambientDoor)return d(15e3,4e4);const i=a.createBufferSource();i.buffer=xn;const s=a.createStereoPanner();s.pan.value=d(-1,1);const r=a.createGain();r.gain.value=d(.2,.6);const l=a.createBiquadFilter();return l.type="lowpass",l.frequency.value=d(400,1e3),i.connect(l),l.connect(r),r.connect(s),s.connect(I()),i.start(),o<=50?d(25e3,6e4):d(15e3,4e4)}function an(e){if(e)try{e.stop()}catch(t){console.warn("Failed to stop audio source cleanly:",t)}}function Ce(e){return an(e),null}function za(e){return e>Ge?0:e<=rn?1:(1-(e-rn)/(Ge-rn))**3}function Fa(e={}){jo(),Un(),qo(),T={...zo,...e},T.music&&a&&Xo(T.music.url),T.stepSprite&&a&&Ga(T.stepSprite),Wa()}function Oa(e,{count:t,slot:n}){const o=e.getChannelData(0),i=Math.floor(n*e.sampleRate),s=[];for(let r=0;r<t;r++){const l=r*i,u=Math.min(o.length,l+i);let c=0;for(let p=l;p<u;p++)c=Math.max(c,Math.abs(o[p]));let f=l;for(;f<u&&Math.abs(o[f])<c*.08;)f++;s.push(Math.max(l,f-Math.floor(.004*e.sampleRate))/e.sampleRate)}return s}async function Ga(e){if(!at.has(e.url)){at.set(e.url,null);try{const t=await fetch(e.url),n=await a.decodeAudioData(await t.arrayBuffer());at.set(e.url,{buffer:n,onsets:Oa(n,e)})}catch(t){at.delete(e.url),console.warn("Failed to load footstep recordings:",t)}}}function Ua(e,t,{buffer:n,onsets:o}){let i=Math.floor(d(0,o.length));i===io&&(i=(i+1)%o.length),io=i;const s=a.createBufferSource(),r=a.createGain(),l=a.createStereoPanner();s.buffer=n,s.playbackRate.value=e?d(1.04,1.14):d(.94,1.05),r.gain.value=(e?.34:.25)*d(.8,1.1),l.pan.value=We*d(.05,.14),We=-We,s.connect(r),r.connect(l),l.connect(I()),s.start(a.currentTime,o[i],(i+1)*t.slot-o[i]-.005),s.addEventListener("ended",()=>{s.disconnect(),r.disconnect(),l.disconnect()})}function Wo(e){let t=e>>>0||1;return()=>(t^=t<<13,t>>>=0,t^=t>>>17,t^=t<<5,t>>>=0,t/2147483648-1)}function qa(e){const t=Math.floor(a.sampleRate*e),n=a.createBuffer(2,t,a.sampleRate);for(let o=0;o<2;o++){const i=n.getChannelData(o),s=Wo(2654435769+o*7919);let r=0;for(let l=0;l<t;l++){const u=l/t;r+=(s()-r)*(.8-u*.62),i[l]=r*Math.exp(-6.4*u)}for(const[l,u]of[[.043,.5],[.071,.38],[.118,.3],[.163,.2]]){const c=Math.floor((l+o*.009)*a.sampleRate);c<t&&(i[c]+=u)}}return n}function Wa(){if(!a||!O)return;const e=T.reverb;if(!e){ye&&(ye.gain.value=0);return}ye||(ye=a.createGain(),yt=a.createConvolver(),O.connect(ye),ye.connect(yt),yt.connect(A)),fn.has(e.seconds)||fn.set(e.seconds,qa(e.seconds)),yt.buffer=fn.get(e.seconds),ye.gain.value=e.gain??.4}function Ho(){if(!Tt){const e=a.sampleRate;Tt=a.createBuffer(1,e,a.sampleRate);const t=Tt.getChannelData(0),n=Wo(1374496523);for(let o=0;o<e;o++)t[o]=n()}return Tt}function Yo(){a&&T.water&&(wn=a.currentTime+d(1,4))}function ao(e,{type:t,from:n,to:o=n,q:i=1,level:s,attack:r,length:l,pan:u=0}){const c=a.createBufferSource(),f=a.createBiquadFilter(),p=a.createGain(),h=a.createStereoPanner();c.buffer=Ho(),f.type=t,f.Q.value=i,f.frequency.setValueAtTime(n,e),o!==n&&f.frequency.exponentialRampToValueAtTime(o,e+l),p.gain.setValueAtTime(1e-4,e),p.gain.exponentialRampToValueAtTime(s,e+r),p.gain.exponentialRampToValueAtTime(1e-4,e+l),h.pan.value=u,c.connect(f),f.connect(p),p.connect(h),h.connect(I()),c.start(e,d(0,.4),l+.05),c.addEventListener("ended",()=>{c.disconnect(),f.disconnect(),p.disconnect(),h.disconnect()})}function Ha(e,{from:t,to:n,level:o,attack:i,length:s,pan:r=0}){const l=a.createOscillator(),u=a.createGain(),c=a.createStereoPanner();l.frequency.setValueAtTime(t,e),l.frequency.exponentialRampToValueAtTime(n,e+s),u.gain.setValueAtTime(1e-4,e),u.gain.exponentialRampToValueAtTime(o,e+i),u.gain.exponentialRampToValueAtTime(1e-4,e+s),c.pan.value=r,l.connect(u),u.connect(c),c.connect(I()),l.start(e),l.stop(e+s+.02),l.addEventListener("ended",()=>{l.disconnect(),u.disconnect(),c.disconnect()})}let We=1;function so(e,t,n,o,i){ao(e,{type:"lowpass",from:n,q:.9,level:t,attack:.008,length:.12,pan:i}),ao(e,{type:"bandpass",from:o,q:1,level:t*.42,attack:.004,length:.06,pan:i})}function Ya(e){const t=T.stepSprite&&at.get(T.stepSprite.url);if(t){Ua(e,T.stepSprite,t);return}const n=a.currentTime,o=(e?1.35:1)*d(.8,1.1),i=We*d(.05,.14);We=-We;const s=e?d(.03,.045):d(.055,.085);so(n,.55*o,d(230,300),d(650,850),i),so(n+s,.8*o,d(320,420),d(900,1250),i)}function Xa(e,t){const n=a.currentTime,o=e?1.4:1,i=d(-.3,.3);ja(n,.12*o*(.65+t*.4),i,d(2200,2900)-t*1200,.16+t*.1);const s=Math.round(d(4,7)+t*3);for(let r=0;r<s;r++){const l=d(420,1300)*(1-t*.35);Ha(n+d(.04,.3+t*.18),{from:l,to:l*d(1.35,1.9),level:d(.02,.045)*o,attack:.004,length:d(.025,.06),pan:i+d(-.2,.2)})}Nt(n+d(.22,.36),.5),he()<.6&&Nt(n+d(.38,.6),.4)}function Nt(e,t=1){const n=a.createOscillator(),o=a.createGain(),i=a.createStereoPanner(),s=d(650,1900),r=d(.05,.11);n.frequency.setValueAtTime(s,e),n.frequency.exponentialRampToValueAtTime(s*d(1.5,2.4),e+r*.6),o.gain.setValueAtTime(1e-4,e),o.gain.exponentialRampToValueAtTime(d(.02,.06)*t,e+.004),o.gain.exponentialRampToValueAtTime(1e-4,e+r),i.pan.value=d(-.9,.9),n.connect(o),o.connect(i),i.connect(I()),n.start(e),n.stop(e+r+.02),n.addEventListener("ended",()=>{n.disconnect(),o.disconnect(),i.disconnect()})}function ja(e,t,n,o,i){const s=a.createBufferSource(),r=a.createBiquadFilter(),l=a.createGain(),u=a.createStereoPanner();s.buffer=Ho(),r.type="bandpass",r.Q.value=.7,r.frequency.setValueAtTime(o,e),r.frequency.exponentialRampToValueAtTime(o*.3,e+i),l.gain.setValueAtTime(1e-4,e),l.gain.exponentialRampToValueAtTime(t,e+.018),l.gain.exponentialRampToValueAtTime(1e-4,e+i),u.pan.value=n,s.connect(r),r.connect(l),l.connect(u),u.connect(I()),s.start(e,d(0,.5),i+.05),s.addEventListener("ended",()=>{s.disconnect(),r.disconnect(),l.disconnect(),u.disconnect()});const c=a.createOscillator(),f=a.createGain();c.frequency.setValueAtTime(150,e),c.frequency.exponentialRampToValueAtTime(60,e+.16),f.gain.setValueAtTime(1e-4,e),f.gain.exponentialRampToValueAtTime(t*.7,e+.02),f.gain.exponentialRampToValueAtTime(1e-4,e+.2),c.connect(f),f.connect(u),c.start(e),c.stop(e+.22),c.addEventListener("ended",()=>{c.disconnect(),f.disconnect()})}function Ka(){if(!a||!T.water||a.state!=="running")return;const e=a.currentTime;e<wn||(Nt(e+.02),he()<.35&&Nt(e+d(.12,.3)),wn=e+d(1.2,6.5))}async function Xo(e){if(!Oe.has(e)){Oe.set(e,null);try{const t=await fetch(e);Oe.set(e,await a.decodeAudioData(await t.arrayBuffer())),Gn()}catch(t){Oe.delete(e),console.warn("Failed to load level music:",t)}}}function Qa(){const e=a.sampleRate*4,t=a.createBuffer(1,e,a.sampleRate),n=t.getChannelData(0);for(let o=0;o<e;o++){const i=(he()-.5)*.05,s=he()<6e-4?(he()-.5)*1.6:0;n[o]=i+s}return t}function Za(){if(be)return;be=a.createBiquadFilter(),be.type="highpass",be.frequency.value=260;const e=a.createBiquadFilter();e.type="lowpass",e.frequency.value=3400,e.Q.value=.9,ne=a.createGain(),ne.gain.value=0,be.connect(e),e.connect(ne),ne.connect(I())}function Gn(){if(!a||!on||J||!T.music)return;const e=Oe.get(T.music.url);if(!e){Oe.has(T.music.url)||Xo(T.music.url);return}Za(),no??=Qa(),J=a.createBufferSource(),J.buffer=e,J.loop=!0,J.connect(be),we=a.createBufferSource(),we.buffer=no,we.loop=!0,we.connect(be);const t=a.currentTime;ne.gain.cancelScheduledValues(t),ne.gain.setValueAtTime(0,t),ne.gain.linearRampToValueAtTime(T.music.gain??.2,t+3),J.start(t,d(0,e.duration*.8)),we.start(t)}function jo(){J=Ce(J),we=Ce(we),ne&&(ne.gain.value=0)}function $a(e){if(!J)return;const t=e>50?0:1-e/50;J.playbackRate.setTargetAtTime(1-t*.16,a.currentTime,1.2)}function Ja(){const e=a.sampleRate*2,t=a.createBuffer(1,e,a.sampleRate),n=t.getChannelData(0);let o=0;for(let i=0;i<e;i++){const s=he()*2-1;o=(o+s*.08)*.97,n[i]=s*.65+o}return t}function es(){oo??=Ja(),ee=a.createBufferSource(),ee.buffer=oo,ee.loop=!0,_e=a.createBiquadFilter(),_e.type="bandpass",_e.Q.value=4,Ne=a.createBiquadFilter(),Ne.type="bandpass",Ne.Q.value=6,K=a.createGain(),K.gain.value=0,Et=a.createStereoPanner(),ee.connect(_e),ee.connect(Ne),_e.connect(K),Ne.connect(K),K.connect(Et),Et.connect(I()),ee.start(),Pt=a.currentTime+d(1,3),it=0}function Un(){ee=Ce(ee),K?.disconnect(),K=null}function ts(e){if(!a)return;if(e>50){ee&&Un();return}ee||es();const t=a.currentTime;if(t<Pt)return;const n=1-e/50;if(it<=0){it=Math.floor(d(3,10));const u=he()<.5?-1:1;Et.pan.setValueAtTime(u*d(.45,.95),t)}const o=Math.max(t,Pt),i=d(.03,.08),s=d(.1,.32),r=(.06+n*.14)*d(.6,1);_e.frequency.setValueAtTime(d(700,1500),o),Ne.frequency.setValueAtTime(d(2200,4200),o),K.gain.setValueAtTime(1e-4,o),K.gain.linearRampToValueAtTime(r,o+i),K.gain.exponentialRampToValueAtTime(1e-4,o+i+s),it--;const l=it>0?d(.04,.16):d(2.5,9)*(1-n*.6);Pt=o+i+s+l}function ns(){const e=a.currentTime,t=a.createStereoPanner();t.pan.value=d(-.9,.9);const n=a.createBiquadFilter();n.type="lowpass",n.frequency.value=d(1800,3200);const o=d(.05,.11);n.connect(t),t.connect(I());for(const[i,s]of[[1046.5,1],[2093,.35],[2637,.2]]){const r=a.createOscillator(),l=a.createGain();r.frequency.value=i,l.gain.setValueAtTime(1e-4,e),l.gain.exponentialRampToValueAtTime(o*s,e+.01),l.gain.exponentialRampToValueAtTime(1e-4,e+2.4),r.connect(l),l.connect(n),r.start(e),r.stop(e+2.5),r.addEventListener("ended",()=>{r.disconnect(),l.disconnect()})}setTimeout(()=>{n.disconnect(),t.disconnect()},2600)}let bn=null,Mn=null,oe=null,qn=!1,ro=!1;function os(){const e=document.getElementById("field-hud"),t=document.createElement("div");t.className="field-sanity",t.innerHTML='<label>SANITY <meter id="sanity-meter" min="0" max="100" value="100"></meter><span id="sanity-value">100%</span></label>',oe=document.createElement("div"),oe.className="phone-prompt",oe.hidden=!0,e.append(t,oe),bn=document.getElementById("sanity-meter"),Mn=document.getElementById("sanity-value"),Qo(!1)}function Wn(e){bn&&(bn.value=e,Mn.textContent=`${Math.ceil(e)}%`,Mn.classList.toggle("critical",e<30))}function is(e,t){oe&&(oe.hidden=!qn||e>tn||t)}function as(){qn=!0}function Ko(){qn=!1,oe&&(oe.hidden=!0)}function Qo(e){ro=e,oe&&(oe.textContent=ro?"Tap ANSWER to connect this line":"[ E ]  CONNECT THIS LINE")}function ss(e){Wn(e)}const Zo=new Ki,lo=new At,He=new ge,Vt=new P,zt=new P,ke=new ge,rs=[],ls=3,cs=x/3,us=1.2;function fs(e,t,n){const o=new Fn,i=new Qi({color:16711680,transparent:!0,opacity:.15,side:No,depthWrite:!1}),s=3,r=x/2,l=new to(x,s),u=new to(x,s),c=new ot(l,i);c.position.set(0,s/2,r),o.add(c);const f=new ot(l,i);f.position.set(0,s/2,-r),f.rotation.y=Math.PI,o.add(f);const p=new ot(u,i);p.position.set(r,s/2,0),p.rotation.y=-Math.PI/2,o.add(p);const h=new ot(u,i);h.position.set(-r,s/2,0),h.rotation.y=Math.PI/2,o.add(h);for(const g of o.children)g.userData.ownsGeometry=!0,g.userData.ownsMaterial=!0;return o.position.set(e*x,0,t*x),o.visible=n,o}function ds(e,t,n){e.userData.border=n,e.userData.lightPanels=t.lightPanels,e.userData.phoneMeshes=t.phoneMeshes,e.userData.phonePositions=t.phonePositions,e.userData.raycastTargets=t.raycastTargets,e.userData.walls=t.walls}function ps(e,t,n,o,i){t.push(...e.walls),n.push(...e.lightPanels),o.push(...e.phonePositions),i.push(...e.raycastTargets)}function ms(e,t,n,o,i,s,r,l,u,c,f,p=0){const h=new Fn,g=Ti();e.buildChunk({cx:t,cz:n,group:h,state:g,debugMode:i,debugNormals:s,phoneSeed:p}),h.position.set(t*x,0,n*x),o.add(h),h.userData.fixtureLighting=e.createLightingContext(t,n),Si(h,h.userData.fixtureLighting);const y=fs(t,n,i);return o.add(y),r.push(y),ds(h,g,y),ps(g,l,u,c,f),h}function hs(e,t){const n=e*x,o=t*x,i=x/2;return Vt.set(n-i,0,o-i),zt.set(n+i,3,o+i),He.min.copy(Vt),He.max.copy(zt),Zo.intersectsBox(He)}function vs(e,t,n,o,i){const s=Math.abs(e-n),r=Math.abs(t-o);return s<=i&&r<=i}function gs(e,t,n,o,i){const s=Math.abs(e-n),r=Math.abs(t-o);return s<=i&&r<=i}function ys(e,t,n,o){const i=new Set;for(let s=e-o;s<=e+o;s++)for(let r=t-o;r<=t+o;r++){const l=vs(s,r,e,t,n),u=hs(s,r),c=gs(s,r,e,t,o);(l||u&&c)&&i.add(`${s},${r}`)}return i}function Ts(e,t,n,o,i,s,r,l,u,c,f,p){let h=!1;for(const g of e){if(o.has(g))continue;const[y,v]=g.split(",").map(Number);o.set(g,ms(t,y,v,n,i,s,r,l,u,c,f,p)),h=!0}return h}function $e(e,t){for(const n of t){const o=e.indexOf(n);o!==-1&&e.splice(o,1)}}function co(e){e.isInstancedMesh&&e.dispose(),e.userData.ownsGeometry&&e.geometry.dispose(),e.userData.ownsMaterial&&e.material.dispose()}function $o(e){e.traverse(co),e.userData.border&&e.userData.border.traverse(co)}function Ss(e,t,n,o,i,s,r,l,u){e.remove(n),o.delete(t),$o(n),$e(s,n.userData.walls||[]),$e(r,n.userData.lightPanels||[]),$e(l,n.userData.phonePositions||[]),$e(u,n.userData.raycastTargets||[]),n.userData.border&&(e.remove(n.userData.border),$e(i,[n.userData.border]))}function xs(e,t,n,o,i,s,r,l,u,c,f,p={}){const h=Math.floor((t.position.x+x/2)/x),g=Math.floor((t.position.z+x/2)/x),y=p.renderDist??gi,v=p.preloadDist??yi;let b=!1;t.updateMatrixWorld(),lo.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse),Zo.setFromProjectionMatrix(lo);const M=ys(h,g,y,v);b=Ts(M,e,n,o,i,s,r,l,u,c,f,p.phoneSeed??0);for(const[C,$]of o.entries())if(!M.has(C)){const ce=new Set;$.traverse(ue=>{(ue.isLine||ue.isLineSegments)&&ce.add(ue)});for(let ue=s.length-1;ue>=0;ue--)ce.has(s[ue])&&s.splice(ue,1);Ss(n,C,$,o,r,l,u,c,f),b=!0}return{changed:b,playerChunkX:h,playerChunkZ:g}}function Jo(e,t){return`${e},${t}`}function pe(e,t){return Math.floor(e/t)}function ws(e,t,n,o){const i=Jo(t,n);let s=e.cells.get(i);s||(s=[],e.cells.set(i,s)),s.push(o)}function bs(e=cs){return{cellSize:e,cells:new Map}}function ei(e,t){e.cells.clear();for(const n of t){const o=n.userData.worldBox,i=pe(o.min.x,e.cellSize),s=pe(o.max.x,e.cellSize),r=pe(o.min.z,e.cellSize),l=pe(o.max.z,e.cellSize);for(let u=i;u<=s;u++)for(let c=r;c<=l;c++)ws(e,u,c,n)}}function Hn(e,t,n=[]){n.length=0;const o=new Set,i=pe(t.min.x,e.cellSize),s=pe(t.max.x,e.cellSize),r=pe(t.min.z,e.cellSize),l=pe(t.max.z,e.cellSize);for(let u=i;u<=s;u++)for(let c=r;c<=l;c++){const f=e.cells.get(Jo(u,c));if(f)for(const p of f)o.has(p)||(o.add(p),n.push(p))}return n}function Ms(e,t,n,o,i,s=[]){return Vt.set(Math.min(t,o),0,Math.min(n,i)),zt.set(Math.max(t,o),ls,Math.max(n,i)),He.min.copy(Vt),He.max.copy(zt),Hn(e,He,s)}function Yn(e,t,n,o,i,s=null){const r=n-e,l=o-t,u=Math.hypot(r,l);if(u<.01)return!0;const c=r/u,f=l/u,p=s?Ms(s,e,t,n,o,rs):i;for(const h of p){if(ke.copy(h.userData.worldBox),ke.max.y<us)continue;const g=ke.min.x,y=ke.max.x,v=ke.min.z,b=ke.max.z;let M=0,C=u;if(Math.abs(c)>1e-4){const $=(g-e)/c,ce=(y-e)/c;M=Math.max(M,Math.min($,ce)),C=Math.min(C,Math.max($,ce))}else if(e<g||e>y)continue;if(Math.abs(f)>1e-4){const $=(v-t)/f,ce=(b-t)/f;M=Math.max(M,Math.min($,ce)),C=Math.min(C,Math.max($,ce))}else if(t<v||t>b)continue;if(M<=C&&M<u&&C>0)return!1}return!0}const ti=2.2,St=new ge,xt=new P,dn=new P;function Ds(e){return/Leg/.test(e)?"legs":/LeftArm|LeftFinger|LeftHand/.test(e)?"leftArm":/RightArm|RightFinger/.test(e)?"rightArm":/Head/.test(e)?"head":"torso"}function As(e){e.updateMatrixWorld(!0),St.setFromObject(e,!0),St.getSize(xt),St.getCenter(dn);const t=ti/xt.y,n=new At().makeScale(t,t,t);n.multiply(new At().makeTranslation(-dn.x,-St.min.y,-dn.z));const o=new Zi({uniforms:Io.clone(cn.uniforms),vertexShader:cn.vertexShader,fragmentShader:cn.fragmentShader,side:No}),i=new Fn,s=[];return e.traverse(r=>{if(!r.isMesh)return;const l=r.geometry.clone();l.applyMatrix4(new At().multiplyMatrices(n,r.matrixWorld));const u=new ot(l,o);u.name=r.name,u.castShadow=!0,l.computeBoundingSphere(),l.boundingSphere.radius+=.4,i.add(u),s.push({mesh:u,region:Ds(r.name),rest:Float32Array.from(l.attributes.position.array)})}),i.userData.parts=s,i.userData.distortionMaterial=o,i.userData.halfWidth=Math.hypot(xt.x*t/2,xt.z*t/2)+.4,i.userData.animation="idle",i.userData.walkBlend=0,i.userData.stride=0,i.visible=!1,i}function Es(e,t,n,o){const{mesh:i,region:s,rest:r}=e,l=i.geometry.attributes.position,u=s==="leftArm"||s==="rightArm",f=(s==="leftArm"?1:-1)*(Math.sin(n)*.13*o+Math.sin(t*1.2)*.016),p=Math.sin(t*.72)*.09,h=Math.sin(t*1.2)*.012;for(let g=0;g<l.count;g++){let y=r[g*3],v=r[g*3+1],b=r[g*3+2];if(u){const C=v-1.84;v=1.84+C*Math.cos(f)-b*Math.sin(f),b=C*Math.sin(f)+b*Math.cos(f)}else if(s==="legs"){const M=Re.clamp(1-v/1.04,0,1),C=n+(y<-.055?0:Math.PI);b+=Math.sin(C)*.21*M*o,v+=Math.max(0,Math.cos(C))*.1*M*o}else if(s==="head"){const M=v-1.88;y=y*Math.cos(p)-M*Math.sin(p),v=1.88+r[g*3]*Math.sin(p)+M*Math.cos(p)}y+=h*Re.clamp(v/ti,0,1),l.setXYZ(g,y,Math.max(0,v),b)}l.needsUpdate=!0,i.geometry.computeVertexNormals()}function Ps(e,t,n,o){const i=e.userData;i.walkBlend=Re.damp(i.walkBlend,o>0?1:0,7,n),i.stride+=o*n*9,i.animation=o>0?"walk":"idle";for(const s of i.parts)Es(s,t,i.stride,i.walkBlend);i.distortionMaterial.uniforms.time.value=t}const uo=Ei,Cs=8e3;let G=null,lt=!1,Ct=!1,st=0,Ft=0,Dn=0,An=0;const Rs=new P,ks=new ge,En=new P,Ls=new ge,Is=new P,Bs=[],Le=new P,_s=new P(0,1,0);function Ns(e=[]){Ot(e),Ct=!1,st=0,Ft=0,Dn=0,An=0}function Pn(e,t,n,o,i){const r=n+.3,l=e-r,u=e+r,c=t-r,f=t+r,p=i?Hn(i,Ls.setFromCenterAndSize(En.set(e,1.5,t),Is.set(r*2,3,r*2)),Bs):o;for(const h of p){const g=h.userData.worldBox??ks.setFromObject(h);if(u>g.min.x&&l<g.max.x&&f>g.min.z&&c<g.max.z)return!0}return!1}function ni(e,t,n,o,i){i.forEach(s=>{s&&s.userData.darknessUniforms&&(s.userData.darknessUniforms.entityWorldPos.value.copy(e),s.userData.darknessUniforms.entityVisible.value=t?1:0,s.userData.darknessUniforms.darknessRadius.value=n,s.userData.darknessUniforms.darknessIntensity.value=o)})}function Ot(e){G&&(G.visible=!1),lt=!1,ni(Rs,!1,0,0,e)}function Vs(e,t,n,o,i,s,r,l){G||(G=As(n)),G.parent!==i&&i.add(G);const u=o.position;for(let c=0;c<24;c++){if(o.getWorldDirection(Le),Le.y=0,Le.lengthSq()<.001)return!1;Le.normalize().applyAxisAngle(_s,d(-.45,.45));const f=d(e,t),p=u.x+Le.x*f,h=u.z+Le.z*f;if(Yn(u.x,u.z,p,h,s,r)&&!Pn(p,h,G.userData.halfWidth,s,r))return G.position.set(p,l?l(p,h):0,h),G.rotation.set(0,Math.atan2(u.x-p,u.z-h),0),G.userData.walkBlend=0,G.userData.stride=0,G.visible=!0,lt=!0,!0}return!1}function fo(e,t,n,o,i,s,r,l){const u=o.position,c=G,f=u.x-c.position.x,p=u.z-c.position.z,h=Math.hypot(f,p);if(h<Sn||!Yn(u.x,u.z,c.position.x,c.position.z,i,r)||Pn(c.position.x,c.position.z,c.userData.halfWidth,i,r)){Ot(s);return}let g=e-Ft>1800?.35+n*.5:0;const y=Math.min(g*t,Math.max(0,h-Sn-.1)),v=c.position.x+f/h*y,b=c.position.z+p/h*y;y===0||Pn(v,b,c.userData.halfWidth,i,r)?g=0:(c.position.x=v,c.position.z=b,l&&(c.position.y=l(v,b))),c.rotation.set(0,Math.atan2(f,p),0),Ps(c,e/1e3,t,g),c.userData.distortionMaterial.uniforms.glitchIntensity.value=.3+n*.4,En.set(c.position.x,c.position.y+1,c.position.z),ni(En,!0,4+n*3,.5+n*.4,s)}function zs(e,t,n,o,i,s,r,l,u,c=performance.now(),f=null){if(!e||!t||!r)return;const p=u>=0?me[u]:l,h=Re.clamp((c-An)/1e3,0,.1);if(An=c,p>uo){lt&&Ot(s),Ct=!1;return}Ct||(Ct=!0,st=c+Cs);const g=Re.clamp(1-p/uo,0,1);if(lt){c-Ft>=Dn?Ot(s):fo(c,h,g,t,o,s,i,f),lt||(st=c+d(1e4,18e3)*(1-g*.55));return}if(c<st)return;st=c+d(3e3,5e3);const y=Sn+3+(1-g)*4;Vs(y,y+10,e,t,n,o,i,f)&&(Ft=c,Dn=d(6e3,9e3)+g*3e3,fo(c,0,g,t,o,s,i,f))}let Gt=!1,Ut=!1,qt=!1,Wt=!1,Ht=!1,Yt=!1,Qe={x:0,y:0},ct=!1,Te=null,Se=null,wt={x:0,y:0},po=!1,mo=!1,pn=!0,ho=!1,vo=null;function Fs(){return{moveForward:Gt,moveBackward:Ut,moveLeft:qt,moveRight:Wt,sprint:Ht}}function Os(){return Qe}function Gs(){return ct}function ve(){return Yt}function ft(){Ht=!1,Te=null,Se=null,Gt=!1,Ut=!1,qt=!1,Wt=!1,Qe={x:0,y:0},ct=!1}function Us(){return Yt=window.matchMedia("(pointer: coarse)").matches||/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent),Yt}function qs(e,t,n,o){po||(po=!0,document.addEventListener("keydown",i=>{i.target.closest("input, select, button")||((i.code==="ShiftLeft"||i.code==="ShiftRight")&&(Ht=!0),i.code==="KeyF"&&!i.repeat&&o?.(),(i.code==="KeyW"||i.code==="ArrowUp")&&(Gt=!0),i.code==="KeyA"&&(qt=!0),i.code==="KeyS"&&(Ut=!0),i.code==="KeyD"&&(Wt=!0),i.code==="KeyO"&&e&&e(),i.code==="KeyN"&&t&&t(-1),i.code==="KeyM"&&t&&t(1),i.code==="KeyE"&&!i.repeat&&n&&n())}),document.addEventListener("keyup",i=>{(i.code==="ShiftLeft"||i.code==="ShiftRight")&&(Ht=!1),(i.code==="KeyW"||i.code==="ArrowUp")&&(Gt=!1),i.code==="KeyA"&&(qt=!1),i.code==="KeyS"&&(Ut=!1),i.code==="KeyD"&&(Wt=!1)}))}function Ws(e,t,n){mo||(mo=!0,globalThis.addEventListener("blur",ft),document.addEventListener("pointerlockchange",()=>{ft(),pn=!0}),e.domElement.addEventListener("mousedown",()=>{Yt||e.domElement.requestPointerLock()?.catch(o=>console.warn("Mouse capture unavailable.",o)),n&&n()}),document.addEventListener("mousemove",o=>{if(document.pointerLockElement===e.domElement){if(pn){pn=!1;return}t.rotation.order="YXZ",t.rotation.y-=o.movementX*.002*W.sensitivity,t.rotation.x-=o.movementY*.002*W.sensitivity,t.rotation.x=Math.max(-Math.PI/2,Math.min(Math.PI/2,t.rotation.x))}}))}function Hs(e,t,n){const o=document.getElementById("touch-controls"),i=document.getElementById("joystick-zone"),s=document.getElementById("joystick-stick"),r=document.getElementById("joystick-base"),l=document.getElementById("look-zone");if(!o||(o.classList.add("active"),ho))return;ho=!0;const c=r.getBoundingClientRect().width/2-25;vo=()=>{t&&t()},document.addEventListener("touchstart",vo,{once:!0}),i.addEventListener("touchstart",y=>{if(y.preventDefault(),Te!==null)return;const v=y.changedTouches[0];Te=v.identifier,ct=!0,s.classList.add("active"),go(v.clientX,v.clientY,r,s,c)},{passive:!1}),i.addEventListener("touchmove",y=>{y.preventDefault();for(const v of y.changedTouches)if(v.identifier===Te){go(v.clientX,v.clientY,r,s,c);break}},{passive:!1}),i.addEventListener("touchend",y=>{for(const v of y.changedTouches)if(v.identifier===Te){Te=null,ct=!1,Qe={x:0,y:0},s.classList.remove("active"),s.style.transform="translate(-50%, -50%)";break}}),i.addEventListener("touchcancel",()=>{Te=null,ct=!1,Qe={x:0,y:0},s.classList.remove("active"),s.style.transform="translate(-50%, -50%)"});let f={x:0,y:0},p=0;const h=15,g=300;l.addEventListener("touchstart",y=>{if(y.preventDefault(),Se!==null)return;const v=y.changedTouches[0];Se=v.identifier,wt={x:v.clientX,y:v.clientY},f={x:v.clientX,y:v.clientY},p=Date.now()},{passive:!1}),l.addEventListener("touchmove",y=>{y.preventDefault();for(const v of y.changedTouches)if(v.identifier===Se){const b=v.clientX-wt.x,M=v.clientY-wt.y;e&&(e.rotation.order="YXZ",e.rotation.y-=b*.003,e.rotation.x-=M*.003,e.rotation.x=Math.max(-Math.PI/2,Math.min(Math.PI/2,e.rotation.x))),wt={x:v.clientX,y:v.clientY};break}},{passive:!1}),l.addEventListener("touchend",y=>{for(const v of y.changedTouches)if(v.identifier===Se){const b=v.clientX-f.x,M=v.clientY-f.y,C=Math.hypot(b,M),$=Date.now()-p;C<h&&$<g&&n&&n(v.clientX,v.clientY),Se=null;break}}),l.addEventListener("touchcancel",()=>{Se=null})}function go(e,t,n,o,i){const s=n.getBoundingClientRect(),r=s.left+s.width/2,l=s.top+s.height/2;let u=e-r,c=t-l;const f=Math.hypot(u,c);f>i&&(u=u/f*i,c=c/f*i),o.style.transform=`translate(calc(-50% + ${u}px), calc(-50% + ${c}px))`,Qe.x=u/i,Qe.y=c/i}let q,m,R,Y,oi,Me=null,te=null,D=null,Ye=-1,V=null,dt=-1;const Xt=new P,Cn=new Map,ht=bs();let Ze=[],Xn=[],jn=[],jt=[],L=100,_=!1,ie=!1,Kn=[],Qn=[],B=-1,de=1/0,re=!1,le=!1,mn=Pi(_i),k=null,Rn=null,ut=null,Kt=null,S=ko(),Z=!0,Zn=!1,Q=null,hn=0,Rt=0,kn=0,Qt=null,kt=0,pt=0,$n=0;const Ie={sanity:100,elapsed:0,camera:null,waterDepth:0,speed:0},Ln=[],vn=new P,yo=new ia,Je=new ge,gn=new ge,To=new ge,et=new P,tt=new P,Ys=[],So=new Vo,H=new P,bt=new P,Mt=new P,xo=new P,Be=new P,Xs=new Vo;let Zt=null,ii=null,Xe=null,sn=null,$t=null,vt=null,yn=0,Tn=performance.now(),wo=0,j=null,se=ai(),bo=performance.now();const In=new Map,Jn=new URLSearchParams(window.location.search).has("profile"),Mo=.18,nt={desktop:{audioProximityInterval:150,bloom:!0,postEffects:!0,preloadDist:4,reflections:!0,renderDist:2,renderScale:1},mobile:{audioProximityInterval:200,bloom:!1,postEffects:!0,preloadDist:3,reflections:!1,renderDist:2,renderScale:.85},low:{audioProximityInterval:250,bloom:!1,postEffects:!1,preloadDist:2,reflections:!1,renderDist:1,renderScale:.75}};function ai(){return{chunkX:Number.NaN,chunkZ:Number.NaN,pitch:Number.NaN,yaw:Number.NaN}}function si(e){const t=new URLSearchParams(window.location.search).get("quality")||W.quality,n=window.matchMedia("(prefers-reduced-motion: reduce)").matches,i=(navigator.connection??navigator.mozConnection??navigator.webkitConnection)?.saveData===!0;return t&&nt[t]?nt[t]:n||i?nt.low:e?nt.mobile:nt.desktop}function Do(e,t){return Number.isFinite(t)?Math.abs(Math.atan2(Math.sin(e-t),Math.cos(e-t))):1/0}function js(){const e=Math.floor((m.position.x+x/2)/x),t=Math.floor((m.position.z+x/2)/x);return e!==se.chunkX||t!==se.chunkZ||Do(m.rotation.y,se.yaw)>=Mo||Do(m.rotation.x,se.pitch)>=Mo}function Ks(){se.chunkX=Math.floor((m.position.x+x/2)/x),se.chunkZ=Math.floor((m.position.z+x/2)/x),se.yaw=m.rotation.y,se.pitch=m.rotation.x}function ri(){se=ai()}function Jt(){return Jn||ie?performance.now():0}function en(e,t){if(t<=0)return;const n=performance.now()-t,o=In.get(e)??{average:n,samples:0};o.average=o.samples===0?n:o.average*.9+n*.1,o.samples++,In.set(e,o)}function Qs(e){Je.setFromCenterAndSize(e,tt.set(gt*2,1.8,gt*2));const t=Hn(ht,Je,Ys);for(const n of t)gn.copy(n.userData.worldBox),Je.intersectsBox(gn)&&(To.copy(Je).intersect(gn),To.getSize(et),tt.copy(n.userData.worldCenter),et.x<et.z?e.x+=(e.x>tt.x?1:-1)*et.x:e.z+=(e.z>tt.z?1:-1)*et.z,Je.setFromCenterAndSize(e,tt.set(gt*2,1.8,gt*2)))}function Zs(){ie=!ie,Kn.forEach(e=>{e.visible=ie}),Qn.forEach(e=>{e.visible=ie}),ie||(B=-1)}function $s(e){ie&&(B===-1?B=0:(B+=e,B<0&&(B=me.length-1),B>=me.length&&(B=0)),L=me[B])}function Bn(){if(!_||Z||re||le||S.elapsed<kn||(_n(),!Q||de>tn)||!Vi(S,Q))return;Ra();const e=k.copy.transmissions??zi;Vn(e[S.calls.size-1],9),L=Fi(L,S.calls.size),kn=S.elapsed+3,S.calls.size===Oi&&(re=!0,Pa(),Fo(rt),V.enabled=!0,dt=performance.now()+3500),_n()}function _n(){Q=null,de=1/0,Ln.length=0;for(const e of jn){if(S.calls.has(Bi(e)))continue;Ln.push(e);const t=m.position.distanceTo(e);t<de&&(Q=e,de=t)}Q&&de<=tn&&!Yn(m.position.x,m.position.z,Q.x,Q.z,Ze,ht)&&(de=1/0)}function Js(e,t){if(!m||!R||jt.length===0)return!1;const n=R.domElement.getBoundingClientRect(),o=(e-n.left)/n.width*2-1,i=-((t-n.top)/n.height)*2+1;So.set(o,i),yo.setFromCamera(So,m);const s=yo.intersectObjects(jt,!1);return s.length>0&&s[0].distance<=tn?(Bn(),!0):!1}function er(){_=!1,Z=!0,clearTimeout(Qt),Lo(),nn(!1),Zt.style.display="none",sn.style.display="none",vt?.classList.remove("active"),$t.style.display="grid",document.title="Backrooms",Rn?.showSelection(),document.pointerLockElement&&document.exitPointerLock(),_=!1,re=!1,le=!1,L=100,dt=-1,Go(),m&&(m.position.set(0,1.7,0),m.rotation.set(0,0,0)),ft(),Xt.set(0,0,0),li(),Ko(),V&&(V.enabled=!1,V.uniforms.fadeAmount.value=0),D&&(D.enabled=!1,D.uniforms.eyeOpen.value=0,D.uniforms.blurAmount.value=1,D.uniforms.effectOpacity.value=1),sr(),vi(),Ns(ci())}function li(){kt=0,pt=0,$n=0}function ci(){return k?k.getDarkenableMaterials():[]}let Lt=null;function ui(){mi();const e=Va(_&&!Z,L,B);_&&(Lt=setTimeout(ui,e||d(12e3,25e3)))}let It=null;function fi(){hi(),Ia(_&&!Z);const e=d(8e3,25e3);It=setTimeout(fi,e)}function di(){requestAnimationFrame(di);const e=Math.min(oi.getDelta(),.05);_&&(rr(),Z||(!re&&!le&&(cr(e,ve()),fr(e)),Wn(L),dr(),mr(),hn+=e,hn>.1&&(hn=0,Li(S,tr(),nr()))),k.beforeRender?.(R,q,m,j),Y.render())}function tr(){if(!Q)return 1/0;const e=m.position.distanceTo(Q);return e<=Ge?e:1/0}function nr(){if(!Q)return"";vn.subVectors(Q,m.position);const e=Math.atan2(vn.x,-vn.z)+m.rotation.y,t=Math.atan2(Math.sin(e),Math.cos(e));return Math.abs(t)<.5?"AHEAD":Math.abs(t)>2.5?"BEHIND":t>0?"RIGHT":"LEFT"}function Dt(){!_||Z||re||le||(Z=!0,ft(),Zn=!1,Xt.set(0,0,0),Uo(),zn("pause",S),nn(!1),vt?.classList.remove("active"),document.pointerLockElement&&document.exitPointerLock())}function or(){if(_){if(qe(),!ve()){R.domElement.requestPointerLock()?.catch(()=>Vn("Click the room to capture your mouse."));return}eo()}}function eo(){_&&(S.elapsed===0&&(Ye=performance.now()),Z=!1,document.activeElement?.blur(),Lo(),nn(!0,ve()),ve()&&vt?.classList.add("active"),qe())}function Ao(){_&&!Z&&S.battery>2&&(S.flashlight=!S.flashlight)}function pi(){La(W.volume),j=si(ve()),Bt(),Me&&(Me.enabled=j.bloom),te&&(te.enabled=j.postEffects&&W.motion),ri()}function ir(){const e=le?"lost":"escaped";_=!1,Z=!0,clearTimeout(Qt),vi(),ft(),Go(),Ko(),nn(!1),vt?.classList.remove("active"),sn.style.display="none",document.pointerLockElement&&document.exitPointerLock(),zn(e,S)}async function wr(e=mn,t=null){$t||ar(),Rn=t??Rn,va(),qe();const[n]=await Promise.all([Ci(e),xi()]);mn=e,k=n,Ri(n.copy),Fa(n.audio),$t.style.display="none",Zt.style.display=Jn?"block":"none",document.title=`Backrooms - ${mn.detailTitle}`,re=!1,le=!1,Z=!0,S=ko(),kn=0,de=1/0,Rt=0,L=100,li();const o=!!(R&&Y&&V),i=Us();if(j=si(i),i||(sn.style.display="block"),o){Po(k),Bt(),Me&&(Me.enabled=j.bloom),te&&(te.enabled=j.postEffects&&W.motion),m.position.set(0,1.7,0),m.rotation.set(0,k.spawnYaw??0,0),D.uniforms.eyeOpen.value=0,D.uniforms.blurAmount.value=1,D.uniforms.effectOpacity.value=1,D.enabled=!0,Ye=performance.now(),V.enabled=!1,V.uniforms.fadeAmount.value=0,qe(),Ca(),_=!0,Nn(!0),Eo();return}q=new $i,m=new Ji(80,window.innerWidth/window.innerHeight,.1,400),m.position.set(0,1.7,0),m.rotation.set(0,k.spawnYaw??0,0),R=new ea({antialias:!1,powerPreference:"high-performance"}),Bt(),R.toneMapping=Bo,R.shadowMap.enabled=!0,R.shadowMap.type=ta,document.body.append(R.domElement),Y=new la(R),Y.addPass(new ca(q,m)),Me=new ua(Xs.set(window.innerWidth,window.innerHeight),.4,.5,.7),Me.enabled=j.bloom,Y.addPass(Me),te=new ln(pa),te.enabled=j.postEffects&&W.motion,Y.addPass(te),D=new ln(ha),D.uniforms.eyeOpen.value=0,D.uniforms.blurAmount.value=1,D.uniforms.effectOpacity.value=1,Y.addPass(D),V=new ln(ma),V.uniforms.fadeAmount.value=0,V.enabled=!1,Y.addPass(V),Y.addPass(new da),Ye=performance.now(),oi=new aa,ut=new na,q.add(ut),Po(k),q.add(m),Kt=wi(m),Kt.color.setHex(k.environment.torchColor??Co),os(),qs(Zs,$s,Bn,Ao),Ws(R,m,qe),Sa(),Da(),ki({resume:or,leave:er,pause:Dt,torch:Ao,answer:Bn,sprint:s=>{Zn=s},settings:pi}),document.addEventListener("pointerlockchange",()=>{document.pointerLockElement===R.domElement?eo():Dt()}),document.addEventListener("visibilitychange",()=>{document.hidden&&Dt()}),globalThis.addEventListener("blur",Dt),globalThis.addEventListener("resize",()=>{m.aspect=window.innerWidth/window.innerHeight,m.updateProjectionMatrix(),Bt(),ss(L)}),_=!0,Nn(!0),Eo(),di()}function Eo(){clearTimeout(Qt),Qt=setTimeout(()=>{_&&(as(),Wn(L),Qo(ve()))},Ro*1e3),ve()&&Hs(m,qe,Js),pi(),fi(),ui(),Vn(k.copy.arrival,12),ve()?eo():(zn("ready",S),Uo())}function ar(){Zt=document.getElementById("fps-counter"),ii=document.getElementById("fps-val"),Xe=document.createElement("div"),Xe.style.display="none",Zt.append(Xe),sn=document.getElementById("crosshair"),$t=document.getElementById("start-screen"),vt=document.getElementById("touch-controls")}function Bt(){if(!R)return;const e=Math.min(window.devicePixelRatio*j.renderScale,1);R.setPixelRatio(e),R.setSize(window.innerWidth,window.innerHeight),Y&&(Y.setPixelRatio?.(e),Y.setSize(window.innerWidth,window.innerHeight))}function sr(){if(q){for(const[e,t]of Cn.entries())q.remove(t),t.userData.border&&q.remove(t.userData.border),Cn.delete(e),$o(t);Ze=[],Xn=[],jn=[],jt=[],Qn=[],Kn=[],ei(ht,Ze),ri()}}function mi(){Lt&&(clearTimeout(Lt),Lt=null)}function hi(){It&&(clearTimeout(It),It=null)}function vi(){mi(),hi()}function rr(){yn++;const e=performance.now();e>=Tn+1e3&&(ii.textContent=String(Math.round(yn*1e3/(e-Tn))),yn=0,Tn=e,lr(e))}function lr(e){if(!Xe)return;const t=Jn||ie;Xe.style.display=t?"block":"none",!(!t||e<bo+1e3)&&(Xe.textContent=[...In.entries()].map(([n,o])=>`${n}: ${o.average.toFixed(1)}ms`).join(" | "),bo=e)}function cr(e,t){H.set(0,0,0);const{moveForward:n,moveBackward:o,moveLeft:i,moveRight:s,sprint:r}=Fs();if(n&&(H.z-=1),o&&(H.z+=1),i&&(H.x-=1),s&&(H.x+=1),t&&Gs()){const g=Os();H.x+=g.x,H.z+=g.y}H.lengthSq()>1&&H.normalize();const l=Ii(S,e,H.lengthSq()>.01,r||Zn),u=(l?6.6:3.6)*(1-Math.min(.5,pt*.5));bt.set(0,0,-1).applyQuaternion(m.quaternion),bt.y=0,bt.normalize(),Mt.set(1,0,0).applyQuaternion(m.quaternion),Mt.y=0,Mt.normalize(),xo.copy(bt).multiplyScalar(-H.z).addScaledVector(Mt,H.x),Xt.lerp(xo.multiplyScalar(u),1-Math.exp(-12*e)),Be.copy(m.position).addScaledVector(Xt,e),Be.y=1.7,Qs(Be);const c=Math.hypot(Be.x-m.position.x,Be.z-m.position.z);S.distance+=c,Rt+=c;const f=k.audio?.stride;Rt>(l?f?.sprint??2.1:f?.walk??1.65)&&(ka(l,pt),Rt=0),m.position.copy(Be),$n=e>0?c/e:0,ur(e),W.motion&&c>.001&&(m.position.y+=Math.sin(S.distance*3.6)*(l?.045:.018));const p=W.motion&&l?85:80;Math.abs(m.fov-p)>.01&&(m.fov=Re.lerp(m.fov,p,1-Math.exp(-e*6)),m.updateProjectionMatrix());const h=k.environment.torchIntensity??Mi;Kt.intensity=S.flashlight?h*Math.min(1,S.battery/12):0}function ur(e){const t=k.ground;if(!t)return;const n=t.heightAt(m.position.x,m.position.z);kt=Re.damp(kt,n,9,e),pt=Math.max(0,t.waterLevel-n),m.position.y+=kt}function fr(e){B!==-1||W.difficulty==="explore"||(L=Ni(L,e),L<=0&&!le&&!re&&(le=!0,Fo(rt),V&&(V.enabled=!0,dt=performance.now())))}function dr(){const e=Jt();Ta(L,B),_a(L,B),Ka(),en("audio fx",e),Nn(!1),pr(performance.now()),is(de,re);const t=Jt();zs(Di(),m,q,Ze,ht,ci(),_,W.difficulty==="explore"?100:L,W.difficulty==="explore"?-1:B,S.elapsed*1e3,k.ground?.heightAt),en("entity",t),Ie.sanity=B>=0?me[B]:L,Ie.elapsed=S.elapsed,Ie.camera=m,Ie.waterDepth=pt,Ie.speed=$n,k.update?.(Ie),te&&(te.uniforms.time.value=S.elapsed,te.uniforms.sanity.value=W.motion?L/100:1)}function Nn(e){if(!e&&!js())return;const t=Jt();xs(k,m,q,Cn,ie,Kn,Qn,Ze,Xn,jn,jt,{...j,phoneSeed:S.phoneSeed}).changed&&ei(ht,Ze),Ks(),en("chunk",t)}function pr(e){if(e-wo<j.audioProximityInterval)return;const t=Jt();Aa(m,Xn),_n(),re||Ea(m,Ln),wo=e,en("proximity",t)}function mr(){hr(),gr()}function hr(){if(!D||Ye<0)return;const e=(performance.now()-Ye)/1e3,t=Math.min(e/Ro,1),n=vr(t),o=t>.7?1-(t-.7)/.3:1;D.uniforms.eyeOpen.value=n,D.uniforms.blurAmount.value=Math.max(0,1-t*1.5)*o,D.uniforms.effectOpacity.value=o,t>=1&&(D.enabled=!1,Ye=-1)}function vr(e){if(e<.12)return Math.sin(e/.12*Math.PI)*.2;if(e<.25){const t=(e-.12)/.13;return Math.sin(t*Math.PI)*.35}if(e<.45){const t=(e-.25)/.2;return .25+Math.sin(t*Math.PI)*.35}return e<.85?.5+(1-(1-(e-.45)/.4)**3)*.5:1}function gr(){if(!V||dt<0)return;const e=Math.max(0,(performance.now()-dt)/1e3),t=le?rt+Ai:rt,n=Math.min(e/rt,1);V.uniforms.fadeAmount.value=n**2,e>=t&&ir()}function Po(e){if(!q)return;const{environment:t}=e;q.background=new _o(t.background),q.fog=new oa(t.fogColor,t.fogDensity),R.toneMappingExposure=t.exposure??1.15,bi(t.fixtureLight?.color),Kt?.color.setHex(t.torchColor??Co),ut&&(ut.color.setHex(t.ambientColor),ut.intensity=t.ambientIntensity)}export{wr as initGame};
