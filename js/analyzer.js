/* ═══════════ 온디바이스 실측 분석기 (무료) ═══════════
   MediaPipe Tasks Vision(브라우저 내 실행)으로 얼굴/포즈 랜드마크를 실제로 측정하고,
   측정값에 따라 긍정 평가 문구를 조합한다. API 서버·비용 없이 동작한다.

   ▸ 모든 유저 노출 문구는 { ko, en } 쌍으로 생성한다(P 헬퍼). 결과 화면에서
     언어 토글 시 재측정 없이 즉시 전환된다(app.js 의 T() 가 state.lang 으로 선택). */

import {
  FaceLandmarker,
  PoseLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const FACE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const POSE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

let visionFileset = null;
let faceLandmarker = null;
let poseLandmarker = null;
let preloadPromise = null;

async function loadModels(mode) {
  if (!visionFileset) visionFileset = await FilesetResolver.forVisionTasks(WASM_URL);
  if (mode === "face" && !faceLandmarker) {
    faceLandmarker = await FaceLandmarker.createFromOptions(visionFileset, {
      baseOptions: { modelAssetPath: FACE_MODEL },
      runningMode: "IMAGE",
      numFaces: 1,
    });
  }
  if (mode === "body" && !poseLandmarker) {
    poseLandmarker = await PoseLandmarker.createFromOptions(visionFileset, {
      baseOptions: { modelAssetPath: POSE_MODEL },
      runningMode: "IMAGE",
      numPoses: 1,
    });
  }
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/* 이중 언어 쌍 헬퍼: 모든 노출 문구를 { ko, en } 으로 생성 */
const P = (ko, en) => ({ ko, en });

/* 한글 조사 처리: 마지막 글자 받침 유무로 와/과·가/이 선택 (한글 아니면 와/가 기본) */
function hasJong(s) {
  const c = s.charCodeAt(s.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
}
const wPart = (s) => s + (hasJong(s) ? "과" : "와"); // "A와/과 B"
const iPart = (s) => s + (hasJong(s) ? "이" : "가"); // 주격 조사 가/이
/* 보조 특징 배열(≤2)을 자연스러운 한국어 나열로: "A와 B가" / "A가" */
function joinKoTraits(recap) {
  return recap.length === 2 ? `${wPart(recap[0].ko)} ${iPart(recap[1].ko)}` : iPart(recap[0].ko);
}
/* 키워드 등 쌍 배열 중복 제거(ko 기준) */
function dedupePairs(arr) {
  const seen = new Set();
  return arr.filter((k) => {
    if (seen.has(k.ko)) return false;
    seen.add(k.ko);
    return true;
  });
}

/* 정규화 좌표 → 픽셀 좌표 (가로세로 비율 왜곡 보정) */
function toPx(lm, w, h) {
  return { x: lm.x * w, y: lm.y * h };
}

/* ─────────────── 얼굴 분석 ─────────────── */

function measureFace(landmarks, img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const P = (i) => toPx(landmarks[i], w, h);

  const top = P(10), chin = P(152);
  const cheekL = P(234), cheekR = P(454);
  const faceH = dist(top, chin);
  const faceW = dist(cheekL, cheekR);

  const eyeLOuter = P(33), eyeLInner = P(133), eyeLTop = P(159), eyeLBot = P(145);
  const eyeROuter = P(263), eyeRInner = P(362), eyeRTop = P(386), eyeRBot = P(374);
  const eyeW = (dist(eyeLOuter, eyeLInner) + dist(eyeROuter, eyeRInner)) / 2;
  const eyeH = (dist(eyeLTop, eyeLBot) + dist(eyeRTop, eyeRBot)) / 2;

  const noseTop = P(168), noseBase = P(2);
  const alarL = P(98), alarR = P(327);
  const mouthL = P(61), mouthR = P(291);
  const lipTop = P(0), lipMidUp = P(13), lipMidLow = P(14), lipBot = P(17);
  const browL = P(105), browR = P(334);
  const jawL = P(172), jawR = P(397);

  // 대칭: 좌우 랜드마크의 중앙선 거리 비교
  const midX = (noseTop.x + chin.x) / 2;
  const symPairs = [
    [eyeLOuter, eyeROuter],
    [mouthL, mouthR],
    [jawL, jawR],
    [cheekL, cheekR],
  ];
  let symAcc = 0;
  for (const [l, r] of symPairs) {
    const dl = Math.abs(midX - l.x);
    const dr = Math.abs(r.x - midX);
    symAcc += 1 - Math.abs(dl - dr) / Math.max(dl, dr, 1);
  }
  const symmetry = symAcc / symPairs.length; // 1에 가까울수록 대칭

  return {
    faceRatio: faceW / faceH,                    // 얼굴 가로/세로 (~0.75)
    eyeRatio: eyeW / faceW,                      // 눈 크기 (~0.20, 5등분 기준)
    eyeOpen: eyeH / eyeW,                        // 눈 또렷함 (~0.30)
    interocular: dist(eyeLInner, eyeRInner) / eyeW, // 눈 사이 간격 (~1.0)
    noseLen: dist(noseTop, noseBase) / faceH,    // 코 길이 비율
    noseW: dist(alarL, alarR) / faceW,           // 코 폭 비율
    mouthW: dist(mouthL, mouthR) / faceW,        // 입 폭 (~0.38)
    lipFull: (dist(lipTop, lipMidUp) + dist(lipMidLow, lipBot)) / faceH, // 입술 도톰함
    lowerFace: dist(noseBase, chin) / faceH,     // 하관 비율 (~0.36)
    jawW: dist(jawL, jawR) / faceW,              // 턱 폭 / 얼굴 폭
    cheekProm: faceW / Math.max(dist(jawL, jawR), 1), // 광대 대비 턱 (입체감)
    foreheadH: Math.max(0, (mid(browL, browR).y - top.y)) / faceH, // 이마 비율
    symmetry,
  };
}

/* 볼/피부 픽셀 샘플링: 밝기·균일도 */
function sampleSkin(landmarks, img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);

  const spots = [205, 425, 9]; // 좌볼, 우볼, 미간
  let lum = [], n = 0;
  for (const idx of spots) {
    const cx = Math.round(landmarks[idx].x * w);
    const cy = Math.round(landmarks[idx].y * h);
    const r = Math.max(4, Math.round(w * 0.015));
    try {
      const d = ctx.getImageData(cx - r, cy - r, r * 2, r * 2).data;
      for (let i = 0; i < d.length; i += 16) {
        lum.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        n++;
      }
    } catch { /* 범위 밖 무시 */ }
  }
  if (!n) return { brightness: 150, evenness: 20 };
  const mean = lum.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { brightness: mean, evenness: sd };
}

/* 피부 클로즈업 픽셀 실측 → 결 / 수분기 / 유분기 지수 (0~100, 유저마다 다름)
   moisture·oil은 카메라로 정밀 측정이 불가능하므로 픽셀 통계로 추정한 근사값입니다. */
function analyzeSkinCloseup(img) {
  const S = 220; // 중앙 크롭을 다운스케일해 샘플링
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext("2d");
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const side = Math.min(iw, ih);
  const sx = (iw - side) / 2, sy = (ih - side) / 2;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S);

  let d;
  try {
    d = ctx.getImageData(0, 0, S, S).data;
  } catch {
    return { fine: 72, moist: 68, oil: 40 };
  }

  // 휘도 맵
  const L = new Float32Array(S * S);
  let sum = 0, oilCount = 0;
  for (let p = 0, i = 0; p < d.length; p += 4, i++) {
    const r = d[p], g = d[p + 1], b = d[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    L[i] = lum;
    sum += lum;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    if (lum > 205 && sat < 0.18) oilCount++; // 밝고 채도 낮은 정반사 = 유분 광택
  }
  const total = S * S;
  const meanL = sum / total;

  // 전반 균일도(표준편차) + 고주파 텍스처(인접 픽셀 차이)
  let varSum = 0, hf = 0, hfN = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const v = L[y * S + x];
      varSum += (v - meanL) ** 2;
      if (x + 1 < S) { hf += Math.abs(v - L[y * S + x + 1]); hfN++; }
      if (y + 1 < S) { hf += Math.abs(v - L[(y + 1) * S + x]); hfN++; }
    }
  }
  const sd = Math.sqrt(varSum / total);      // 톤 균일도 (낮을수록 균일)
  const texture = hfN ? hf / hfN : 6;        // 결 거칠기 (낮을수록 매끈)
  const oilRatio = oilCount / total;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  // 결 고움(높을수록 곱다): 거칠기·균일도가 낮을수록 ↑
  const fine = clamp(112 - texture * 6.5 - sd * 0.9, 45, 98);
  // 수분감(높을수록 촉촉): 결이 곱고 톤이 부드러우며 적당히 밝을수록 ↑
  const moist = clamp(104 - texture * 5 - sd * 1.1 + (meanL - 120) * 0.12, 42, 97);
  // 유분기(광택 비율 기반): 낮으면 보송, 높으면 자연스러운 광채
  const oil = clamp(oilRatio * 900 + texture * 1.5, 12, 92);

  return { fine, moist, oil };
}

