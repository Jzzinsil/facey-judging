/* ═══════════════ FACEE — main flow ═══════════════ */

/* 실제 보이는 뷰포트 높이를 --app-vh로 노출 (dvh 미지원 구형 iOS/삼성인터넷 폴백) */
function setAppVH() {
  document.documentElement.style.setProperty("--app-vh", window.innerHeight + "px");
}
setAppVH();
window.addEventListener("resize", setAppVH);
window.addEventListener("orientationchange", setAppVH);

/* 배너 실측 → CSS 변수 갱신.
   1) 언어 토글이 차지하는 실제 폭(우측 여백 포함)을 --banner-side에 양쪽 예약 →
      가운데 경고 텍스트가 토글 밑으로 겹치지 않게 한다.
   2) 텍스트 줄바꿈/번역/화면폭에 따라 달라지는 배너의 실제 높이를 --banner-h에 반영 →
      .screen 패딩(padding-top)과 카메라 상단바(top)의 calc(var(--banner-h)+…) 오프셋이
      항상 실제 배너 아래에 오도록 한다. */
function setBannerH() {
  const root = document.documentElement;
  const banner = document.getElementById("noticeBanner");
  const toggle = document.getElementById("langToggle");
  if (!banner) return;

  // 1) 토글 예약 폭: 배너 우측 끝 ~ 토글 좌측 끝 + 여유 14px (좌우 대칭 예약으로 텍스트 중앙 유지)
  if (toggle) {
    const bRect = banner.getBoundingClientRect();
    const tRect = toggle.getBoundingClientRect();
    const reserve = Math.ceil(bRect.right - tRect.left) + 14;
    root.style.setProperty("--banner-side", Math.max(56, reserve) + "px");
  }

  // 2) 예약 폭 반영 후 실제 높이 측정 (reflow 유도)
  root.style.setProperty("--banner-h", banner.offsetHeight + "px");
}
setBannerH();
window.addEventListener("resize", setBannerH);
window.addEventListener("orientationchange", setBannerH);
// 웹폰트(Pretendard) 로드 후 텍스트 폭/줄바꿈이 바뀔 수 있으므로 재측정
if (document.fonts && document.fonts.ready) document.fonts.ready.then(setBannerH);
// 헤드리스 검증 등에서 강제 재측정할 수 있도록 노출
window.__setBannerH = setBannerH;

const state = {
  mode: null, // 'face' | 'body'
  gender: null,
  age: null,
  height: null,
  weight: null,
  photos: [], // {poseKey, dataUrl}
  lang: (() => {
    try { return localStorage.getItem("facee_lang") === "en" ? "en" : "ko"; }
    catch { return "ko"; }
  })(),
};

/* ── i18n ──
   L(ko, en): 현재 언어로 즉석 선택 | T(pair): {ko,en} 객체(또는 문자열) → 현재 언어
   analyzer.js / mock.js 는 { ko, en } 쌍을 반환하고, 여기서 state.lang 으로 선택한다. */
const L = (ko, en) => (state.lang === "en" ? en : ko);
function T(v) {
  if (v && typeof v === "object" && ("ko" in v || "en" in v)) return v[state.lang] ?? v.ko ?? v.en ?? "";
  return v ?? "";
}

