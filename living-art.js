/**
 * LivingArt — 60 FPS WebGL 2D Mesh Deformation + Localized Rigging + Seamless Eyelid Engine
 * Built for「朕有话说」personal AI research observatory.
 * Zero external dependencies. 100% original transparent artwork pixels.
 */
(function (global) {
  'use strict';

  const MAX_EYES = 8;

  // Normalized eye rigs verified to sub-pixel precision on the 3 master artworks
  // Format: [cxPx, cyPx, rxPx, ryPx, angleDeg, groupId, glanceStrength]
  const SCENE_SPECS = {
    hero: {
      width: 3840,
      height: 1280,
      cols: 84,
      rows: 30,
      pad: 0.025,
      eyes: [
        // Father (group 0) — strictly inside browline half-rim glasses lenses (v8)
        [1055, 214, 12.5, 8.5, -3, 0, 0.0],
        [1103, 210, 11.5, 8.5, -4, 0, 0.0],
        // Mother (group 1) — strictly inside round gold glasses lenses (v8)
        [2368, 337, 13.5, 10.5, -10, 1, 0.0],
        [2414, 327, 11.0, 10.0, -10, 1, 0.0],
        // Daughter (group 2) (v8)
        [3101, 280, 12.5, 11.5, -4, 2, 0.0],
        [3142, 275, 10.0, 11.0, -4, 2, 0.0],
        // White Dragon golden eye (group 3) (v8)
        [3559, 481, 39.0, 17.5, -4, 3, 0.0],
      ],
      blinkGroups: [
        { minGap: 3.4, maxGap: 5.8, dur: 0.17, next: 1.8 },
        { minGap: 3.8, maxGap: 6.2, dur: 0.19, next: 2.9 },
        { minGap: 2.8, maxGap: 4.9, dur: 0.16, next: 1.1 },
        { minGap: 4.6, maxGap: 7.4, dur: 0.24, next: 3.7 },
      ],
    },
    cats: {
      width: 1536,
      height: 1024,
      cols: 56,
      rows: 40,
      pad: 0.03,
      eyes: [
        // Tabby Mom (group 0)
        [666, 257, 44.0, 18.0, 3, 0, 0.0026],
        [793, 224, 35.0, 22.0, -26, 0, 0.0026],
        // Calico Kitten (group 1)
        [850, 464, 25.0, 24.5, -8, 1, 0.0028],
        [930, 493, 27.0, 24.0, -12, 1, 0.0028],
      ],
      blinkGroups: [
        { minGap: 3.2, maxGap: 5.8, dur: 0.23, next: 1.5 },
        { minGap: 2.6, maxGap: 4.8, dur: 0.19, next: 2.6 },
      ],
    },
    footer: {
      width: 1536,
      height: 1024,
      cols: 56,
      rows: 40,
      pad: 0.025,
      eyes: [
        // Mother (group 0) — strictly inside round gold glasses
        [923, 187, 10.5, 9.0, -14, 0, 0.0],
        [971, 178, 15.5, 10.5, -14, 0, 0.0],
      ],
      blinkGroups: [
        { minGap: 3.6, maxGap: 6.4, dur: 0.22, next: 2.0 },
      ],
    },
  };

  function buildVertexShader(scene) {
    const common = `
      precision highp float;
      attribute vec2 a_uv;
      uniform float u_time;
      uniform float u_aspect;
      uniform float u_intensity;
      uniform float u_interact;
      uniform float u_pad;
      uniform vec4 u_twitch;
      varying vec2 v_uv;

      vec2 rotateAround(vec2 uv, vec2 pivot, float angle) {
        float c = cos(angle);
        float s = sin(angle);
        vec2 rel = vec2((uv.x - pivot.x) * u_aspect, uv.y - pivot.y);
        vec2 rot = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
        return vec2((rot.x - rel.x) / u_aspect, rot.y - rel.y);
      }

      float boxMask(vec2 uv, float x0, float x1, float y0, float y1, float fx, float fy) {
        float mx = smoothstep(x0 - fx, x0 + fx, uv.x) * smoothstep(x1 + fx, x1 - fx, uv.x);
        float my = smoothstep(y0 - fy, y0 + fy, uv.y) * smoothstep(y1 + fy, y1 - fy, uv.y);
        return mx * my;
      }
    `;

    let body = '';
    if (scene === 'hero') {
      body = `
        vec2 deform(vec2 uv) {
          float t = u_time;
          float k = u_intensity;
          float wind = 1.0 + 0.35 * u_interact;
          vec2 d = vec2(0.0);

          // 1. FATHER (upper-left flying island — rigid head/glasses, lush billowing cloak)
          float mFather = smoothstep(0.41, 0.365, uv.x) * smoothstep(0.475, 0.43, uv.y);
          if (mFather > 0.001) {
            float hoverY = -0.0095 * sin(t * 1.45);
            float hoverX = 0.0028 * cos(t * 1.05);
            float pitch = 0.020 * sin(t * 1.45 - 0.55);
            vec2 fRot = rotateAround(uv, vec2(0.255, 0.22), pitch);
            d += mFather * (vec2(hoverX, hoverY) + fRot);

            // Strict rigid lockout for Father's trailing right arm/hand & torso so ONLY the cloak billows!
            float notFatherArms = 1.0 - boxMask(uv, 0.150, 0.305, 0.210, 0.348, 0.014, 0.015);

            // Cloak billowing wave from clasp (u=0.275) to trailing tips (u=0.04), strictly excluding arms/hands
            float mCloak = mFather * smoothstep(0.275, 0.205, uv.x) * smoothstep(0.350, 0.265, uv.y) * notFatherArms;
            float cDist = clamp((0.272 - uv.x) / 0.230, 0.0, 1.0);
            float cPow = pow(cDist, 1.25);
            float cWaveY = cPow * (0.020 * sin(uv.x * 26.0 + t * 5.2 * wind) + 0.0085 * sin(uv.x * 43.0 + t * 7.8 * wind + 1.1));
            float cWaveX = cPow * 0.005 * cos(uv.x * 23.0 + t * 4.8 * wind);
            d += mCloak * vec2(cWaveX, cWaveY);

            // Subtle trailing buoyant legs/boots (arms & hands stay 100% rigid with torso!)
            float mLegs = mFather * smoothstep(0.240, 0.155, uv.x) * smoothstep(0.290, 0.355, uv.y);
            d.y += mLegs * 0.005 * sin(t * 1.45 - 1.15);
          }

          // 2. WHITE DRAGON (torso/head anchored steadily; tail plume, mane, whiskers alive in slipstream!)
          // Tail plume (u < 0.23, v > 0.58)
          float mTail = smoothstep(0.24, 0.14, uv.x) * smoothstep(0.58, 0.67, uv.y);
          if (mTail > 0.001) {
            float tDist = clamp((0.23 - uv.x) / 0.22, 0.0, 1.0);
            float tPow = pow(tDist, 1.12);
            float tWaveY = tPow * (0.026 * sin(uv.x * 21.0 + t * 4.2 * wind) + 0.010 * sin(uv.x * 37.0 + t * 6.4 * wind + 0.7));
            float tWaveX = tPow * 0.0065 * cos(uv.x * 18.0 + t * 3.9 * wind);
            d += mTail * vec2(tWaveX, tWaveY);
          }

          // Dorsal teal mane tufts (strictly above white spine & away from riders)
          float spineV = 0.525 + 0.175 * clamp((0.46 - uv.x) / 0.24, 0.0, 1.0);
          float mManeRear = smoothstep(0.20, 0.25, uv.x) * smoothstep(0.555, 0.505, uv.x)
                          * smoothstep(spineV + 0.025, spineV - 0.035, uv.y)
                          * smoothstep(0.415, 0.455, uv.y);
          // Strict rigid lockout for Daughter's knees, legs, white socks & brown shoes (ZERO leg deformation!)
          float notDauLegs = 1.0 - boxMask(uv, 0.768, 0.844, 0.410, 0.660, 0.012, 0.015);

          float mManeMid = boxMask(uv, 0.665, 0.752, 0.37, 0.525, 0.02, 0.028) * notDauLegs;
          float mManeCrest = boxMask(uv, 0.855, 0.94, 0.285, 0.34, 0.018, 0.015);
          float mMane = mManeRear + 0.85 * mManeMid + 0.65 * mManeCrest;
          d.y += mMane * (0.0075 * sin(uv.x * 38.0 + t * 5.8 * wind) + 0.003 * sin(uv.x * 62.0 + t * 8.2 * wind));
          d.x += mMane * 0.0022 * cos(uv.x * 34.0 + t * 5.2 * wind);

          // Long Haku-style flowing whiskers (carefully masked away from Mom & Daughter)
          float mWhiskLeft = boxMask(uv, 0.43, 0.57, 0.325, 0.45, 0.018, 0.02);
          float wTip = clamp((0.58 - uv.x) / 0.15, 0.22, 1.0);
          d.y += mWhiskLeft * wTip * (0.018 * sin(uv.x * 26.0 + t * 5.4 * wind));

          float mWhiskMid = boxMask(uv, 0.648, 0.752, 0.295, 0.40, 0.016, 0.02);
          d.y += mWhiskMid * (0.0095 * sin(uv.x * 28.0 + t * 5.4 * wind + 0.8));

          float mWhiskLow1 = boxMask(uv, 0.648, 0.746, 0.43, 0.54, 0.015, 0.02) * notDauLegs;
          float mWhiskLow2 = boxMask(uv, 0.854, 0.918, 0.495, 0.58, 0.014, 0.02) * notDauLegs;
          d.y += (mWhiskLow1 + mWhiskLow2) * (0.0085 * sin(uv.x * 30.0 + t * 5.6 * wind + 1.5));

          // 3. MOTHER (face & glasses 100% rigid; trailing dark hair flowing smoothly)
          float mMomHair = boxMask(uv, 0.56, 0.594, 0.21, 0.335, 0.012, 0.02);
          d.y += mMomHair * (0.0085 * sin(uv.x * 46.0 + t * 5.8 * wind));
          d.x += mMomHair * (0.0028 * cos(uv.x * 40.0 + t * 5.2 * wind));

          // 4. DAUGHTER (face & headband, knees, legs & shoes 100% rigid; trailing hair, pointing arm & left skirt edge)
          float mDauHair = boxMask(uv, 0.744, 0.782, 0.20, 0.345, 0.012, 0.02);
          d.y += mDauHair * (0.0105 * sin(uv.x * 48.0 + t * 6.1 * wind));
          d.x += mDauHair * (0.003 * cos(uv.x * 42.0 + t * 5.4 * wind));

          // Daughter pointing arm gentle pivot around shoulder (0.812, 0.285)
          float mDauArm = boxMask(uv, 0.816, 0.882, 0.19, 0.305, 0.012, 0.018);
          float armAng = 0.044 * sin(t * 2.15) + u_interact * 0.028 * sin(t * 4.5);
          d += mDauArm * rotateAround(uv, vec2(0.812, 0.285), armAng);

          // Daughter red pinafore skirt — ONLY left trailing edge flutters; knees/legs/shoes strictly locked!
          float mSkirt = boxMask(uv, 0.744, 0.770, 0.365, 0.455, 0.010, 0.015) * notDauLegs;
          d.y += mSkirt * (0.0052 * sin(uv.x * 42.0 + t * 6.2 * wind));
          d.x += mSkirt * (0.0024 * sin(uv.y * 36.0 + t * 5.6 * wind));

          return d * k;
        }
      `;
    } else if (scene === 'cats') {
      body = `
        vec2 deform(vec2 uv) {
          float t = u_time;
          float k = u_intensity;
          vec2 d = vec2(0.0);

          // 1. TABBY MOM (left, larger)
          // Gentle affectionate head sway (rigid rotation around neck; excludes Calico's ear!)
          float notCalicoHead = 1.0 - smoothstep(0.502, 0.532, uv.x) * smoothstep(0.265, 0.315, uv.y);
          float mTabHead = boxMask(uv, 0.32, 0.565, 0.01, 0.36, 0.025, 0.03) * notCalicoHead;
          float tabHeadAng = 0.022 * sin(t * 1.15) - u_interact * 0.018;
          d += mTabHead * rotateAround(uv, vec2(0.445, 0.365), tabHeadAng);

          // Independent left & right ear twitches
          float mTabEarL = boxMask(uv, 0.315, 0.405, 0.065, 0.21, 0.02, 0.025);
          d += mTabEarL * rotateAround(uv, vec2(0.38, 0.195), u_twitch.x * 0.11);

          float mTabEarR = boxMask(uv, 0.47, 0.548, 0.005, 0.155, 0.02, 0.025);
          d += mTabEarR * rotateAround(uv, vec2(0.502, 0.145), -u_twitch.y * 0.10);

          // Warm purr-breathing in chest & flanks (front paws anchored!)
          float mTabBreath = boxMask(uv, 0.20, 0.495, 0.37, 0.80, 0.035, 0.045)
                           * smoothstep(0.84, 0.74, uv.y);
          float tBreath = 0.5 - 0.5 * cos(t * 1.75);
          vec2 tCenter = vec2(0.36, 0.58);
          d += mTabBreath * (uv - tCenter) * (0.024 * tBreath);
          d.y += mTabBreath * (-0.0055 * tBreath);

          // Curled striped tail lazy sway
          float mTabTail = (boxMask(uv, 0.16, 0.54, 0.855, 0.985, 0.025, 0.02)
                         + boxMask(uv, 0.16, 0.235, 0.77, 0.90, 0.02, 0.025)) * smoothstep(0.56, 0.51, uv.x);
          mTabTail = clamp(mTabTail, 0.0, 1.0);
          d.x += mTabTail * (0.0065 * sin(t * 1.45 + uv.x * 8.0));
          d.y += mTabTail * (0.0045 * cos(t * 1.45 + uv.x * 7.0));

          // 2. CALICO KITTEN (right, playful & curious!)
          // Curious head-tilt around neck (0.585, 0.555) — tilts extra on hover/click!
          float mCalHead = boxMask(uv, 0.512, 0.692, 0.285, 0.545, 0.016, 0.025);
          float calTilt = 0.050 * sin(t * 1.38 + 0.7) + u_interact * 0.085;
          d += mCalHead * rotateAround(uv, vec2(0.585, 0.555), calTilt);

          // Perky alternating kitten ear twitches
          float mCalEarL = boxMask(uv, 0.518, 0.585, 0.285, 0.405, 0.015, 0.02);
          d += mCalEarL * rotateAround(uv, vec2(0.555, 0.395), u_twitch.z * 0.12);

          float mCalEarR = boxMask(uv, 0.62, 0.692, 0.355, 0.485, 0.015, 0.02);
          d += mCalEarR * rotateAround(uv, vec2(0.642, 0.445), -u_twitch.w * 0.12);

          // Kitten breathing (anchored at paws)
          float mCalBreath = boxMask(uv, 0.525, 0.735, 0.56, 0.82, 0.025, 0.035)
                           * smoothstep(0.84, 0.76, uv.y);
          float cBreath = 0.5 - 0.5 * cos(t * 2.25 + 0.6);
          d += mCalBreath * (uv - vec2(0.62, 0.69)) * (0.026 * cBreath);
          d.y += mCalBreath * (-0.0048 * cBreath);

          // Playful calico tail curl wag
          float mCalTail = boxMask(uv, 0.56, 0.78, 0.79, 0.94, 0.025, 0.025)
                         * smoothstep(0.55, 0.62, uv.x);
          float tailWag = sin(t * 2.5 + uv.x * 9.0) * (1.0 + 0.55 * u_interact);
          d.y += mCalTail * 0.0068 * tailWag;
          d.x += mCalTail * 0.0055 * cos(t * 2.5 + uv.x * 8.0);

          return d * k;
        }
      `;
    } else {
      // footer: Mother on wooden bench petting Tabby Mom & Calico Kitten on lap
      body = `
        vec2 deform(vec2 uv) {
          float t = u_time;
          float k = u_intensity;
          float speed = 1.0 + 0.32 * u_interact;
          vec2 d = vec2(0.0);

          // Strict rigid anchor for wooden bench, book, lower legs & shoes
          float aboveBench = smoothstep(0.715, 0.685, uv.y);

          // 1. MOTHER — gentle affectionate head nod (glasses 100% rigid!)
          float mMomHead = boxMask(uv, 0.555, 0.725, 0.02, 0.275, 0.025, 0.025);
          float nod = 0.024 * sin(t * 1.55 * speed);
          d += mMomHead * rotateAround(uv, vec2(0.642, 0.285), nod);

          // Soft breeze on Mother's outer bob hair tips
          float mHairL = boxMask(uv, 0.535, 0.595, 0.16, 0.295, 0.018, 0.025);
          float mHairR = boxMask(uv, 0.695, 0.775, 0.135, 0.295, 0.02, 0.025);
          d.x += (mHairL + mHairR) * 0.0042 * sin(t * 2.0 + uv.y * 12.0);
          d.y += (mHairL + mHairR) * 0.0028 * cos(t * 1.8 + uv.x * 10.0);

          // 2. MOTHER'S RIGHT FOREARM & HAND — gentle rhythmic caressing stroke on Tabby Mom!
          // Carefully shaped to include forearm & hand above Tabby's ear/head without stretching Tabby's ear
          float mPetArm = boxMask(uv, 0.315, 0.55, 0.425, 0.558, 0.018, 0.014)
                        * smoothstep(0.565, 0.41, uv.x); // decays smoothly to 0 at elbow
          float petP = t * 1.55 * speed;
          float strokeX = -0.0082 * (0.5 - 0.5 * cos(petP));
          float strokeY = 0.0042 * sin(petP);
          d += mPetArm * vec2(strokeX, strokeY);

          // Subtle upper-arm follow near shoulder/elbow
          float mUpperArm = boxMask(uv, 0.48, 0.59, 0.32, 0.49, 0.025, 0.03);
          d += mUpperArm * vec2(strokeX * 0.28, strokeY * 0.28);

          // 3. TABBY MOM (sleeping on bench left) — warm sleeping breath + sleepy ear twitch + tail pulse
          float mTabBack = boxMask(uv, 0.195, 0.355, 0.525, 0.68, 0.025, 0.025) * aboveBench;
          float tabBreath = 0.5 - 0.5 * cos(t * 1.45);
          // Sync gentle purr swell with Mom's petting hand!
          float petPurr = 0.5 - 0.5 * cos(petP - 0.35);
          d.y += mTabBack * (-0.0072 * tabBreath - 0.0022 * petPurr);
          d.x += mTabBack * (-0.0025 * tabBreath);

          // Tabby sleepy ears
          float mTabEarL = boxMask(uv, 0.325, 0.365, 0.555, 0.615, 0.01, 0.012);
          d += mTabEarL * rotateAround(uv, vec2(0.35, 0.605), u_twitch.x * 0.095);

          float mTabEarR = boxMask(uv, 0.398, 0.435, 0.54, 0.60, 0.01, 0.012);
          d += mTabEarR * rotateAround(uv, vec2(0.412, 0.59), -u_twitch.y * 0.095);

          // Tabby curled tail along bench
          float mTabTail = boxMask(uv, 0.20, 0.37, 0.665, 0.708, 0.02, 0.012) * aboveBench;
          d.x += mTabTail * 0.0032 * sin(t * 1.2 + uv.x * 10.0);

          // 4. CALICO KITTEN (napping on Mom's lap) + Mom's left hand gently riding her breath
          float mCalBody = boxMask(uv, 0.565, 0.715, 0.515, 0.635, 0.022, 0.022) * aboveBench;
          float calBreath = 0.5 - 0.5 * cos(t * 1.95 + 0.9);
          d.y += mCalBody * (-0.0062 * calBreath);

          // Mother's left hand gently resting on Calico's back
          float mLeftHand = boxMask(uv, 0.635, 0.735, 0.495, 0.565, 0.018, 0.018);
          d.y += mLeftHand * (-0.0042 * calBreath);

          // Calico sleepy ear twitches
          float mCalEarL = boxMask(uv, 0.542, 0.582, 0.505, 0.565, 0.01, 0.012);
          d += mCalEarL * rotateAround(uv, vec2(0.565, 0.56), u_twitch.z * 0.11);

          float mCalEarR = boxMask(uv, 0.59, 0.63, 0.515, 0.575, 0.01, 0.012);
          d += mCalEarR * rotateAround(uv, vec2(0.608, 0.565), -u_twitch.w * 0.11);

          // Calico curled tail on lap
          float mCalTail = boxMask(uv, 0.62, 0.71, 0.585, 0.638, 0.015, 0.015);
          d.x += mCalTail * 0.0038 * sin(t * 1.65 + 1.2);

          return d * k;
        }
      `;
    }

    return (
      common +
      body +
      `
      void main() {
        v_uv = a_uv;
        vec2 displaced = a_uv + deform(a_uv);
        // Map [0..1] UV into padded clip space so billowing edges never clip
        float scale = 1.0 - 2.0 * u_pad;
        float clipX = (displaced.x * scale + u_pad) * 2.0 - 1.0;
        float clipY = 1.0 - (displaced.y * scale + u_pad) * 2.0;
        gl_Position = vec4(clipX, clipY, 0.0, 1.0);
      }
      `
    );
  }

  const FRAGMENT_SHADER = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform float u_aspect;
    uniform int u_eyeCount;
    uniform vec4 u_eyePos[${MAX_EYES}];    // cx, cy, rx, ry (normalized UV)
    uniform vec4 u_eyeParam[${MAX_EYES}];  // cosA, sinA, blink (0..1), glanceStrength
    uniform vec2 u_gaze;                   // smoothed pointer gaze (-1..1)
    varying vec2 v_uv;

    void main() {
      vec2 sampleUV = v_uv;
      float lidBlend = 0.0;
      vec2 lidSampleUV = v_uv;
      float lashAlpha = 0.0;

      for (int i = 0; i < ${MAX_EYES}; i++) {
        if (i >= u_eyeCount) break;
        vec4 ep = u_eyePos[i];
        vec4 pr = u_eyeParam[i];
        float blink = pr.z;
        float glance = pr.w;

        if (blink < 0.004 && glance < 0.0001) continue;

        // Transform into local eye space (aspect-corrected rotation)
        vec2 rel = vec2((v_uv.x - ep.x) * u_aspect, v_uv.y - ep.y);
        float cosA = pr.x;
        float sinA = pr.y;
        // Inverse rotate by -angle
        vec2 rot = vec2(rel.x * cosA + rel.y * sinA, -rel.x * sinA + rel.y * cosA);
        float rxScaled = ep.z * u_aspect;
        float ryScaled = ep.w;
        vec2 loc = vec2(rot.x / rxScaled, rot.y / ryScaled);
        float r2 = dot(loc, loc);

        if (r2 > 1.35) continue;
        float r = sqrt(r2);

        // Subtle live iris gaze tracking (cats only)
        if (glance > 0.0001 && r < 0.96) {
          float gw = smoothstep(0.96, 0.30, r) * (1.0 - blink);
          sampleUV -= u_gaze * glance * gw;
        }

        // Smooth 60 FPS Live2D eyelid descent pulling real fur/skin texture above & below the eye
        if (blink > 0.004 && r < 1.14) {
          float eyeMask = smoothstep(1.12, 0.78, r);
          // Natural curved eyelid arc (warm gentle curve when closed)
          float curve = 0.24 * loc.x * loc.x;
          float meetY = 0.12;
          float arch = curve * (0.35 + 0.65 * blink);
          // Upper & lower lids meet seamlessly at meetY - arch when blink == 1.0 (zero gap!)
          float upperLid = mix(-1.20, meetY, blink) - arch;
          float lowerLid = mix(1.24, meetY, blink) - arch;

          // Eye local +Y vector in UV space (pointing downward on screen)
          vec2 downDirUV = vec2((-sinA) / u_aspect, cosA);

          // Upper eyelid coverage & lower eyelid coverage
          float upperCov = smoothstep(upperLid + 0.14, upperLid - 0.08, loc.y) * eyeMask;
          float lowerCov = smoothstep(lowerLid - 0.14, lowerLid + 0.08, loc.y) * eyeMask;

          float cov = max(upperCov, lowerCov);
          if (cov > lidBlend) {
            lidBlend = cov;
            if (upperCov >= lowerCov) {
              // Sample real textured skin/fur/scales right above upper eyelid
              float pull = ryScaled * (1.02 + clamp(loc.y + 0.6, 0.0, 1.4) * 0.28);
              lidSampleUV = v_uv - downDirUV * pull;
            } else {
              // Sample real textured cheek skin/fur right below lower eyelid
              float pull = ryScaled * (0.88 + clamp(0.6 - loc.y, 0.0, 1.2) * 0.24);
              lidSampleUV = v_uv + downDirUV * pull;
            }
          }

          // Crisp hand-drawn dark-ink lash line sweeping along the closing upper eyelid edge
          float distLash = abs(loc.y - upperLid);
          float cornerFade = smoothstep(1.04, 0.46, abs(loc.x));
          float lashBand = smoothstep(0.22, 0.04, distLash) * cornerFade * eyeMask * smoothstep(0.08, 0.32, blink);
          lashAlpha = max(lashAlpha, lashBand * 0.90);
        }
      }

      vec4 col = texture2D(u_tex, sampleUV);
      if (lidBlend > 0.001) {
        vec4 lidCol = texture2D(u_tex, clamp(lidSampleUV, 0.001, 0.999));
        // Subtle eyelid crease shading (preserves premultiplied alpha cleanly)
        lidCol.rgb *= mix(1.0, 0.94, lidBlend);
        col = mix(col, lidCol, lidBlend);
      }
      if (lashAlpha > 0.001) {
        // Warm illustration ink color (#261c17) premultiplied by existing alpha
        vec3 ink = vec3(0.145, 0.105, 0.085) * col.a;
        col.rgb = mix(col.rgb, ink, lashAlpha);
      }

      gl_FragColor = col;
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile failed: ' + log);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('Program link failed: ' + log);
    }
    return prog;
  }

  function buildGridMesh(cols, rows) {
    const verts = [];
    const indices = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        verts.push(u, v);
      }
    }
    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i0 = r * stride + c;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }
    return {
      vertices: new Float32Array(verts),
      indices: new Uint16Array(indices),
    };
  }

  // Smooth asymmetric natural blink envelope (fast close, brief hold, smooth open)
  function blinkCurve(p) {
    if (p <= 0 || p >= 1) return 0;
    if (p < 0.36) {
      const x = p / 0.36;
      return x * x * (3 - 2 * x);
    }
    if (p < 0.50) return 1.0;
    const x = (1 - p) / 0.50;
    return x * x * (3 - 2 * x);
  }

  // Quick naturalistic cat ear twitch pulse
  function twitchPulse(t, period, phase, width) {
    const cyc = ((t + phase) % period + period) % period;
    if (cyc > width) return 0;
    const x = cyc / width;
    // Double-flick or quick snap-back
    return Math.sin(x * Math.PI) * Math.sin(x * Math.PI * 1.0);
  }

  class LivingArtInstance {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.scene = opts.scene || canvas.dataset.livingArt || 'hero';
      this.src = opts.src || canvas.dataset.src;
      this.spec = SCENE_SPECS[this.scene];
      if (!this.spec) throw new Error('Unknown LivingArt scene: ' + this.scene);

      this.intensity = typeof opts.intensity === 'number' ? opts.intensity : 1.0;
      this.paused = Boolean(opts.paused);
      this.reducedMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.inView = true;
      this.destroyed = false;

      this.time = 0;
      this.lastTs = 0;
      this.interact = 0;
      this.targetInteract = 0;
      this.gaze = [0, 0];
      this.targetGaze = [0, 0];
      this.manualTime = null;
      this.forceBlink = 0;

      // Blink timers per character group
      this.blinkState = this.spec.blinkGroups.map((g) => ({
        minGap: g.minGap,
        maxGap: g.maxGap,
        dur: g.dur,
        next: g.next,
        start: -99,
      }));

      this._initWebGL();
      this._bindEvents();
      this._loadTexture();
    }

    _initWebGL() {
      const gl = this.canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      if (!gl) {
        throw new Error('WebGL unavailable');
      }
      this.gl = gl;
      this.program = createProgram(gl, buildVertexShader(this.scene), FRAGMENT_SHADER);
      gl.useProgram(this.program);

      const mesh = buildGridMesh(this.spec.cols, this.spec.rows);
      this.indexCount = mesh.indices.length;

      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);

      this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

      const aUv = gl.getAttribLocation(this.program, 'a_uv');
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

      this.loc = {
        time: gl.getUniformLocation(this.program, 'u_time'),
        aspect: gl.getUniformLocation(this.program, 'u_aspect'),
        intensity: gl.getUniformLocation(this.program, 'u_intensity'),
        interact: gl.getUniformLocation(this.program, 'u_interact'),
        pad: gl.getUniformLocation(this.program, 'u_pad'),
        twitch: gl.getUniformLocation(this.program, 'u_twitch'),
        tex: gl.getUniformLocation(this.program, 'u_tex'),
        eyeCount: gl.getUniformLocation(this.program, 'u_eyeCount'),
        eyePos: gl.getUniformLocation(this.program, 'u_eyePos[0]'),
        eyeParam: gl.getUniformLocation(this.program, 'u_eyeParam[0]'),
        gaze: gl.getUniformLocation(this.program, 'u_gaze'),
      };

      // Precompute static eye UV coordinates
      this.eyePosArr = new Float32Array(MAX_EYES * 4);
      this.eyeParamArr = new Float32Array(MAX_EYES * 4);
      const w = this.spec.width;
      const h = this.spec.height;
      this.spec.eyes.forEach((e, idx) => {
        const rad = (e[4] * Math.PI) / 180;
        this.eyePosArr[idx * 4 + 0] = e[0] / w;
        this.eyePosArr[idx * 4 + 1] = e[1] / h;
        this.eyePosArr[idx * 4 + 2] = e[2] / w;
        this.eyePosArr[idx * 4 + 3] = e[3] / h;
        this.eyeParamArr[idx * 4 + 0] = Math.cos(rad);
        this.eyeParamArr[idx * 4 + 1] = Math.sin(rad);
        this.eyeParamArr[idx * 4 + 2] = 0;
        this.eyeParamArr[idx * 4 + 3] = e[6];
      });

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);

      this.texture = gl.createTexture();
      this.ready = false;
      this._resize();
    }

    _loadTexture() {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.destroyed) return;
        this.texWidth = img.naturalWidth || this.spec.width;
        this.texHeight = img.naturalHeight || this.spec.height;
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        this.ready = true;
        this._resize();
        this.renderFrame(0);
        this.canvas.classList.add('is-living-ready');
        const box = this.canvas.closest('.living-art-box');
        if (box) box.classList.add('is-living-ready');
        this._startLoop();
      };
      img.onerror = () => {
        console.warn('[LivingArt] Failed to load texture:', this.src);
      };
      img.src = this.src;
    }

    _resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cssW = Math.max(rect.width || this.spec.width / 2, 64);
      const cssH = cssW * (this.spec.height / this.spec.width);
      const maxW = this.texWidth || this.spec.width;
      const maxH = this.texHeight || this.spec.height;
      const targetW = Math.min(Math.round(cssW * dpr), maxW);
      const targetH = Math.min(Math.round(cssH * dpr), maxH);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      if (this.gl) {
        this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      }
    }

    _bindEvents() {
      this._onResize = () => this._resize();
      global.addEventListener('resize', this._onResize, { passive: true });

      this._onPointerMove = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        if (Math.abs(nx) < 1.8 && Math.abs(ny) < 1.8) {
          this.targetGaze[0] = Math.max(-1, Math.min(1, nx));
          this.targetGaze[1] = Math.max(-1, Math.min(1, ny));
        } else {
          this.targetGaze[0] = 0;
          this.targetGaze[1] = 0;
        }
      };
      global.addEventListener('pointermove', this._onPointerMove, { passive: true });

      this._onEnter = () => {
        this.targetInteract = 1.0;
      };
      this._onLeave = () => {
        this.targetInteract = 0.0;
        this.targetGaze[0] = 0;
        this.targetGaze[1] = 0;
      };
      this._onClick = () => {
        this.triggerInteract();
      };
      this.canvas.addEventListener('pointerenter', this._onEnter);
      this.canvas.addEventListener('pointerleave', this._onLeave);
      this.canvas.addEventListener('click', this._onClick);

      if ('IntersectionObserver' in global) {
        this._io = new IntersectionObserver(
          (entries) => {
            this.inView = entries.some((en) => en.isIntersecting);
          },
          { rootMargin: '80px' }
        );
        this._io.observe(this.canvas);
      }
    }

    triggerInteract() {
      this.interact = Math.min(1.5, this.interact + 0.95);
      // Trigger a warm synchronized blink on click!
      this.blinkState.forEach((b, idx) => {
        b.start = this.time + idx * 0.07;
        b.next = this.time + b.minGap + Math.random() * (b.maxGap - b.minGap);
      });
      this.canvas.dispatchEvent(new CustomEvent('living-art:interact', { detail: { scene: this.scene } }));
    }

    setIntensity(val) {
      this.intensity = Math.max(0, Math.min(2, Number(val)));
      if (this.ready) this.renderFrame(0);
    }

    setPaused(val) {
      this.paused = Boolean(val);
      if (!this.paused) this.lastTs = performance.now();
    }

    // Deterministic render helper for visual QA / frame inspection
    renderAtTime(tSeconds, opts) {
      this.manualTime = tSeconds;
      this.time = tSeconds;
      if (opts && typeof opts.forceBlink === 'number') {
        this.forceBlink = opts.forceBlink;
      } else {
        this.forceBlink = 0;
      }
      if (opts && typeof opts.interact === 'number') {
        this.interact = opts.interact;
      }
      if (this.ready) this.renderFrame(0);
    }

    _startLoop() {
      const tick = (now) => {
        if (this.destroyed) return;
        this._raf = global.requestAnimationFrame(tick);
        if (!this.ready) return;
        if (!this.lastTs) this.lastTs = now;
        const dt = Math.min((now - this.lastTs) / 1000, 0.05);
        this.lastTs = now;

        if (document.hidden || !this.inView || this.paused || this.reducedMotion || this.manualTime !== null) {
          return;
        }
        this.time += dt;
        this.renderFrame(dt);
      };
      this._raf = global.requestAnimationFrame(tick);
    }

    renderFrame(dt) {
      const gl = this.gl;
      const t = this.time;

      // Smoothly ease interaction & cursor gaze
      const lerp = dt > 0 ? 1 - Math.exp(-dt * 6.5) : 0.25;
      if (this.manualTime === null) {
        this.interact += (this.targetInteract - this.interact) * lerp;
        this.gaze[0] += (this.targetGaze[0] - this.gaze[0]) * lerp;
        this.gaze[1] += (this.targetGaze[1] - this.gaze[1]) * lerp;
      }

      // Update per-group blinks
      const groupBlinks = this.blinkState.map((b) => {
        if (this.forceBlink > 0) return this.forceBlink;
        if (this.intensity <= 0.001) return 0;
        if (this.manualTime === null && t >= b.next) {
          b.start = t;
          b.next = t + b.minGap + Math.random() * (b.maxGap - b.minGap);
        }
        const elapsed = t - b.start;
        if (elapsed >= 0 && elapsed <= b.dur) {
          return blinkCurve(elapsed / b.dur);
        }
        return 0;
      });

      this.spec.eyes.forEach((e, idx) => {
        const grp = e[5];
        this.eyeParamArr[idx * 4 + 2] = groupBlinks[grp] || 0;
      });

      // Ear twitch pulses (4 independent natural schedules)
      const tw1 = twitchPulse(t, 5.1, 1.2, 0.24);
      const tw2 = twitchPulse(t, 6.7, 3.8, 0.22);
      const tw3 = twitchPulse(t, 4.3, 0.5, 0.20);
      const tw4 = twitchPulse(t, 5.9, 2.7, 0.21);

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.uniform1i(this.loc.tex, 0);

      gl.uniform1f(this.loc.time, t);
      gl.uniform1f(this.loc.aspect, this.spec.width / this.spec.height);
      gl.uniform1f(this.loc.intensity, this.intensity);
      gl.uniform1f(this.loc.interact, this.interact);
      gl.uniform1f(this.loc.pad, this.spec.pad);
      gl.uniform4f(this.loc.twitch, tw1, tw2, tw3, tw4);
      gl.uniform1i(this.loc.eyeCount, this.spec.eyes.length);
      gl.uniform4fv(this.loc.eyePos, this.eyePosArr);
      gl.uniform4fv(this.loc.eyeParam, this.eyeParamArr);
      gl.uniform2f(this.loc.gaze, this.gaze[0], this.gaze[1]);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    destroy() {
      this.destroyed = true;
      if (this._raf) global.cancelAnimationFrame(this._raf);
      if (this._io) this._io.disconnect();
      global.removeEventListener('resize', this._onResize);
      global.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerenter', this._onEnter);
      this.canvas.removeEventListener('pointerleave', this._onLeave);
      this.canvas.removeEventListener('click', this._onClick);
    }
  }

  function mountOne(canvas, mounted) {
    if (canvas.__livingArtInstance) return canvas.__livingArtInstance;
    try {
      const inst = new LivingArtInstance(canvas, {
        scene: canvas.dataset.livingArt,
        src: canvas.dataset.src,
        intensity: canvas.dataset.intensity ? Number(canvas.dataset.intensity) : 1.0,
      });
      canvas.__livingArtInstance = inst;
      mounted.push(inst);

      // If inside a parent button/stage, forward hover/click interaction cleanly
      const btn = canvas.closest('button, .story-visual, .footer-scene-box');
      if (btn && btn !== canvas) {
        btn.addEventListener('pointerenter', () => { inst.targetInteract = 1.0; });
        btn.addEventListener('pointerleave', () => { inst.targetInteract = 0.0; });
        btn.addEventListener('click', () => { inst.triggerInteract(); });
      }
      return inst;
    } catch (_err) {
      // WebGL unavailable: silently keep the crisp static <picture> fallback
      return null;
    }
  }

  function mountAll(root) {
    if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return [];
    }
    const scope = root || document;
    const canvases = scope.querySelectorAll('canvas[data-living-art]');
    const mounted = [];
    canvases.forEach((canvas) => {
      if (canvas.__livingArtInstance) return;
      // Lazy-mount offscreen scenes (e.g. Footer bench) only when scrolled within 280px of viewport
      if (canvas.dataset.lazy === 'true' && 'IntersectionObserver' in global) {
        const lazyIo = new IntersectionObserver(
          (entries) => {
            if (entries.some((en) => en.isIntersecting)) {
              lazyIo.disconnect();
              mountOne(canvas, mounted);
            }
          },
          { rootMargin: '280px' }
        );
        lazyIo.observe(canvas);
        return;
      }
      mountOne(canvas, mounted);
    });
    return mounted;
  }

  global.LivingArt = {
    mount(canvas, opts) {
      return new LivingArtInstance(canvas, opts || {});
    },
    mountAll,
    SPECS: SCENE_SPECS,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      global.__livingArtInstances = mountAll();
    }, { once: true });
  } else {
    global.__livingArtInstances = mountAll();
  }
})(window);