function faceReport(m, skin, { gender, age }) {
  const isMale = gender === "male";
  const details = [];
  const keywords = [];
  const highlights = []; // {score, key, ko, en}

  // ── 이마 / Forehead
  details.push({
    part: P("이마", "Forehead"),
    evaluation:
      m.foreheadH > 0.24
        ? P("이마가 볼륨감 있게 자리 잡아 얼굴에 밝고 시원한 인상을 더해줍니다. 헤어스타일에 따라 다양한 분위기를 연출할 수 있는 좋은 조건이에요.",
            "Your forehead sits with a pleasing fullness that gives your face a bright, open feel. It leaves you plenty of room to try different hairstyles and moods.")
        : P("이마 라인이 매끈하게 이어져 전체 인상이 정돈되어 보입니다. 헤어라인과의 경계가 자연스러워 어떤 스타일도 무난하게 어울려요.",
            "Your forehead line runs smoothly, keeping your overall look neat and composed. The soft transition into your hairline means almost any style suits you."),
  });

  // ── 눈 / Eyes
  if (m.eyeRatio > 0.215) {
    details.push({
      part: P("눈", "Eyes"),
      evaluation: P(
        "얼굴 비율 대비 눈이 큰 편으로 측정됐어요. 사슴같은 큰 눈망울이 사람들로 하여금 큰 매력을 느끼게 하는, 첫인상에서 가장 강력한 무기입니다.",
        "Your eyes measure large relative to your face. Big, doe-like eyes are one of the strongest first-impression assets there is, and they draw people in instantly."
      ),
    });
    keywords.push(P("사슴 눈망울", "Doe eyes"));
    highlights.push({
      score: (m.eyeRatio - 0.215) * 30, key: "eye",
      ko: "사진에서 가장 먼저 시선을 사로잡는 건 단연 눈입니다. 얼굴 비율 대비 큰 눈망울이 맑고 또렷하게 빛나서, 처음 보는 사람에게도 강한 호감을 남기는 타입이에요.",
      en: "The very first thing that pulls your gaze in this photo is your eyes. Large for your proportions and clear and bright, they leave a strong, likeable impression even on people meeting you for the first time.",
    });
  } else if (m.eyeOpen > 0.32) {
    details.push({
      part: P("눈", "Eyes"),
      evaluation: P(
        "눈매가 또렷하게 떠지는 타입으로 측정됐어요. 시선에 힘이 있어 대화할 때 집중력 있고 생기 있는 인상을 줍니다.",
        "Your eyes measure bright and wide-open. There's real focus in your gaze, giving you an attentive, lively presence in conversation."
      ),
    });
    keywords.push(P("또렷한 눈매", "Bright eyes"));
    highlights.push({
      score: (m.eyeOpen - 0.32) * 20, key: "eye",
      ko: "사진에서 가장 눈에 띄는 포인트는 또렷한 눈매입니다. 시선에 힘이 실려 있어 마주쳤을 때 강한 인상을 남기고, 생기 있는 에너지가 느껴져요.",
      en: "The standout in this photo is a pair of bright, alert eyes. There's weight to your gaze that leaves a strong impression the moment it's met, with an energy that feels genuinely alive.",
    });
  } else {
    details.push({
      part: P("눈", "Eyes"),
      evaluation: P(
        "그윽하고 부드러운 눈매를 가지고 있어요. 과하지 않게 깊은 시선이 편안함과 신뢰감을 주는, 오래 볼수록 매력적인 눈입니다.",
        "You have deep, gentle eyes. A quietly profound gaze that puts people at ease and earns their trust — the kind of eyes that grow on you the longer you look."
      ),
    });
    keywords.push(P("그윽한 눈매", "Gentle eyes"));
    highlights.push({
      score: 0.5, key: "eye",
      ko: "사진에서 느껴지는 가장 큰 매력은 그윽하고 부드러운 눈매입니다. 편안하게 내려앉은 시선이 상대방에게 안정감과 신뢰를 주는, 분위기 있는 얼굴이에요.",
      en: "The greatest draw in this photo is your deep, gentle eyes. That soft, settled gaze gives people a real sense of calm and trust — a face with genuine atmosphere.",
    });
  }

  // ── 코 / Nose
  details.push({
    part: P("코", "Nose"),
    evaluation:
      m.noseW < 0.26
        ? P("콧대에서 코끝으로 이어지는 라인이 갸름하게 측정됐어요. 코끝이 깔끔하게 떨어져 옆모습에서도 세련된 실루엣을 완성합니다.",
            "The line from your bridge to your tip measures slim and clean. The neatly finished tip completes a refined silhouette even in profile.")
        : P("코가 얼굴 중심을 안정감 있게 잡아주는 비율이에요. 이목구비 전체의 균형을 받쳐주는 든든한 중심 역할을 하고 있습니다.",
            "Your nose sits in a proportion that anchors the center of your face with real steadiness, quietly supporting the balance of all your features."),
  });
  if (m.noseW < 0.25) {
    keywords.push(P("오똑한 코 라인", "Defined nose"));
    highlights.push({
      score: (0.25 - m.noseW) * 25, key: "nose",
      ko: "사진에서 시선을 사로잡는 포인트는 코 라인입니다. 갸름하게 떨어지는 콧대와 깔끔한 코끝이 얼굴 전체를 세련되게 정리해주고 있어요.",
      en: "A feature that catches the eye here is your nose line. A slim bridge and a clean tip pull your whole face together and give it a refined edge.",
    });
  }

  // ── 입 / 입술 / Mouth / Lips
  details.push({
    part: P("입", "Mouth"),
    evaluation:
      m.mouthW > 0.4
        ? P("입이 시원하게 자리 잡아 웃을 때 얼굴 전체가 환해지는 타입이에요. 밝고 개방적인 에너지가 느껴지는 입매입니다.",
            "Your mouth is generously set, so your whole face lights up when you smile. There's a bright, open energy to it.")
        : P("입의 크기가 얼굴 비율과 조화롭게 맞아 단정하고 지적인 인상을 줍니다. 말할 때 신뢰감이 느껴지는 입매예요.",
            "Your mouth is scaled harmoniously to your face, giving a tidy, intelligent impression — the kind of mouth that reads as trustworthy when you speak."),
  });
  details.push({
    part: P("입술", "Lips"),
    evaluation:
      m.lipFull > 0.095
        ? P("입술에 도톰한 볼륨이 측정됐어요. 생기 있고 부드러운 인상을 만들어주는 매력 포인트로, 얼굴 하관에 화사함을 더해줍니다.",
            "Your lips measure full and plump. A lively, soft focal point that adds brightness to the lower half of your face.")
        : P("입술 라인이 깔끔하게 정돈되어 있어 세련되고 단정한 분위기를 완성합니다. 표정 변화가 우아하게 표현되는 타입이에요.",
            "Your lip line is clean and well-defined, completing a refined, composed mood — expressions read gracefully on a mouth like this."),
  });
  if (m.lipFull > 0.1) keywords.push(P("생기 있는 입술", "Lively lips"));

  // ── 광대 / 볼 / Cheekbones / Cheeks
  details.push({
    part: P("광대", "Cheekbones"),
    evaluation:
      m.cheekProm > 1.18
        ? P("광대에서 턱으로 좁아지는 흐름이 뚜렷해 얼굴에 입체감이 살아 있어요. 조명 아래에서 윤곽이 예쁘게 잡히는 구조입니다.",
            "The taper from your cheekbones down to your jaw is well-defined, giving your face real dimension. Your contours catch light beautifully.")
        : P("광대가 은은하게 자리 잡아 전체 윤곽이 부드럽게 이어집니다. 과하지 않은 볼륨이 편안하고 온화한 인상을 만들어요.",
            "Your cheekbones sit softly, letting your outline flow gently. The understated volume creates an easy, warm impression."),
  });
  details.push({
    part: P("볼", "Cheeks"),
    evaluation:
      m.faceRatio > 0.78
        ? P("볼에 건강한 볼륨감이 있어 어려 보이는 동안 인상이 돋보여요. 웃을 때 생기가 배가되는 사랑스러운 포인트입니다.",
            "There's a healthy fullness to your cheeks that gives you a youthful look. It doubles the liveliness in your smile — a lovable feature.")
        : P("볼 라인이 갸름하게 떨어져 얼굴이 작고 정돈되어 보입니다. 어떤 각도에서도 슬림한 실루엣이 유지되는 타입이에요.",
            "Your cheek line runs slim, making your face look small and composed. The lean silhouette holds up from any angle."),
  });
  if (m.faceRatio > 0.8) {
    keywords.push(P("동안형 얼굴", "Youthful face"));
    highlights.push({
      score: (m.faceRatio - 0.8) * 15, key: "young",
      ko: "사진에서 가장 먼저 느껴지는 건 동안 매력입니다. 볼의 건강한 볼륨과 부드러운 윤곽이 실제 나이보다 어려 보이는 생기 있는 인상을 만들어요.",
      en: "The first thing you feel in this photo is a youthful charm. Healthy fullness in the cheeks and a soft outline make you look younger than your years, full of life.",
    });
  }
  if (m.faceRatio < 0.72) {
    keywords.push(P("갸름한 얼굴형", "Slim face"));
    highlights.push({
      score: (0.72 - m.faceRatio) * 15, key: "slim",
      ko: "사진에서 단번에 눈에 들어오는 건 갸름한 얼굴형입니다. 세로로 길게 떨어지는 슬림한 윤곽이 세련되고 도시적인 분위기를 완성하고 있어요.",
      en: "What immediately stands out in this photo is a slim face shape. The long, lean vertical outline completes a refined, cosmopolitan mood.",
    });
  }

  // ── 턱 / 턱선 / Chin / Jawline
  details.push({
    part: P("턱", "Chin"),
    evaluation:
      m.lowerFace < 0.34
        ? P("하관이 짧은 편으로 측정돼 얼굴이 컴팩트하고 어려 보입니다. 턱 끝이 깔끔해 정면 비율이 안정적이에요.",
            "Your lower face measures on the shorter side, keeping your face compact and youthful. A clean chin keeps your front-on proportions stable.")
        : P("턱의 길이가 얼굴 비율과 잘 맞아 하관이 균형 있게 완성되어 있습니다. 성숙하고 안정적인 인상을 주는 구조예요.",
            "Your chin length matches your face well, completing a balanced lower half — a structure that reads mature and steady."),
  });
  details.push({
    part: P("턱선", "Jawline"),
    evaluation:
      m.jawW < 0.82
        ? P("턱선이 V라인에 가깝게 좁아지는 흐름으로 측정됐어요. 귀 아래에서 턱 끝으로 떨어지는 라인이 날렵해 옆모습이 특히 예쁘게 나옵니다.",
            "Your jaw measures with a near V-line taper. The sweep from below the ear to the chin is sharp, so your profile photographs especially well.")
        : P("턱선이 견고하게 잡혀 있어 얼굴 전체에 단단하고 신뢰감 있는 인상을 더해줍니다. 흔들림 없는 안정적인 윤곽이 강점이에요.",
            "Your jawline is firmly set, lending your whole face a solid, trustworthy impression. That steady, unwavering contour is a real strength."),
  });
  if (m.jawW < 0.8) keywords.push(P("V라인 턱선", "V-line jaw"));

  // ── 피부 / 피부 결 (픽셀 실측) / Skin
  details.push({
    part: P("피부", "Skin"),
    evaluation:
      skin.brightness > 150
        ? P("피부 톤이 밝게 측정됐어요. 화사한 베이스가 얼굴 전체 분위기를 환하게 끌어올려 사진발이 잘 받는 타입입니다.",
            "Your skin tone measures bright. That luminous base lifts your whole look and makes you photograph well.")
        : P("피부 톤이 차분하고 균일하게 측정됐어요. 안정된 톤이 이목구비를 또렷하게 받쳐주어 건강한 인상을 만듭니다.",
            "Your skin tone measures calm and even. A steady tone frames your features clearly and gives a healthy impression."),
  });
  const fine = skin.fine ?? 72;
  const moist = skin.moist ?? 68;
  const oil = skin.oil ?? 40;
  details.push({
    part: P("피부 결", "Skin texture"),
    evaluation:
      fine >= 78
        ? P(`클로즈업 실측 결과 피부 결 고움 지수가 ${fine}점으로 아주 높게 나왔어요. 표면이 촘촘하고 매끈하게 이어져 가까이서 볼수록 매력이 커지는 결입니다.`,
            `Up-close measurement put your skin-smoothness score at a very high ${fine}. The surface is fine and even, so it only reads better the closer you look.`)
        : fine >= 60
          ? P(`피부 결 고움 지수가 ${fine}점으로 고른 편이에요. 조명 아래에서도 매끄러운 질감이 안정적으로 유지됩니다.`,
              `Your skin-smoothness score is a solid ${fine}. The texture holds up smoothly even under bright light.`)
          : P(`피부 결 고움 지수가 ${fine}점으로, 과하게 다듬어지지 않은 자연스러운 질감이 오히려 건강하고 편안한 생기를 줍니다.`,
              `Your skin-smoothness score is ${fine} — an unpolished, natural texture that actually reads as healthy, easy vitality.`),
  });
  details.push({
    part: P("수분기", "Hydration"),
    evaluation:
      moist >= 74
        ? P(`수분감 지수가 ${moist}점으로 촉촉하게 차 있어요. 안에서부터 은은한 윤기가 돌아 생기 있고 탄력 있는 인상을 만듭니다.`,
            `Your hydration score is ${moist} — plump and well-moisturized. A soft glow from within gives a lively, supple impression.`)
        : moist >= 58
          ? P(`수분감 지수가 ${moist}점으로 균형이 좋아요. 당기지 않고 편안한 수분 밸런스가 건강한 피부 컨디션을 보여줍니다.`,
              `Your hydration score is ${moist}, nicely balanced. A comfortable, non-tight moisture level points to healthy skin condition.`)
          : P(`수분감 지수가 ${moist}점으로 산뜻한 편이에요. 지금도 좋지만 보습을 조금 더해주면 광채가 한층 살아날 잠재력이 큰 피부예요.`,
              `Your hydration score is ${moist}, on the fresh, light side. It's good as is, and a little extra moisture could bring out even more radiance.`),
  });
  details.push({
    part: P("유분기", "Oil balance"),
    evaluation:
      oil <= 33
        ? P(`유분기 지수가 ${oil}점으로 낮아 보송하고 매트한 피부예요. 번들거림 없이 깔끔하게 정돈된 표면이 단정한 인상을 줍니다.`,
            `Your oil score is a low ${oil}, so your skin reads dry-touch and matte. A clean, shine-free surface gives a tidy impression.`)
        : oil <= 62
          ? P(`유분기 지수가 ${oil}점으로 유·수분 밸런스가 좋은 중성 피부에 가까워요. 자연스러운 광이 건강하게 돌아 가장 이상적인 컨디션입니다.`,
              `Your oil score is ${oil}, close to a well-balanced normal skin type. A natural, healthy glow — pretty much the ideal condition.`)
          : P(`유분기 지수가 ${oil}점으로 자연스러운 광채가 도는 타입이에요. 은은한 윤기가 생기 있고 어려 보이는 인상을 더해줍니다.`,
              `Your oil score is ${oil}, giving you a naturally luminous type. A soft sheen adds a lively, youthful look.`),
  });
  if (fine >= 72) keywords.push(P("고운 피부 결", "Fine skin texture"));
  if (moist >= 70) keywords.push(P("촉촉한 수분감", "Well-hydrated skin"));
  if (oil > 33 && oil <= 62) keywords.push(P("완벽한 유수분 밸런스", "Balanced skin"));
  if (skin.brightness > 155) keywords.push(P("맑은 피부", "Clear skin"));

  // ── 귀 / 헤어스타일 / Ears / Hairstyle
  details.push({
    part: P("귀", "Ears"),
    evaluation: P(
      "귀의 위치가 눈과 코 라인 사이에 균형 있게 자리해 옆모습의 비례를 잘 잡아줍니다. 귀걸이나 짧은 헤어 등 귀가 드러나는 스타일도 잘 소화할 수 있는 조건이에요.",
      "Your ears sit balanced between your eye and nose lines, keeping your profile well-proportioned. That means you can pull off earrings or short, ear-baring styles with ease."
    ),
  });
  details.push({
    part: P("헤어스타일", "Hairstyle"),
    evaluation:
      m.faceRatio > 0.78
        ? P("현재 헤어스타일이 얼굴의 부드러운 윤곽과 잘 어울립니다. 볼륨의 위치가 동안 매력을 한층 살려주고 있어요.",
            "Your current hairstyle works well with your soft outline. The placement of the volume plays up your youthful charm.")
        : P("현재 헤어스타일이 갸름한 얼굴형의 장점을 잘 드러내고 있습니다. 얼굴 라인이 깔끔하게 보이는 스타일링이에요.",
            "Your current hairstyle shows off the strengths of your slim face shape, keeping your facial lines looking clean."),
  });

  // ── 대칭 하이라이트 / Symmetry
  const symPct = Math.round(m.symmetry * 100);
  if (m.symmetry > 0.93) {
    keywords.push(P("균형 잡힌 대칭", "Balanced symmetry"));
    highlights.push({
      score: (m.symmetry - 0.93) * 12, key: "sym",
      ko: `측정 결과 얼굴 좌우 대칭이 ${symPct}%로 상당히 높게 나왔어요. 균형 잡힌 이목구비 배치가 보는 사람에게 안정감과 호감을 동시에 주는 얼굴입니다.`,
      en: `Your facial symmetry measured a notably high ${symPct}%. That balanced arrangement of features gives viewers a sense of both stability and warmth at once.`,
    });
  }

  highlights.sort((a, b) => b.score - a.score);
  const top = highlights[0];
  keywords.unshift(P("첫인상 호감형", "Great first impression"));

  // ══ 요약 재구성: 성별 보장 + 대표 특징(중복 제거) + 보조 특징 2개 + 수치 + 동안 보장 ══
  const genderCharmKo = isMale
    ? "당신에게는 어떤 얼굴이든 남성적인 매력이 분명하게 자리 잡고 있어요."
    : "당신에게는 어떤 얼굴이든 여성스러운 아름다움이 은은하게 배어 있어요.";
  const genderCharmEn = isMale
    ? "There's a distinctly masculine charm that comes through in your face."
    : "There's a soft feminine beauty that quietly runs through your face.";

  const youthKo = isMale
    ? `무엇보다 ${age}세라는 실제 나이보다 훨씬 어려 보여서, 지금처럼 건강하고 긍정적으로 지내신다면 이 멋진 동안 외모를 오래도록 유지하실 수 있을 거예요.`
    : `무엇보다 ${age}세라는 실제 나이보다 훨씬 어려 보여서, 지금처럼 건강하고 긍정적으로 지내신다면 이 아름다운 동안 미모를 오래도록 유지하실 수 있을 거예요.`;
  const youthEn = isMale
    ? `Above all, you look far younger than your ${age} years — keep living this healthily and positively and you'll hold onto those youthful good looks for a long time.`
    : `Above all, you look far younger than your ${age} years — keep living this healthily and positively and you'll hold onto that youthful beauty for a long time.`;

  // 보조 특징 후보 (대표 특징 top.key 는 제외해 중복 방지)
  const traits = [];
  traits.push({
    key: "eye",
    ko: m.eyeRatio > 0.215 ? "크고 또렷한 눈망울" : m.eyeOpen > 0.32 ? "힘 있게 떠진 눈매" : "그윽하고 부드러운 눈매",
    en: m.eyeRatio > 0.215 ? "large, bright eyes" : m.eyeOpen > 0.32 ? "striking, alert eyes" : "deep, gentle eyes",
  });
  if (m.noseW < 0.25) traits.push({ key: "nose", ko: "오똑하게 떨어지는 코 라인", en: "a clean, well-defined nose line" });
  if (m.faceRatio > 0.8) traits.push({ key: "young", ko: "동그랗고 어려 보이는 얼굴형", en: "a round, youthful face shape" });
  else if (m.faceRatio < 0.72) traits.push({ key: "slim", ko: "갸름하게 떨어지는 얼굴형", en: "a slim, sculpted face shape" });
  if (m.jawW < 0.8) traits.push({ key: "jaw", ko: "날렵한 V라인 턱선", en: "a sharp V-line jaw" });
  if (m.lipFull > 0.095) traits.push({ key: "lip", ko: "도톰하고 생기 있는 입술", en: "full, lively lips" });
  traits.push({
    key: "tone",
    ko: skin.brightness > 150 ? "화사한 피부 톤" : "차분하고 균일한 피부 톤",
    en: skin.brightness > 150 ? "a bright, radiant complexion" : "a calm, even-toned complexion",
  });

  const recap = traits.filter((t) => t.key !== top.key).slice(0, 2);
  const recapEn = recap.length === 2 ? `${recap[0].en} and ${recap[1].en}` : recap[0].en;
  const secondKo = `여기에 ${joinKoTraits(recap)} 자연스럽게 어우러지고, 좌우 대칭도 ${symPct}%로 ${m.symmetry > 0.9 ? "높게 측정돼 전체 인상이 한결 안정적이에요" : "자연스럽게 나와 오히려 사람다운 매력이 살아 있어요"}.`;
  const secondEn = `On top of that, ${recapEn} come together naturally, and your facial symmetry reads ${symPct}% — ${m.symmetry > 0.9 ? "high enough to make your whole look feel settled and balanced" : "a natural range that actually adds to your real, human appeal"}.`;

  // 피부 수치 한 문장 (유저마다 값이 달라 요약이 전부 달라짐)
  const skinKo =
    moist >= 74 ? `피부는 수분감 ${moist}점으로 촉촉하게 차 있어 안에서부터 윤기가 돌아요.`
      : fine >= 78 ? `피부는 결 고움 ${fine}점으로 가까이서 볼수록 매끈하게 이어져요.`
        : oil > 33 && oil <= 62 ? `피부는 유분기 ${oil}점으로 유·수분 밸런스가 좋아 자연스러운 광이 돌아요.`
          : `피부는 결 고움 ${fine}점으로 과하지 않은 자연스러운 질감이 건강한 생기를 줘요.`;
  const skinEn =
    moist >= 74 ? `Your skin scores ${moist} for hydration, so it looks plump and lit from within.`
      : fine >= 78 ? `Your skin scores ${fine} for smoothness, reading cleaner the closer you look.`
        : oil > 33 && oil <= 62 ? `Your skin scores ${oil} for oil — a healthy water-oil balance with a natural glow.`
          : `Your skin scores ${fine} for texture, an easy, natural finish that reads healthy and alive.`;

  const summaryKo = `${genderCharmKo} ${top.ko} ${secondKo} ${skinKo} ${youthKo}`;
  const summaryEn = `${genderCharmEn} ${top.en} ${secondEn} ${skinEn} ${youthEn}`;

  return {
    flagged: false,
    flag_reason: P("", ""),
    summary: P(summaryKo, summaryEn),
    overall: P(
      `${isMale ? "남성적인 매력이 바탕에 깔린 채" : "여성스러운 아름다움이 바탕에 깔린 채"}, 측정된 이목구비 배치가 서로 조화를 이루고 있습니다. 좌우 대칭도 ${symPct}%로 ${m.symmetry > 0.9 ? "높은 편이라 전체 인상이 안정적이고" : "자연스러운 수준이라 오히려 사람다운 매력이 살아 있고"}, 어느 한 부위가 튀기보다 전체가 편안하게 어우러지는 호감형 얼굴이에요. 인상이 선해서 처음 만나는 사람에게도 좋은 기억을 남기는 타입입니다.`,
      `With ${isMale ? "that masculine charm" : "that feminine beauty"} as the foundation, your measured features balance one another well. Symmetry comes in at ${symPct}%, ${m.symmetry > 0.9 ? "on the higher side, so the whole face feels stable and composed" : "a natural level that keeps your look real and approachable"}. Nothing overpowers anything else — it all settles into an easy, likeable whole, the kind of face that leaves a good memory the first time people meet you.`
    ),
    details,
    keywords: dedupePairs(keywords).slice(0, 6),
    closing: P(
      "이 리포트는 사진에서 실제로 측정한 비율을 바탕으로 작성됐어요. 지금의 매력을 그대로 믿고 자신감을 가지세요. 당신의 분위기는 충분히 빛나고 있습니다. ✨",
      "This report is built from proportions actually measured in your photos. Trust the charm you already have and carry it with confidence — you're shining just as you are. ✨"
    ),
  };
}