const I18N = {
  ko: {
    banner: '반드시 <strong>옷을 착용</strong>하고 사진을 찍어주세요. 노출 사진은 분석되지 않습니다.',
    tagline: "AI가 찾아주는 당신의 매력 포인트",
    face_h2: "얼평", face_desc: "얼굴의 매력 포인트를<br>정밀하게 분석해요",
    body_h2: "몸평", body_desc: "전체 비율과 바디 라인의<br>강점을 찾아드려요",
    cta: "시작하기 →",
    landing_foot: "촬영된 사진은 분석에만 사용되며 저장되지 않습니다.",
    info_sub: "정확한 분석을 위해 알려주세요",
    label_gender: "성별", gender_f: "여성", gender_m: "남성",
    label_age: "나이", ph_age: "예) 25",
    optional_head: "선택 입력", optional_sub: "상세한 평가를 원하시면 입력해주세요",
    label_height: "키 (cm)", ph_height: "예) 165",
    label_weight: "몸무게 (kg)", ph_weight: "예) 55",
    form_error: "성별과 나이를 입력해주세요.", start_btn: "시작하기",
    review_title: "촬영 결과 확인", review_sub: "사진이 잘 나왔는지 확인해주세요",
    retake_btn: "재촬영", analyze_btn: "다음 단계",
    loading_title: "AI가 분석하고 있어요",
    summary_h: "첫인상 요약", overall_h: "전체 조화", detail_title: "부위별 상세 분석",
    home_btn: "처음으로", again_btn: "다시 분석하기",
    // 동적 (data-i18n 아님)
    infotitle_face: "얼평 · 기본 정보", infotitle_body: "몸평 · 기본 정보", infotitle_default: "기본 정보 입력",
    cam_preparing: "카메라를 준비하고 있어요…",
    cam_ready_face: "얼굴을 프레임에 맞춰주세요", cam_ready_body: "전신이 보이도록 서주세요",
    cam_hint_face: "버튼을 누르면 3초 후 정면부터 자동 촬영이 시작돼요",
    cam_hint_body: "버튼을 누르면 6초 후 정면부터 자동 촬영이 시작돼요",
    cam_err_title: "카메라를 사용할 수 없어요",
    cam_err_hint: "브라우저 카메라 권한을 허용해주세요. (HTTPS 또는 localhost에서만 동작합니다)",
    badge_face: "얼굴 분석 리포트", badge_body: "바디 분석 리포트",
    badge_local: "온디바이스 분석 · 실측 기반", badge_demo: "데모 결과 · 분석 미연결",
    flag_prefix: "분석을 진행할 수 없어요.", flag_default: "옷을 착용한 상태로 다시 촬영해주세요.",
  },
  en: {
    banner: 'Please stay <strong>fully clothed</strong> in your photos. Nude images are not analyzed.',
    tagline: "Your best features, found by AI",
    face_h2: "Face", face_desc: "A precise read on<br>your best facial features",
    body_h2: "Body", body_desc: "Find the strengths in<br>your proportions and lines",
    cta: "Start →",
    landing_foot: "Your photos are used only for analysis and are never stored.",
    info_sub: "Tell us a little to fine-tune your analysis",
    label_gender: "Gender", gender_f: "Female", gender_m: "Male",
    label_age: "Age", ph_age: "e.g. 25",
    optional_head: "Optional", optional_sub: "Add these for a more detailed report",
    label_height: "Height (cm)", ph_height: "e.g. 165",
    label_weight: "Weight (kg)", ph_weight: "e.g. 55",
    form_error: "Please enter your gender and age.", start_btn: "Start",
    review_title: "Review your photos", review_sub: "Make sure your photos came out well",
    retake_btn: "Retake", analyze_btn: "Next",
    loading_title: "AI is analyzing",
    summary_h: "First impression", overall_h: "Overall harmony", detail_title: "Feature-by-feature",
    home_btn: "Home", again_btn: "Analyze again",
    infotitle_face: "Face · Your info", infotitle_body: "Body · Your info", infotitle_default: "Your info",
    cam_preparing: "Getting the camera ready…",
    cam_ready_face: "Fit your face inside the frame", cam_ready_body: "Stand so your full body is visible",
    cam_hint_face: "Tap the button — capture starts from the front after 3 seconds",
    cam_hint_body: "Tap the button — capture starts from the front after 6 seconds",
    cam_err_title: "The camera isn't available",
    cam_err_hint: "Please allow camera access in your browser. (Works only on HTTPS or localhost.)",
    badge_face: "Face analysis report", badge_body: "Body analysis report",
    badge_local: "On-device analysis · measured", badge_demo: "Demo result · analysis offline",
    flag_prefix: "We couldn't run the analysis.", flag_default: "Please retake your photo while fully clothed.",
  },
};

