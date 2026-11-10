// Post-processing: bloom + a custom "lens" pass (windshield rain/cracks/frost, heat haze, underwater wobble,
// boost radial blur, chromatic aberration, rift warp, color grade, vignette, grain).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

const LensShader = {
  uniforms: {
    tDiffuse: { value: null }, tCrack: { value: null },
    uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uAberr: { value: 0 }, uVignette: { value: 0.35 }, uRadial: { value: 0 }, uDamage: { value: 0 }, uWater: { value: 0 },
    uDesat: { value: 0 }, uRift: { value: 0 }, uGrain: { value: 0.035 }, uRain: { value: 0 }, uSnowGlass: { value: 0 },
    uWipeClean: { value: 0 }, uWipeRegrow: { value: 1 }, uFrost: { value: 0 }, uCrackAmt: { value: 0 }, uFlash: { value: 0 },
    uFlashCol: { value: new THREE.Color(1, 1, 1) }, uSat: { value: 1 }, uContrast: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
    uHeat: { value: 0 }, uSplash: { value: 0 }, uFade: { value: 0 }, uWhite: { value: 0 }, uExposure: { value: 1 }, uDriveSpeed: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, tCrack;
    uniform float uTime, uAberr, uVignette, uRadial, uDamage, uWater, uDesat, uRift, uGrain, uRain, uSnowGlass, uWipeClean, uWipeRegrow, uFrost, uCrackAmt, uFlash, uSat, uContrast, uHeat, uSplash, uFade, uWhite, uExposure, uDriveSpeed;
    uniform vec3 uFlashCol, uTint;
    uniform vec2 uRes;
    varying vec2 vUv;

    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(h12(i), h12(i+vec2(1,0)), f.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), f.x), f.y); }

    // returns xy = refraction offset, z = drop mask
    vec3 dropLayer(vec2 uv, float scale, float t, float density, float slide) {
      vec2 asp = vec2(uRes.x / uRes.y, 1.0);
      vec2 p = uv * asp * scale;
      p.y += t * slide;
      vec2 id = floor(p);
      vec2 f = fract(p) - 0.5;
      vec2 r = h22(id);
      float life = fract(t * (0.08 + r.x * 0.1) + r.y);
      vec2 c = (r - 0.5) * 0.6;
      float rad = mix(0.12, 0.3, h12(id + 3.7)) * smoothstep(0.0, 0.25, life) * smoothstep(1.0, 0.85, life);
      vec2 d = (f - c) * vec2(1.0, 1.0 + slide * 0.08);
      float l = length(d);
      float m = smoothstep(rad, rad * 0.55, l) * step(1.0 - density, h12(id + 11.1));
      return vec3(-d / max(rad, 0.001) * 0.035, m);
    }
    float wipeMask(vec2 uv) {
      vec2 asp = vec2(uRes.x / uRes.y, 1.0);
      float m = 1.0;
      for (int i = 0; i < 2; i++) {
        vec2 piv = i == 0 ? vec2(0.24, 0.3) : vec2(0.6, 0.3);
        vec2 d = (uv - piv) * asp;
        float ang = atan(d.y, d.x);
        float inSector = step(length(d), 0.62) * step(-0.05, ang);
        if (inSector > 0.5 && ang < uWipeClean) m = min(m, uWipeRegrow);
      }
      return m;
    }

    void main() {
      vec2 uv = vUv;
      vec2 cc = uv - 0.5;
      float dist = length(cc);
      // heat haze (lower part of the frame)
      uv.x += sin(uv.y * 90.0 + uTime * 6.0) * 0.0014 * uHeat * smoothstep(0.62, 0.38, uv.y);
      // underwater wobble
      uv += vec2(sin(uv.y * 14.0 + uTime * 1.6), cos(uv.x * 11.0 + uTime * 1.3)) * 0.0028 * uWater;
      // rift warp near the collapse front
      if (uRift > 0.0) {
        float n = vnoise(uv * 6.0 + uTime * 0.8);
        uv += cc * (n - 0.5) * 0.04 * uRift * smoothstep(0.2, 0.7, dist);
      }
      // windshield drops
      float glassMask = 0.0;
      vec2 refr = vec2(0.0);
      float rainAmt = max(uRain, uSplash);
      if (rainAmt > 0.001 || uSnowGlass > 0.001) {
        float wm = wipeMask(vUv);
        vec3 a = dropLayer(vUv, 12.0, uTime, 0.42 * rainAmt + 0.22 * uSnowGlass, 0.0);
        vec3 b = dropLayer(vUv + 0.37, 24.0, uTime * 1.3, 0.4 * rainAmt, 0.0);
        vec3 s = dropLayer(vUv + 0.11, 5.0, uTime, 0.5 * rainAmt * smoothstep(5.0, 25.0, uDriveSpeed), 0.6 + uDriveSpeed * 0.02);
        refr = (a.xy * a.z + b.xy * b.z + s.xy * s.z) * wm;
        glassMask = clamp(a.z + b.z + s.z, 0.0, 1.0) * wm;
        uv += refr * (1.0 - uSnowGlass * 0.7);
      }
      // cracked glass
      vec4 crack = texture2D(tCrack, vUv);
      uv += (crack.a * 0.006) * uCrackAmt;

      // chromatic aberration + radial blur
      float ab = uAberr * dist;
      vec3 col;
      if (uRadial > 0.001) {
        vec3 acc = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 8; i++) {
          float k = float(i) / 7.0;
          vec2 o = cc * k * uRadial * 0.06 * smoothstep(0.1, 0.6, dist);
          float w = 1.0 - k * 0.5;
          acc += vec3(texture2D(tDiffuse, uv - o * (1.0 + ab * 8.0)).r, texture2D(tDiffuse, uv - o).g, texture2D(tDiffuse, uv - o * (1.0 - ab * 8.0)).b) * w;
          wsum += w;
        }
        col = acc / wsum;
      } else {
        vec2 off = cc * ab * 0.02;
        col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      }
      col *= uExposure;
      // drop highlights / snowflakes on glass
      col += glassMask * (0.05 + uSnowGlass * 0.35) * vec3(0.9, 0.95, 1.0);
      // grade
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSat);
      col = (col - 0.18) * uContrast + 0.18;
      col = max(col, 0.0) * uTint;
      if (uDesat > 0.0) col = mix(col, vec3(lum) * vec3(0.8, 0.9, 1.15), uDesat * 0.75);
      // frost creeping in from the edges
      if (uFrost > 0.0) {
        vec2 fp = vUv * vec2(uRes.x / uRes.y, 1.0);
        float fn = vnoise(fp * 7.0) * 0.6 + vnoise(fp * 19.0) * 0.4;
        float edge = smoothstep(0.5, 0.9, dist + fn * 0.12);
        col = mix(col, vec3(0.78, 0.9, 1.0) * (0.55 + lum * 0.45), edge * uFrost * 0.75);
      }
      // cracks catch the light
      col = mix(col, col + vec3(0.6, 0.65, 0.7) * crack.r, crack.a * uCrackAmt * 0.65);
      // rift tint
      col = mix(col, col * vec3(1.1, 0.6, 1.4) + vec3(0.08, 0.0, 0.12), uRift * smoothstep(0.25, 0.75, dist) * 0.8);
      // damage pulse
      col = mix(col, vec3(0.8, 0.05, 0.05) * (0.4 + lum), uDamage * smoothstep(0.2, 0.75, dist) * 0.8);
      // vignette
      col *= 1.0 - uVignette * smoothstep(0.35, 0.95, dist);
      // flash
      col += uFlashCol * uFlash;
      // grain
      col += (h12(vUv * uRes + fract(uTime) * 100.0) - 0.5) * uGrain * (0.4 + lum);
      col = mix(col, vec3(0.0), uFade);
      col = mix(col, vec3(1.0), uWhite);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.5, 0.5, 0.85);
    this.lens = new ShaderPass(LensShader);
    this.output = new OutputPass();
    this.fxaa = new FXAAPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.lens);
    this.composer.addPass(this.output);
    this.composer.addPass(this.fxaa);
    this.u = this.lens.uniforms;
  }
  setCamera(cam) { this.renderPass.camera = cam; }
  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.setSize(Math.floor((w * pr) / 2), Math.floor((h * pr) / 2));
    this.u.uRes.value.set(w * pr, h * pr);
  }
  render(dt) { this.composer.render(dt); }
}