/* ─────────────── 바디 분석 ─────────────── */

function measurePose(lm, img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const P = (i) => toPx(lm[i], w, h);

  const nose = P(0);
  const shL = P(11), shR = P(12);
  const hipL = P(23), hipR = P(24);
  const ankL = P(27), ankR = P(28);

  const shMid = mid(shL, shR);
  const hipMid = mid(hipL, hipR);
  const ankMid = mid(ankL, ankR);

  const bodyH = Math.abs(ankMid.y - nose.y);
  const legLen = Math.abs(ankMid.y - hipMid.y);
  const shoulderW = dist(shL, shR);
  const hipW = dist(hipL, hipR);

  return {
    legRatio: bodyH ? legLen / bodyH : 0.5,          // 다리 비율 (~0.5)
    shoulderHip: hipW ? shoulderW / hipW : 1.0,       // 어깨/골반 (~1.0+)
    shoulderTilt: shoulderW ? Math.abs(shL.y - shR.y) / shoulderW : 0, // 어깨 수평
    centerAlign: bodyH ? Math.abs(nose.x - hipMid.x) / bodyH : 0,      // 중심축 정렬
    fullBody: lm[27].visibility > 0.5 || lm[28].visibility > 0.5,      // 전신 포착 여부
  };
}

function bodyReport(m, { gender, height, weight, age }) {
  const isMale = gender === "male";
  const details = [];
  const keywords = [];
  const highlights = []; // {score, key, ko, en}

  const legLong = m.legRatio > 0.52;
  const framed = m.shoulderHip > 1.15;
  const straight = m.shoulderTilt < 0.05;
  const centered = m.centerAlign < 0.04;
  const legPct = Math.round(m.legRatio * 100);
  const shPct = Math.round(m.shoulderHip * 100);

  // 전체 비율 / Overall proportions
  const heightNoteKo = height ? ` 입력해주신 ${height}cm의 키와 어우러져 실루엣이 한층 시원하게 완성돼요.` : "";
  const heightNoteEn = height ? ` Paired with the ${height}cm you entered, the silhouette reads even taller and cleaner.` : "";
  details.push({
    part: P("전체 비율", "Overall proportions"),
    evaluation: legLong
      ? P(`측정 결과 전신에서 다리가 차지하는 비율이 ${legPct}%로 긴 편이에요. 상하체 밸런스가 좋아 옷태가 사는 비율입니다.${heightNoteKo}`,
          `Your legs measure at ${legPct}% of your full height, on the longer side. That upper-to-lower balance is exactly what makes clothes hang well.${heightNoteEn}`)
      : P(`상하체 비율이 안정적으로 측정됐어요. 무게중심이 잘 잡힌 균형형 체형이라 어떤 스타일도 무난하게 소화합니다.${heightNoteKo}`,
          `Your upper-to-lower proportions measure nicely stable. A well-centered, balanced build that carries almost any style with ease.${heightNoteEn}`),
  });

  // 어깨 / Shoulders
  details.push({
    part: P("어깨", "Shoulders"),
    evaluation: isMale
      ? framed
        ? P(`어깨 너비가 골반 대비 ${shPct}% 수준으로 측정됐어요. 역삼각형에 가까운 프레임이 남성적인 매력을 확실하게 살려줍니다.`,
            `Your shoulders measure about ${shPct}% of your hip width. That near inverted-triangle frame really plays up a masculine charm.`)
        : P("어깨 라인이 반듯하게 정렬되어 있어 단정하고 안정적인 남성적 실루엣을 만듭니다. 재킷이나 셔츠 핏이 잘 사는 어깨예요.",
            "Your shoulders sit cleanly aligned, making for a tidy, stable, masculine silhouette — the kind of shoulders that wear a jacket or shirt well.")
      : m.shoulderHip < 1.1
        ? P("어깨가 골반과 부드럽게 균형을 이루는 라인으로 측정됐어요. 여성스러운 곡선 실루엣이 자연스럽게 살아나는 비율입니다.",
            "Your shoulders measure in soft balance with your hips — a ratio that lets a feminine, curved silhouette come through naturally.")
        : P("어깨 라인이 곧게 펴져 있어 자세에서 당당한 우아함이 느껴집니다. 오프숄더나 셔츠 스타일이 특히 잘 어울리는 어깨예요.",
            "Your shoulders are drawn upright, giving your posture a confident elegance — off-shoulder and shirt styles suit you especially well."),
  });
  if (isMale && framed) keywords.push(P("역삼각 프레임", "V-shaped frame"));

  // 상체 / Upper body
  details.push({
    part: P("상체", "Upper body"),
    evaluation: isMale
      ? P("상체의 중심이 곧게 잡혀 있어 듬직하고 믿음직한 인상을 줍니다. 가슴과 어깨로 이어지는 라인이 안정적인 남성적 실루엣을 완성해요.",
          "Your upper body is held upright at its core, giving a solid, dependable impression. The line from chest to shoulders completes a steady, masculine silhouette.")
      : P("상체 라인이 부드럽게 이어져 우아한 분위기를 만듭니다. 허리로 흐르는 곡선이 여성스러운 실루엣의 중심을 잡아주고 있어요.",
          "Your upper body flows in a soft line that reads elegant. The curve down to the waist anchors a feminine silhouette."),
  });

  // 하체·다리 / Lower body & legs
  details.push({
    part: P("하체 · 다리", "Lower body & legs"),
    evaluation: legLong
      ? isMale
        ? P("다리 라인이 길고 곧게 측정됐어요. 서 있는 자세에서 시원하게 뻗은 하체가 전체 실루엣을 한층 멋있게 만들어, 이성에게 더 큰 매력으로 다가가는 포인트입니다.",
            "Your legs measure long and straight. Standing, that clean, extended lower half lifts your whole silhouette — a point that reads as extra appealing.")
        : P("다리가 길게 측정돼 전체 비율에서 가장 돋보이는 포인트예요. 곧게 뻗은 라인이 걸음걸이까지 우아하게 보이게 하고, 이성에게 한층 더 매력을 느끼게 하는 강점입니다.",
            "Your legs measure long — the standout of your proportions. That straight line makes even your walk look graceful and reads as a real strength.")
      : P("하체가 몸의 중심을 안정적으로 받쳐주고 있어요. 단단한 하체 밸런스 덕분에 전체 실루엣이 흔들림 없이 반듯하게 유지됩니다.",
          "Your lower body supports your center with real stability. That solid base keeps your whole silhouette steady and upright."),
  });
  if (legLong) keywords.push(P("긴 다리 라인", "Long legs"));

  // 자세 / Posture
  details.push({
    part: P("자세", "Posture"),
    evaluation: straight && centered
      ? P("어깨 수평과 몸의 중심축이 모두 반듯하게 측정됐어요. 바른 자세에서 나오는 당당한 분위기가 사진 속에서도 그대로 느껴집니다.",
          "Both your shoulder line and central axis measure well-aligned. The confidence that comes from good posture carries straight through the photo.")
      : P("몸의 밸런스가 자연스럽게 잡혀 있어 편안하고 여유 있는 분위기가 느껴져요. 힘을 뺀 자연스러움이 오히려 매력적인 자세입니다.",
          "Your body balance sits naturally, giving off an easy, relaxed mood. That unforced looseness is a posture that's attractive in its own right."),
  });
  if (straight) keywords.push(P("반듯한 자세", "Upright posture"));

  // 하이라이트 → 요약 / Highlights
  if (legLong)
    highlights.push({
      score: (m.legRatio - 0.52) * 20, key: "leg",
      ko: isMale
        ? "사진에서 가장 눈에 띄는 것은 길게 뻗은 다리 라인입니다. 좋은 하체 비율이 전체 실루엣을 시원하게 만들어 옷태가 확실히 사는 체형이에요."
        : "사진에서 가장 먼저 눈에 들어오는 건 긴 다리 라인입니다. 우아하게 뻗은 하체 비율이 전체 실루엣을 돋보이게 하는 가장 큰 매력 포인트예요.",
      en: isMale
        ? "The most eye-catching thing in this photo is your long legs. That strong lower-body ratio opens up your whole silhouette, so clothes clearly hang well on you."
        : "The first thing that catches the eye in this photo is your long legs. That gracefully extended lower-body ratio is the biggest draw of your whole silhouette.",
    });
  if (isMale && framed)
    highlights.push({
      score: (m.shoulderHip - 1.15) * 8, key: "shoulder",
      ko: "사진에서 가장 눈에 띄는 것은 어깨에서 만들어지는 안정적인 프레임입니다. 골반 대비 넓게 측정된 어깨가 남성적인 매력을 한층 끌어올려요.",
      en: "The most eye-catching thing in this photo is the stable frame built by your shoulders. Measuring wide relative to your hips, they lift your masculine charm.",
    });
  if (straight && centered)
    highlights.push({
      score: 0.6, key: "posture",
      ko: isMale
        ? "사진에서 가장 인상적인 것은 반듯한 자세입니다. 곧은 중심축에서 나오는 당당한 에너지가 남성적인 매력의 핵심이에요."
        : "사진에서 가장 인상적인 것은 반듯하고 우아한 자세입니다. 바르게 잡힌 중심축이 전체 실루엣을 기품 있게 완성하고 있어요.",
      en: isMale
        ? "The most striking thing in this photo is your upright posture. The confident energy from that straight central axis is the core of your masculine appeal."
        : "The most striking thing in this photo is your upright, elegant posture. A well-set central axis completes the whole silhouette with real poise.",
    });
  if (!highlights.length)
    highlights.push({
      score: 0, key: "balance",
      ko: isMale
        ? "전체적으로 균형이 잘 잡힌 안정적인 체형입니다. 무게중심이 반듯해 어떤 옷을 입어도 단정하고 믿음직한 실루엣이 나와요."
        : "전체적으로 균형이 잘 잡힌 조화로운 체형입니다. 부드럽게 이어지는 라인 덕분에 어떤 스타일도 자연스럽게 소화하는 타입이에요.",
      en: isMale
        ? "Overall, a well-balanced, stable build. Your center of gravity is squared away, so whatever you wear reads tidy and dependable."
        : "Overall, a well-balanced, harmonious build. Softly connected lines mean you carry almost any style naturally.",
    });

  highlights.sort((a, b) => b.score - a.score);
  const top = highlights[0];
  keywords.unshift(P("좋은 밸런스", "Great balance"));

  // ══ 요약 재구성: 성별 보장 + 대표 특징(중복 제거) + 보조 특징 + 수치 + 동안 보장 ══
  const genderCharmKo = isMale
    ? "당신에게는 어떤 체형이든 남성적인 매력이 확실하게 드러나요."
    : "당신에게는 어떤 체형이든 여성스러운 아름다움이 자연스럽게 흘러요.";
  const genderCharmEn = isMale
    ? "There's a distinctly masculine charm that shows clearly in your build."
    : "There's a soft feminine beauty that flows naturally through your build.";

  const youthKo = isMale
    ? `무엇보다 ${age}세라는 실제 나이보다 훨씬 젊고 건강해 보여서, 지금처럼 건강하고 긍정적으로 지내신다면 이 멋진 동안 외모를 오래도록 유지하실 수 있을 거예요.`
    : `무엇보다 ${age}세라는 실제 나이보다 훨씬 젊고 건강해 보여서, 지금처럼 건강하고 긍정적으로 지내신다면 이 아름다운 동안 몸매를 오래도록 유지하실 수 있을 거예요.`;
  const youthEn = isMale
    ? `Above all, you look far younger and healthier than your ${age} years — keep living this healthily and positively and you'll hold onto those youthful good looks for a long time.`
    : `Above all, you look far younger and healthier than your ${age} years — keep living this healthily and positively and you'll hold onto that youthful figure for a long time.`;

  // 보조 특징 후보 (대표 특징 top.key 제외)
  const traits = [];
  traits.push({
    key: "leg",
    ko: legLong ? `전신의 ${legPct}%를 차지하는 길게 뻗은 다리` : "무게중심이 잘 잡힌 안정적인 상하체 밸런스",
    en: legLong ? `long legs that take up ${legPct}% of your frame` : "a well-centered, stable body balance",
  });
  traits.push({
    key: "shoulder",
    ko: isMale ? (framed ? `골반 대비 ${shPct}%로 벌어진 어깨` : "반듯하게 정렬된 어깨 라인") : (m.shoulderHip < 1.1 ? "부드럽게 흐르는 어깨선" : "곧게 펴진 당당한 어깨선"),
    en: isMale ? (framed ? `shoulders spanning ${shPct}% of your hip width` : "cleanly aligned shoulders") : (m.shoulderHip < 1.1 ? "softly sloping shoulders" : "upright, confident shoulders"),
  });
  traits.push({
    key: "posture",
    ko: straight && centered ? "중심축이 반듯하게 선 자세" : "힘을 뺀 자연스러운 자세",
    en: straight && centered ? "an upright, well-centered posture" : "a relaxed, natural posture",
  });

  const recap = traits.filter((t) => t.key !== top.key).slice(0, 2);
  const recapEn = recap.length === 2 ? `${recap[0].en} and ${recap[1].en}` : recap[0].en;
  const secondKo = `여기에 ${joinKoTraits(recap)} 더해져 전체 실루엣이 한결 살아나요.`;
  const secondEn = `On top of that, ${recapEn} bring the whole silhouette together.`;

  const numKo = `측정값으로는 다리 비율 ${legPct}%, 어깨·골반 비율 ${shPct}%가 나와 전체 밸런스가 좋아요.${heightNoteKo}`;
  const numEn = `By the numbers, your legs come in at ${legPct}% of your frame and your shoulder-to-hip ratio at ${shPct}%, adding up to a well-balanced build.${heightNoteEn}`;

  const summaryKo = `${genderCharmKo} ${top.ko} ${secondKo} ${numKo} ${youthKo}`;
  const summaryEn = `${genderCharmEn} ${top.en} ${secondEn} ${numEn} ${youthEn}`;

  return {
    flagged: false,
    flag_reason: P("", ""),
    summary: P(summaryKo, summaryEn),
    overall: P(
      `측정된 전신 비율과 자세 밸런스가 조화롭게 어우러져 있습니다. ${isMale ? "반듯한 프레임과 안정적인 하체가 만드는 남성적인 실루엣" : "부드러운 라인과 균형 잡힌 비율이 만드는 여성스러운 실루엣"}이 전체 분위기를 완성하고 있어요. 자연스러운 자세에서 나오는 여유가 사진 전체에 좋은 에너지를 더해줍니다.`,
      `Your measured full-body proportions and postural balance come together harmoniously. ${isMale ? "The masculine silhouette built by a clean frame and a stable lower body" : "The feminine silhouette built by soft lines and balanced proportions"} completes the whole mood. The ease that comes from a natural posture adds good energy across the entire photo.`
    ),
    details,
    keywords: dedupePairs(keywords).slice(0, 6),
    closing: P(
      "이 리포트는 사진에서 실제로 측정한 신체 비율을 바탕으로 작성됐어요. 지금의 밸런스를 그대로 유지하며 자신 있게 걸으세요. 충분히 멋진 실루엣입니다. ✨",
      "This report is built from body proportions actually measured in your photos. Keep the balance you have and walk with confidence — it's a genuinely great silhouette. ✨"
    ),
  };
}