function t(key) {
  const dict = I18N[state.lang] || I18N.ko;
  return dict[key] ?? I18N.ko[key] ?? "";
}

function applyI18n() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll(".lang-btn").forEach((b) => b.classList.toggle("active", b.dataset.lang === state.lang));
}

const POSES = {
  face: [
    { key: "front", label: { ko: "정면", en: "Front" }, hint: { ko: "얼굴을 프레임 중앙에 맞추고 정면을 바라봐 주세요", en: "Center your face and look straight ahead" }, delay: 3 },
    { key: "left", label: { ko: "좌측", en: "Left" }, hint: { ko: "고개를 왼쪽으로 살짝 돌려주세요", en: "Turn your head slightly to the left" }, delay: 3 },
    { key: "right", label: { ko: "우측", en: "Right" }, hint: { ko: "고개를 오른쪽으로 살짝 돌려주세요", en: "Turn your head slightly to the right" }, delay: 3 },
    { key: "up", label: { ko: "위", en: "Up" }, hint: { ko: "턱을 살짝 들어 위쪽을 바라봐 주세요", en: "Lift your chin slightly and look up" }, delay: 3 },
    { key: "down", label: { ko: "아래", en: "Down" }, hint: { ko: "턱을 살짝 당겨 아래쪽을 바라봐 주세요", en: "Tuck your chin slightly and look down" }, delay: 3 },
    { key: "skin", label: { ko: "피부", en: "Skin" }, hint: { ko: "볼이 화면에 가득 차도록 얼굴을 카메라에 가까이 대주세요", en: "Move in close so your cheek fills the screen" }, delay: 3 },
  ],
  body: [
    { key: "front", label: { ko: "정면", en: "Front" }, hint: { ko: "전신이 프레임 안에 들어오도록 서주세요", en: "Stand so your full body fits in the frame" }, delay: 6 },
    { key: "left", label: { ko: "좌측", en: "Left" }, hint: { ko: "몸을 왼쪽으로 돌려 옆모습을 보여주세요", en: "Turn to your left to show your side" }, delay: 3 },
    { key: "right", label: { ko: "우측", en: "Right" }, hint: { ko: "몸을 오른쪽으로 돌려 옆모습을 보여주세요", en: "Turn to your right to show your side" }, delay: 3 },
    { key: "back", label: { ko: "뒷모습", en: "Back" }, hint: { ko: "뒤로 돌아 뒷모습을 보여주세요", en: "Turn around to show your back" }, delay: 3 },
  ],
};

const LOADING_STEPS = [
  { ko: "이미지를 스캔하는 중…", en: "Scanning your images…" },
  { ko: "얼굴 및 신체 포인트를 추출하는 중…", en: "Extracting facial and body points…" },
  { ko: "비율과 조화를 계산하는 중…", en: "Calculating proportions and harmony…" },
  { ko: "매력 포인트를 정리하는 중…", en: "Pulling together your best features…" },
  { ko: "리포트를 작성하는 중…", en: "Writing your report…" },
];

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── 화면 전환 ── */
function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $("#" + id).classList.add("active");
  window.scrollTo(0, 0);
}

function setInfoTitle() {
  $("#infoTitle").textContent =
    state.mode === "face" ? t("infotitle_face") : state.mode === "body" ? t("infotitle_body") : t("infotitle_default");
}

