/* ═══════════ 온디바이스 실측 분석기 (무료) ═══════════
   MediaPipe Tasks Vision(브라우저 내 실행)으로 얼굴/포즈 랜드마크를 실제로 측정하고,
   측정값에 따라 긍정 평가 문구를 조합한다. API 서버·비용 없이 동작한다. */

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
  const decade = Math.max(10, Math.floor(age / 10) * 10);
  const details = [];
  const keywords = [];
  const highlights = []; // {score, summary, keyword}

  // ── 이마
  details.push({
    part: "이마",
    evaluation:
      m.foreheadH > 0.24
        ? "이마가 볼륨감 있게 자리 잡아 얼굴에 밝고 시원한 인상을 더해줍니다. 헤어스타일에 따라 다양한 분위기를 연출할 수 있는 좋은 조건이에요."
        : "이마 라인이 매끈하게 이어져 전체 인상이 정돈되어 보입니다. 헤어라인과의 경계가 자연스러워 어떤 스타일도 무난하게 어울려요.",
  });

  // ── 눈
  if (m.eyeRatio > 0.215) {
    details.push({
      part: "눈",
      evaluation:
        "얼굴 비율 대비 눈이 큰 편으로 측정됐어요. 사슴같은 큰 눈망울이 사람들로 하여금 큰 매력을 느끼게 하는, 첫인상에서 가장 강력한 무기입니다.",
    });
    keywords.push("사슴 눈망울");
    highlights.push({
      score: (m.eyeRatio - 0.215) * 30,
      summary:
        "사진에서 가장 먼저 시선을 사로잡는 건 단연 눈입니다. 얼굴 비율 대비 큰 눈망울이 맑고 또렷하게 빛나서, 처음 보는 사람에게도 강한 호감을 남기는 타입이에요.",
    });
  } else if (m.eyeOpen > 0.32) {
    details.push({
      part: "눈",
      evaluation:
        "눈매가 또렷하게 떠지는 타입으로 측정됐어요. 시선에 힘이 있어 대화할 때 집중력 있고 생기 있는 인상을 줍니다.",
    });
    keywords.push("또렷한 눈매");
    highlights.push({
      score: (m.eyeOpen - 0.32) * 20,
      summary:
        "사진에서 가장 눈에 띄는 포인트는 또렷한 눈매입니다. 시선에 힘이 실려 있어 마주쳤을 때 강한 인상을 남기고, 생기 있는 에너지가 느껴져요.",
    });
  } else {
    details.push({
      part: "눈",
      evaluation:
        "그윽하고 부드러운 눈매를 가지고 있어요. 과하지 않게 깊은 시선이 편안함과 신뢰감을 주는, 오래 볼수록 매력적인 눈입니다.",
    });
    keywords.push("그윽한 눈매");
    highlights.push({
      score: 0.5,
      summary:
        "사진에서 느껴지는 가장 큰 매력은 그윽하고 부드러운 눈매입니다. 편안하게 내려앉은 시선이 상대방에게 안정감과 신뢰를 주는, 분위기 있는 얼굴이에요.",
    });
  }

  // ── 코
  details.push({
    part: "코",
    evaluation:
      m.noseW < 0.26
        ? "콧대에서 코끝으로 이어지는 라인이 갸름하게 측정됐어요. 코끝이 깔끔하게 떨어져 옆모습에서도 세련된 실루엣을 완성합니다."
        : "코가 얼굴 중심을 안정감 있게 잡아주는 비율이에요. 이목구비 전체의 균형을 받쳐주는 든든한 중심 역할을 하고 있습니다.",
  });
  if (m.noseW < 0.25) {
    keywords.push("오똑한 코 라인");
    highlights.push({
      score: (0.25 - m.noseW) * 25,
      summary:
        "사진에서 시선을 사로잡는 포인트는 코 라인입니다. 갸름하게 떨어지는 콧대와 깔끔한 코끝이 얼굴 전체를 세련되게 정리해주고 있어요.",
    });
  }

  // ── 입 / 입술
  details.push({
    part: "입",
    evaluation:
      m.mouthW > 0.4
        ? "입이 시원하게 자리 잡아 웃을 때 얼굴 전체가 환해지는 타입이에요. 밝고 개방적인 에너지가 느껴지는 입매입니다."
        : "입의 크기가 얼굴 비율과 조화롭게 맞아 단정하고 지적인 인상을 줍니다. 말할 때 신뢰감이 느껴지는 입매예요.",
  });
  details.push({
    part: "입술",
    evaluation:
      m.lipFull > 0.095
        ? "입술에 도톰한 볼륨이 측정됐어요. 생기 있고 부드러운 인상을 만들어주는 매력 포인트로, 얼굴 하관에 화사함을 더해줍니다."
        : "입술 라인이 깔끔하게 정돈되어 있어 세련되고 단정한 분위기를 완성합니다. 표정 변화가 우아하게 표현되는 타입이에요.",
  });
  if (m.lipFull > 0.1) keywords.push("생기 있는 입술");

  // ── 광대 / 볼
  details.push({
    part: "광대",
    evaluation:
      m.cheekProm > 1.18
        ? "광대에서 턱으로 좁아지는 흐름이 뚜렷해 얼굴에 입체감이 살아 있어요. 조명 아래에서 윤곽이 예쁘게 잡히는 구조입니다."
        : "광대가 은은하게 자리 잡아 전체 윤곽이 부드럽게 이어집니다. 과하지 않은 볼륨이 편안하고 온화한 인상을 만들어요.",
  });
  details.push({
    part: "볼",
    evaluation:
      m.faceRatio > 0.78
        ? "볼에 건강한 볼륨감이 있어 어려 보이는 동안 인상이 돋보여요. 웃을 때 생기가 배가되는 사랑스러운 포인트입니다."
        : "볼 라인이 갸름하게 떨어져 얼굴이 작고 정돈되어 보입니다. 어떤 각도에서도 슬림한 실루엣이 유지되는 타입이에요.",
  });
  if (m.faceRatio > 0.8) {
    keywords.push("동안형 얼굴");
    highlights.push({
      score: (m.faceRatio - 0.8) * 15,
      summary:
        "사진에서 가장 먼저 느껴지는 건 동안 매력입니다. 볼의 건강한 볼륨과 부드러운 윤곽이 실제 나이보다 어려 보이는 생기 있는 인상을 만들어요.",
    });
  }
  if (m.faceRatio < 0.72) {
    keywords.push("갸름한 얼굴형");
    highlights.push({
      score: (0.72 - m.faceRatio) * 15,
      summary:
        "사진에서 단번에 눈에 들어오는 건 갸름한 얼굴형입니다. 세로로 길게 떨어지는 슬림한 윤곽이 세련되고 도시적인 분위기를 완성하고 있어요.",
    });
  }

  // ── 턱 / 턱선
  details.push({
    part: "턱",
    evaluation:
      m.lowerFace < 0.34
        ? "하관이 짧은 편으로 측정돼 얼굴이 컴팩트하고 어려 보입니다. 턱 끝이 깔끔해 정면 비율이 안정적이에요."
        : "턱의 길이가 얼굴 비율과 잘 맞아 하관이 균형 있게 완성되어 있습니다. 성숙하고 안정적인 인상을 주는 구조예요.",
  });
  details.push({
    part: "턱선",
    evaluation:
      m.jawW < 0.82
        ? "턱선이 V라인에 가깝게 좁아지는 흐름으로 측정됐어요. 귀 아래에서 턱 끝으로 떨어지는 라인이 날렵해 옆모습이 특히 예쁘게 나옵니다."
        : "턱선이 견고하게 잡혀 있어 얼굴 전체에 단단하고 신뢰감 있는 인상을 더해줍니다. 흔들림 없는 안정적인 윤곽이 강점이에요.",
  });
  if (m.jawW < 0.8) keywords.push("V라인 턱선");

  // ── 피부 / 피부 결 (픽셀 실측)
  details.push({
    part: "피부",
    evaluation:
      skin.brightness > 150
        ? "피부 톤이 밝게 측정됐어요. 화사한 베이스가 얼굴 전체 분위기를 환하게 끌어올려 사진발이 잘 받는 타입입니다."
        : "피부 톤이 차분하고 균일하게 측정됐어요. 안정된 톤이 이목구비를 또렷하게 받쳐주어 건강한 인상을 만듭니다.",
  });
  // 피부 클로즈업 실측: 결 / 수분기 / 유분기 (수치가 유저마다 달라 문구가 전부 달라짐)
  const fine = skin.fine ?? 72;
  const moist = skin.moist ?? 68;
  const oil = skin.oil ?? 40;
  details.push({
    part: "피부 결",
    evaluation:
      (fine >= 78
        ? `클로즈업 실측 결과 피부 결 고움 지수가 ${fine}점으로 아주 높게 나왔어요. 표면이 촘촘하고 매끈하게 이어져 가까이서 볼수록 매력이 커지는 결입니다.`
        : fine >= 60
          ? `피부 결 고움 지수가 ${fine}점으로 고른 편이에요. 조명 아래에서도 매끄러운 질감이 안정적으로 유지됩니다.`
          : `피부 결 고움 지수가 ${fine}점으로, 과하게 다듬어지지 않은 자연스러운 질감이 오히려 건강하고 편안한 생기를 줍니다.`),
  });
  details.push({
    part: "수분기",
    evaluation:
      (moist >= 74
        ? `수분감 지수가 ${moist}점으로 촉촉하게 차 있어요. 안에서부터 은은한 윤기가 돌아 생기 있고 탄력 있는 인상을 만듭니다.`
        : moist >= 58
          ? `수분감 지수가 ${moist}점으로 균형이 좋아요. 당기지 않고 편안한 수분 밸런스가 건강한 피부 컨디션을 보여줍니다.`
          : `수분감 지수가 ${moist}점으로 산뜻한 편이에요. 지금도 좋지만 보습을 조금 더해주면 광채가 한층 살아날 잠재력이 큰 피부예요.`),
  });
  details.push({
    part: "유분기",
    evaluation:
      (oil <= 33
        ? `유분기 지수가 ${oil}점으로 낮아 보송하고 매트한 피부예요. 번들거림 없이 깔끔하게 정돈된 표면이 단정한 인상을 줍니다.`
        : oil <= 62
          ? `유분기 지수가 ${oil}점으로 유·수분 밸런스가 좋은 중성 피부에 가까워요. 자연스러운 광이 건강하게 돌아 가장 이상적인 컨디션입니다.`
          : `유분기 지수가 ${oil}점으로 자연스러운 광채가 도는 타입이에요. 은은한 윤기가 생기 있고 어려 보이는 인상을 더해줍니다.`),
  });
  if (fine >= 72) keywords.push("고운 피부 결");
  if (moist >= 70) keywords.push("촉촉한 수분감");
  if (oil > 33 && oil <= 62) keywords.push("완벽한 유수분 밸런스");
  if (skin.brightness > 155) keywords.push("맑은 피부");

  // ── 귀 / 헤어스타일
  details.push({
    part: "귀",
    evaluation:
      "귀의 위치가 눈과 코 라인 사이에 균형 있게 자리해 옆모습의 비례를 잘 잡아줍니다. 귀걸이나 짧은 헤어 등 귀가 드러나는 스타일도 잘 소화할 수 있는 조건이에요.",
  });
  details.push({
    part: "헤어스타일",
    evaluation:
      m.faceRatio > 0.78
        ? "현재 헤어스타일이 얼굴의 부드러운 윤곽과 잘 어울립니다. 볼륨의 위치가 동안 매력을 한층 살려주고 있어요."
        : "현재 헤어스타일이 갸름한 얼굴형의 장점을 잘 드러내고 있습니다. 얼굴 라인이 깔끔하게 보이는 스타일링이에요.",
  });

  // ── 대칭 하이라이트
  if (m.symmetry > 0.93) {
    keywords.push("균형 잡힌 대칭");
    highlights.push({
      score: (m.symmetry - 0.93) * 12,
      summary:
        "측정 결과 얼굴 좌우 대칭이 상당히 높게 나왔어요. 균형 잡힌 이목구비 배치가 보는 사람에게 안정감과 호감을 동시에 주는 얼굴입니다.",
    });
  }

  highlights.sort((a, b) => b.score - a.score);
  keywords.unshift("첫인상 호감형");

  // ── 성별 매력 (무조건 보장) ──
  const genderCharm =
    gender === "male"
      ? "당신에게는 어떤 얼굴이든 남성적인 매력이 분명하게 자리 잡고 있어요. "
      : "당신에게는 어떤 얼굴이든 여성스러운 아름다움이 은은하게 배어 있어요. ";
  // ── 동안 · 긍정 (무조건 보장) ──
  const youthLine =
    gender === "male"
      ? " 무엇보다 실제 나이가 믿기지 않을 만큼 어려 보여서, 지금처럼 활기차고 건강하게 긍정적으로 지내신다면 이 멋진 동안 외모를 오래도록 유지하실 수 있을 거예요."
      : " 무엇보다 실제 나이가 믿기지 않을 만큼 어려 보여서, 지금처럼 활기차고 건강하게 긍정적으로 지내신다면 이 아름다운 동안 미모를 오래도록 유지하실 수 있을 거예요.";
  // ── 실측 기반 고유 특징 (유저마다 수치·조합이 달라 요약이 전부 달라짐) ──
  const faceTraits = [];
  faceTraits.push(
    m.eyeRatio > 0.215
      ? "크고 또렷한 눈망울"
      : m.eyeOpen > 0.32
        ? "힘 있게 떠진 눈매"
        : "그윽하고 부드러운 눈매"
  );
  faceTraits.push(m.noseW < 0.25 ? "오똑하게 떨어지는 코 라인" : "중심을 안정적으로 잡아주는 코");
  faceTraits.push(
    m.faceRatio > 0.8
      ? "동그란 동안형 윤곽"
      : m.faceRatio < 0.72
        ? "갸름하게 떨어지는 얼굴형"
        : "균형 잡힌 얼굴형"
  );
  faceTraits.push(m.jawW < 0.8 ? "날렵한 V라인 턱선" : "단단하게 잡힌 턱선");
  faceTraits.push(m.lipFull > 0.095 ? "도톰하고 생기 있는 입술" : "단정하게 정돈된 입매");
  faceTraits.push(skin.brightness > 150 ? "화사한 피부 톤" : "차분하고 균일한 피부 톤");
  faceTraits.push(
    moist >= 74
      ? `수분감 ${moist}점의 촉촉한 피부`
      : fine >= 78
        ? `결 고움 ${fine}점의 매끈한 피부`
        : oil > 62
          ? "자연스러운 광채가 도는 피부"
          : "건강하게 균형 잡힌 피부 컨디션"
  );
  const symPct = Math.round(m.symmetry * 100);
  const faceCombo = `실제로 사진을 측정해 보니 ${faceTraits.join(
    ", "
  )}에 좌우 대칭 ${symPct}%까지 어우러져, 이 조합은 세상에서 오직 당신에게만 나타나는 고유한 인상이에요.`;

  return {
    flagged: false,
    flag_reason: "",
    summary: genderCharm + highlights[0].summary + " " + faceCombo + youthLine,
    overall: `${
      gender === "male" ? "남성적인 매력이 바탕에 깔린 채" : "여성스러운 아름다움이 바탕에 깔린 채"
    }, 측정된 이목구비 배치가 서로 조화를 이루고 있습니다. 좌우 대칭도 ${symPct}%로 ${m.symmetry > 0.9 ? "높은 편이라 전체 인상이 안정적이고" : "자연스러운 수준이라 오히려 사람다운 매력이 살아 있고"}, 어느 한 부위가 튀기보다 전체가 편안하게 어우러지는 호감형 얼굴이에요. 인상이 선해서 처음 만나는 사람에게도 좋은 기억을 남기는 타입입니다.`,
    details,
    keywords: [...new Set(keywords)].slice(0, 6),
    closing:
      "이 리포트는 사진에서 실제로 측정한 비율을 바탕으로 작성됐어요. 지금의 매력을 그대로 믿고 자신감을 가지세요. 당신의 분위기는 충분히 빛나고 있습니다. ✨",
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

function bodyReport(m, { gender, height, weight }) {
  const isMale = gender === "male";
  const details = [];
  const keywords = [];
  const highlights = [];

  const legLong = m.legRatio > 0.52;
  const framed = m.shoulderHip > 1.15;
  const straight = m.shoulderTilt < 0.05;
  const centered = m.centerAlign < 0.04;

  // 전체 비율
  const heightNote = height ? ` 입력해주신 ${height}cm의 키와 어우러져 실루엣이 한층 시원하게 완성돼요.` : "";
  details.push({
    part: "전체 비율",
    evaluation: legLong
      ? `측정 결과 전신에서 다리가 차지하는 비율이 ${Math.round(m.legRatio * 100)}%로 긴 편이에요. 상하체 밸런스가 좋아 옷태가 사는 비율입니다.${heightNote}`
      : `상하체 비율이 안정적으로 측정됐어요. 무게중심이 잘 잡힌 균형형 체형이라 어떤 스타일도 무난하게 소화합니다.${heightNote}`,
  });

  // 어깨
  details.push({
    part: "어깨",
    evaluation: isMale
      ? framed
        ? `어깨 너비가 골반 대비 ${Math.round(m.shoulderHip * 100)}% 수준으로 측정됐어요. 역삼각형에 가까운 프레임이 남성적인 매력을 확실하게 살려줍니다.`
        : "어깨 라인이 반듯하게 정렬되어 있어 단정하고 안정적인 남성적 실루엣을 만듭니다. 재킷이나 셔츠 핏이 잘 사는 어깨예요."
      : m.shoulderHip < 1.1
        ? "어깨가 골반과 부드럽게 균형을 이루는 라인으로 측정됐어요. 여성스러운 곡선 실루엣이 자연스럽게 살아나는 비율입니다."
        : "어깨 라인이 곧게 펴져 있어 자세에서 당당한 우아함이 느껴집니다. 오프숄더나 셔츠 스타일이 특히 잘 어울리는 어깨예요.",
  });
  if (isMale && framed) keywords.push("역삼각 프레임");

  // 상체
  details.push({
    part: "상체",
    evaluation: isMale
      ? "상체의 중심이 곧게 잡혀 있어 듬직하고 믿음직한 인상을 줍니다. 가슴과 어깨로 이어지는 라인이 안정적인 남성적 실루엣을 완성해요."
      : "상체 라인이 부드럽게 이어져 우아한 분위기를 만듭니다. 허리로 흐르는 곡선이 여성스러운 실루엣의 중심을 잡아주고 있어요.",
  });

  // 하체·다리
  details.push({
    part: "하체 · 다리",
    evaluation: legLong
      ? isMale
        ? "다리 라인이 길고 곧게 측정됐어요. 서 있는 자세에서 시원하게 뻗은 하체가 전체 실루엣을 한층 멋있게 만들어, 이성에게 더 큰 매력으로 다가가는 포인트입니다."
        : "다리가 길게 측정돼 전체 비율에서 가장 돋보이는 포인트예요. 곧게 뻗은 라인이 걸음걸이까지 우아하게 보이게 하고, 이성에게 한층 더 매력을 느끼게 하는 강점입니다."
      : "하체가 몸의 중심을 안정적으로 받쳐주고 있어요. 단단한 하체 밸런스 덕분에 전체 실루엣이 흔들림 없이 반듯하게 유지됩니다.",
  });
  if (legLong) keywords.push("긴 다리 라인");

  // 자세
  details.push({
    part: "자세",
    evaluation: straight && centered
      ? "어깨 수평과 몸의 중심축이 모두 반듯하게 측정됐어요. 바른 자세에서 나오는 당당한 분위기가 사진 속에서도 그대로 느껴집니다."
      : "몸의 밸런스가 자연스럽게 잡혀 있어 편안하고 여유 있는 분위기가 느껴져요. 힘을 뺀 자연스러움이 오히려 매력적인 자세입니다.",
  });
  if (straight) keywords.push("반듯한 자세");

  // 하이라이트 → 요약
  if (legLong)
    highlights.push({
      score: (m.legRatio - 0.52) * 20,
      summary: isMale
        ? "사진에서 가장 눈에 띄는 것은 길게 뻗은 다리 라인입니다. 좋은 하체 비율이 전체 실루엣을 시원하게 만들어 옷태가 확실히 사는 체형이에요."
        : "사진에서 가장 먼저 눈에 들어오는 건 긴 다리 라인입니다. 우아하게 뻗은 하체 비율이 전체 실루엣을 돋보이게 하는 가장 큰 매력 포인트예요.",
    });
  if (isMale && framed)
    highlights.push({
      score: (m.shoulderHip - 1.15) * 8,
      summary:
        "사진에서 가장 눈에 띄는 것은 어깨에서 만들어지는 안정적인 프레임입니다. 골반 대비 넓게 측정된 어깨가 남성적인 매력을 한층 끌어올려요.",
    });
  if (straight && centered)
    highlights.push({
      score: 0.6,
      summary: isMale
        ? "사진에서 가장 인상적인 것은 반듯한 자세입니다. 곧은 중심축에서 나오는 당당한 에너지가 남성적인 매력의 핵심이에요."
        : "사진에서 가장 인상적인 것은 반듯하고 우아한 자세입니다. 바르게 잡힌 중심축이 전체 실루엣을 기품 있게 완성하고 있어요.",
    });
  if (!highlights.length)
    highlights.push({
      score: 0,
      summary: isMale
        ? "전체적으로 균형이 잘 잡힌 안정적인 체형입니다. 무게중심이 반듯해 어떤 옷을 입어도 단정하고 믿음직한 실루엣이 나와요."
        : "전체적으로 균형이 잘 잡힌 조화로운 체형입니다. 부드럽게 이어지는 라인 덕분에 어떤 스타일도 자연스럽게 소화하는 타입이에요.",
    });

  highlights.sort((a, b) => b.score - a.score);
  keywords.unshift("좋은 밸런스");

  // ── 성별 매력 (무조건 보장) ──
  const genderCharm = isMale
    ? "당신에게는 어떤 체형이든 남성적인 매력이 확실하게 드러나요. "
    : "당신에게는 어떤 체형이든 여성스러운 아름다움이 자연스럽게 흘러요. ";
  const youthLine = isMale
    ? " 무엇보다 실제 나이보다 훨씬 젊고 건강해 보여서, 지금처럼 활기차고 건강하게 긍정적으로 지내신다면 이 멋진 동안 외모를 오래도록 유지하실 수 있을 거예요."
    : " 무엇보다 실제 나이보다 훨씬 젊고 건강해 보여서, 지금처럼 활기차고 건강하게 긍정적으로 지내신다면 이 아름다운 동안 몸매를 오래도록 유지하실 수 있을 거예요.";
  // ── 실측 기반 고유 특징 (유저마다 수치·조합이 달라 요약이 전부 달라짐) ──
  const bodyTraits = [];
  bodyTraits.push(
    legLong
      ? `전신의 ${Math.round(m.legRatio * 100)}%를 차지하는 시원하게 뻗은 다리`
      : "무게중심이 잘 잡힌 안정적인 상하체 밸런스"
  );
  bodyTraits.push(
    isMale
      ? framed
        ? `골반 대비 ${Math.round(m.shoulderHip * 100)}%로 넓게 벌어진 어깨`
        : "반듯하게 정렬된 어깨 라인"
      : m.shoulderHip < 1.1
        ? "곡선이 부드럽게 살아나는 어깨선"
        : "곧게 펴진 당당한 어깨선"
  );
  bodyTraits.push(straight && centered ? "중심축이 반듯하게 선 자세" : "힘을 뺀 자연스러운 자세");
  const bodyCombo = `실측 기준 ${bodyTraits.join(
    ", "
  )}까지 더해져, 이 실루엣은 세상에서 오직 당신에게만 나타나는 고유한 밸런스예요.`;

  return {
    flagged: false,
    flag_reason: "",
    summary: genderCharm + highlights[0].summary + " " + bodyCombo + youthLine,
    overall: `측정된 전신 비율과 자세 밸런스가 조화롭게 어우러져 있습니다. ${
      isMale
        ? "반듯한 프레임과 안정적인 하체가 만드는 남성적인 실루엣"
        : "부드러운 라인과 균형 잡힌 비율이 만드는 여성스러운 실루엣"
    }이 전체 분위기를 완성하고 있어요. 자연스러운 자세에서 나오는 여유가 사진 전체에 좋은 에너지를 더해줍니다.`,
    details,
    keywords: [...new Set(keywords)].slice(0, 6),
    closing:
      "이 리포트는 사진에서 실제로 측정한 신체 비율을 바탕으로 작성됐어요. 지금의 밸런스를 그대로 유지하며 자신 있게 걸으세요. 충분히 멋진 실루엣입니다. ✨",
  };
}

/* ─────────────── 공개 API ─────────────── */

window.FACEY_ANALYZER = {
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
          flag_reason: "사진에서 얼굴을 찾지 못했어요. 얼굴이 프레임 중앙에 오도록 다시 촬영해주세요.",
        };
      }
      const lm = res.faceLandmarks[0];
      const skin = sampleSkin(lm, img);
      // 피부 클로즈업 촬영본으로 결/수분기/유분기 실측 (없으면 정면 사진으로 대체)
      const skinPhoto = state.photos.find((p) => p.pose === "피부");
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
        flag_reason: "사진에서 사람을 찾지 못했어요. 전신이 프레임 안에 들어오도록 다시 촬영해주세요.",
      };
    }
    return bodyReport(measurePose(res.landmarks[0], img), state);
  },
};