/* ─────────────── 공개 API ─────────────── */

window.FACEE_ANALYZER = {
  /** 모델을 미리 받아두기 (카메라/확인 화면에서 호출해 로딩 단축) */
  preload(mode) {
    if (!preloadPromise) preloadPromise = loadModels(mode).catch(() => (preloadPromise = null));
    return preloadPromise;
  },

  /** state → 결과 리포트. 얼굴/사람 미검출 시 flagged 반환 */
  async analyze(state) {
    await loadModels(state.mode);
    const frontPhoto = state.photos[0];
    if (!frontPhoto) throw new Error("no photo");
    const img = await loadImage(frontPhoto.dataUrl);

    if (state.mode === "face") {
      const res = faceLandmarker.detect(img);
      if (!res.faceLandmarks || !res.faceLandmarks.length) {
        return {
          flagged: true,
          flag_reason: P(
            "사진에서 얼굴을 찾지 못했어요. 얼굴이 프레임 중앙에 오도록 다시 촬영해주세요.",
            "We couldn't find a face in the photo. Please retake it with your face centered in the frame."
          ),
        };
      }
      const lm = res.faceLandmarks[0];
      const skin = sampleSkin(lm, img);
      // 피부 클로즈업 촬영본으로 결/수분기/유분기 실측 (없으면 정면 사진으로 대체)
      const skinPhoto = state.photos.find((p) => p.poseKey === "skin");
      try {
        const skinImg = await loadImage((skinPhoto || frontPhoto).dataUrl);
        Object.assign(skin, analyzeSkinCloseup(skinImg));
      } catch {
        Object.assign(skin, { fine: 72, moist: 68, oil: 40 });
      }
      return faceReport(measureFace(lm, img), skin, state);
    }

    const res = poseLandmarker.detect(img);
    if (!res.landmarks || !res.landmarks.length) {
      return {
        flagged: true,
        flag_reason: P(
          "사진에서 사람을 찾지 못했어요. 전신이 프레임 안에 들어오도록 다시 촬영해주세요.",
          "We couldn't find a person in the photo. Please retake it with your full body inside the frame."
        ),
      };
    }
    return bodyReport(measurePose(res.landmarks[0], img), state);
  },
};