/* ── 언어 토글 ── */
function setLang(lang) {
  state.lang = lang === "en" ? "en" : "ko";
  try { localStorage.setItem("facee_lang", state.lang); } catch { /* 저장 불가 무시 */ }
  applyI18n();
  setBannerH(); // 배너 텍스트가 바뀌면 높이/토글 예약폭 재측정
  setInfoTitle();

  // 현재 화면의 동적 콘텐츠 즉시 재적용
  if ($("#screen-result").classList.contains("active") && lastResult) {
    renderResult(lastResult, lastSource);
  }
  if ($("#screen-review").classList.contains("active")) renderReview();
  if (loadingTimer) $("#loadingStep").textContent = T(LOADING_STEPS[loadingIdx]);
  if ($("#screen-camera").classList.contains("active") && mediaStream && !capturing) setCameraIdleText();
}

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => setLang(btn.dataset.lang));
});

applyI18n();
setBannerH();
setInfoTitle();

/* ── 1. 랜딩 ── */
document.querySelectorAll(".mode-card").forEach((card) => {
  card.addEventListener("click", () => {
    state.mode = card.dataset.mode;
    setInfoTitle();
    showScreen("screen-info");
  });
});

/* ── 뒤로 가기 ── */
document.querySelectorAll("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => {
    stopCamera();
    showScreen(btn.dataset.back);
  });
});

/* ── 2. 정보 입력 ── */
document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("selected"));
    btn.classList.add("selected");
    state.gender = btn.dataset.gender;
  });
});

$("#infoForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const age = parseInt($("#ageInput").value, 10);
  if (!state.gender || !age || age < 10 || age > 100) {
    $("#formError").hidden = false;
    return;
  }
  $("#formError").hidden = true;
  state.age = age;
  state.height = parseFloat($("#heightInput").value) || null;
  state.weight = parseFloat($("#weightInput").value) || null;
  enterCamera();
});

/* ── 3. 카메라 ── */
let mediaStream = null;
let faceDetector = null;
let trackingRAF = null;
let capturing = false;

const video = $("#cameraVideo");
const trackCanvas = $("#trackCanvas");

function setCameraIdleText() {
  const isBody = state.mode === "body";
  $("#poseIndicator").textContent = isBody ? t("cam_ready_body") : t("cam_ready_face");
  $("#cameraHint").textContent = isBody ? t("cam_hint_body") : t("cam_hint_face");
}

async function enterCamera() {
  showScreen("screen-camera");
  state.photos = [];
  capturing = false;

  // 촬영하는 동안 분석 모델을 백그라운드에서 미리 다운로드
  window.FACEE_ANALYZER?.preload(state.mode);

  const isBody = state.mode === "body";
  const frame = $("#guideFrame");
  frame.classList.remove("face", "body");
  frame.classList.add(isBody ? "body" : "face");

  renderPoseDots(-1);
  $("#poseIndicator").textContent = t("cam_preparing");
  $("#cameraHint").textContent = "";
  $("#shutterBtn").disabled = true;

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    video.srcObject = mediaStream;
  } catch (err) {
    $("#poseIndicator").textContent = t("cam_err_title");
    $("#cameraHint").textContent = t("cam_err_hint");
    return;
  }

  // play() 는 별도 처리 — iOS Safari의 일시적 거부(AbortError)가 카메라 전체를
  // 중단시키지 않도록. 스트림은 이미 살아 있고 autoplay 속성이 재생을 이어받는다.
  try { await video.play(); } catch { /* autoplay 가 재생 담당 */ }

  $("#scanBar").classList.add("scanning");
  setCameraIdleText();
  $("#shutterBtn").disabled = false;

  startTracking();
}

function stopCamera() {
  if (trackingRAF) cancelAnimationFrame(trackingRAF);
  trackingRAF = null;
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  video.srcObject = null;
  $("#scanBar").classList.remove("scanning");
}

/* 얼굴 트래킹 글로우 (지원 브라우저에서만 — 미지원 시 가이드 프레임만 표시) */
function startTracking() {
  const ctx = trackCanvas.getContext("2d");
  let lastDetect = 0;
  let boxes = [];

  if ("FaceDetector" in window && state.mode === "face") {
    try { faceDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }); }
    catch { faceDetector = null; }
  } else {
    faceDetector = null;
  }

  async function loop(ts) {
    if (!mediaStream) return;
    const w = (trackCanvas.width = trackCanvas.clientWidth);
    const h = (trackCanvas.height = trackCanvas.clientHeight);
    ctx.clearRect(0, 0, w, h);

    if (faceDetector && video.videoWidth && ts - lastDetect > 250) {
      lastDetect = ts;
      try {
        const faces = await faceDetector.detect(video);
        boxes = faces.map((f) => f.boundingBox);
      } catch { /* 감지 실패는 무시 */ }
    }

    // object-fit: cover + 좌우 반전(scaleX(-1)) 좌표 보정
    if (boxes.length && video.videoWidth) {
      const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
      const offX = (video.videoWidth * scale - w) / 2;
      const offY = (video.videoHeight * scale - h) / 2;
      for (const b of boxes) {
        const bw = b.width * scale;
        const bh = b.height * scale;
        const x = w - (b.x * scale - offX) - bw; // mirror
        const y = b.y * scale - offY;
        ctx.save();
        ctx.strokeStyle = "rgba(77, 214, 255, 0.9)";
        ctx.lineWidth = 2.5;
        ctx.shadowColor = "rgba(77, 214, 255, 0.9)";
        ctx.shadowBlur = 18;
        roundRect(ctx, x, y, bw, bh, 18);
        ctx.stroke();
        ctx.restore();
      }
    }
    trackingRAF = requestAnimationFrame(loop);
  }
  trackingRAF = requestAnimationFrame(loop);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderPoseDots(currentIdx) {
  const poses = POSES[state.mode] || [];
  $("#poseDots").innerHTML = poses
    .map((_, i) => {
      const cls = i < currentIdx ? "done" : i === currentIdx ? "current" : "";
      return `<span class="dot ${cls}"></span>`;
    })
    .join("");
}

/* 촬영 시퀀스: 포즈별 카운트다운 → 자동 촬영 */
$("#shutterBtn").addEventListener("click", async () => {
  if (capturing || !mediaStream) return;
  capturing = true;
  $("#shutterBtn").disabled = true;

  const poses = POSES[state.mode];
  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i];
    renderPoseDots(i);
    $("#poseIndicator").textContent =
      state.lang === "en"
        ? `${T(pose.label)} (${i + 1}/${poses.length})`
        : `${T(pose.label)} 촬영 (${i + 1}/${poses.length})`;
    $("#cameraHint").textContent = T(pose.hint);

    for (let n = pose.delay; n >= 1; n--) {
      const cd = $("#countdown");
      cd.hidden = false;
      cd.textContent = n;
      cd.classList.remove("tick");
      void cd.offsetWidth; // 애니메이션 재시작
      cd.classList.add("tick");
      await sleep(1000);
    }
    $("#countdown").hidden = true;

    capturePhoto(pose.key);
    const flash = $("#flash");
    flash.classList.remove("on");
    void flash.offsetWidth;
    flash.classList.add("on");
    await sleep(450);
  }

  renderPoseDots(poses.length);
  capturing = false;
  stopCamera();
  renderReview();
  showScreen("screen-review");
});

function capturePhoto(poseKey) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  const MAX = 720;
  const scale = Math.min(1, MAX / Math.max(vw, vh));
  const w = Math.round(vw * scale);
  const h = Math.round(vh * scale);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // 미러 (화면과 동일하게)
  ctx.translate(w, 0);
  ctx.scale(-1, 1);

  ctx.drawImage(video, 0, 0, w, h);

  state.photos.push({ poseKey, dataUrl: canvas.toDataURL("image/jpeg", 0.8) });
}

/* poseKey → 표시용 라벨(현재 언어) */
function poseLabel(poseKey) {
  const pose = (POSES[state.mode] || []).find((p) => p.key === poseKey);
  return pose ? T(pose.label) : "";
}

/* ── 4. 사진 확인 ── */
function renderReview() {
  $("#photoGrid").innerHTML = state.photos
    .map(
      (p) => `
      <div class="photo-item">
        <img src="${p.dataUrl}" alt="${escapeHtml(poseLabel(p.poseKey))}" />
        <span class="pose-label">${escapeHtml(poseLabel(p.poseKey))}</span>
      </div>`
    )
    .join("");
}

$("#retakeBtn").addEventListener("click", () => enterCamera());
$("#analyzeBtn").addEventListener("click", () => runEvaluation());

/* ── 5~6. 분석 & 결과 ── */
let loadingTimer = null;
let loadingIdx = 0;
let lastResult = null;
let lastSource = null;

function startLoadingSteps() {
  loadingIdx = 0;
  $("#loadingStep").textContent = T(LOADING_STEPS[0]);
  loadingTimer = setInterval(() => {
    loadingIdx = (loadingIdx + 1) % LOADING_STEPS.length;
    $("#loadingStep").textContent = T(LOADING_STEPS[loadingIdx]);
  }, 1600);
}

function stopLoadingSteps() {
  clearInterval(loadingTimer);
  loadingTimer = null;
}

async function runEvaluation() {
  showScreen("screen-loading");
  startLoadingSteps();

  const minDelay = sleep(2800);
  let result = null;
  let source = "api"; // 'api' | 'local' | 'demo'

  // 1순위: 서버 API (배포 + 키 등록 시에만 존재)
  try {
    const res = await fetch("/api/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: state.mode,
        gender: state.gender,
        age: state.age,
        height: state.height,
        weight: state.weight,
        lang: state.lang,
        images: state.photos.map((p) => ({
          pose: p.poseKey,
          media_type: "image/jpeg",
          data: p.dataUrl.split(",")[1],
        })),
      }),
    });
    if (!res.ok) throw new Error("API " + res.status);
    result = await res.json();
  } catch {
    // 2순위: 온디바이스 실측 분석 (MediaPipe, 무료)
    try {
      result = await window.FACEE_ANALYZER.analyze(state);
      source = "local";
    } catch {
      // 3순위: 데모 결과 (분석기 로드 실패 등)
      result = window.FACEE_MOCK.generate(state);
      source = "demo";
    }
  }

  await minDelay;
  stopLoadingSteps();

  if (result.flagged) {
    const reason = T(result.flag_reason) || t("flag_default");
    alert(t("flag_prefix") + "\n" + reason);
    enterCamera();
    return;
  }

  renderResult(result, source);
  showScreen("screen-result");
}

function renderResult(r, source) {
  lastResult = r;
  lastSource = source;

  $("#resultBadge").textContent = state.mode === "face" ? t("badge_face") : t("badge_body");
  const badge = $("#demoBadge");
  if (source === "local") {
    badge.hidden = false;
    badge.textContent = t("badge_local");
  } else if (source === "demo") {
    badge.hidden = false;
    badge.textContent = t("badge_demo");
  } else {
    badge.hidden = true;
  }

  $("#keywordChips").innerHTML = (r.keywords || [])
    .map((k) => `<span class="chip"># ${escapeHtml(T(k))}</span>`)
    .join("");

  $("#resultSummary").textContent = T(r.summary);
  $("#resultOverall").textContent = T(r.overall);

  $("#detailList").innerHTML = (r.details || [])
    .map(
      (d) => `
      <div class="detail-item">
        <span class="part">${escapeHtml(T(d.part))}</span>
        <p class="eval">${escapeHtml(T(d.evaluation))}</p>
      </div>`
    )
    .join("");

  $("#resultClosing").textContent = T(r.closing);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

$("#homeBtn").addEventListener("click", () => {
  state.photos = [];
  showScreen("screen-landing");
});

$("#againBtn").addEventListener("click", () => enterCamera());
