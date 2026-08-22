/* ═══════════════ FACEE — main flow ═══════════════ */

/* 실제 보이는 뷰포트 높이를 --app-vh로 노출 (dvh 미지원 구형 iOS/삼성인터넷 폴백) */
function setAppVH() {
  document.documentElement.style.setProperty("--app-vh", window.innerHeight + "px");
}
setAppVH();
window.addEventListener("resize", setAppVH);
window.addEventListener("orientationchange", setAppVH);

const state = {
  mode: null, // 'face' | 'body'
  gender: null,
  age: null,
  height: null,
  weight: null,
  photos: [], // {pose, dataUrl}
};

const POSES = {
  face: [
    { key: "front", label: "정면", hint: "얼굴을 프레임 중앙에 맞추고 정면을 바라봐 주세요", delay: 3 },
    { key: "left", label: "좌측", hint: "고개를 왼쪽으로 살짝 돌려주세요", delay: 3 },
    { key: "right", label: "우측", hint: "고개를 오른쪽으로 살짝 돌려주세요", delay: 3 },
    { key: "up", label: "위", hint: "턱을 살짝 들어 위쪽을 바라봐 주세요", delay: 3 },
    { key: "down", label: "아래", hint: "턱을 살짝 당겨 아래쪽을 바라봐 주세요", delay: 3 },
    { key: "skin", label: "피부", hint: "볼이 화면에 가득 차도록 얼굴을 카메라에 가까이 대주세요", delay: 3 },
  ],
  body: [
    { key: "front", label: "정면", hint: "전신이 프레임 안에 들어오도록 서주세요", delay: 6 },
    { key: "left", label: "좌측", hint: "몸을 왼쪽으로 돌려 옆모습을 보여주세요", delay: 3 },
    { key: "right", label: "우측", hint: "몸을 오른쪽으로 돌려 옆모습을 보여주세요", delay: 3 },
    { key: "back", label: "뒷모습", hint: "뒤로 돌아 뒷모습을 보여주세요", delay: 3 },
  ],
};

const LOADING_STEPS = [
  "이미지를 스캔하는 중…",
  "얼굴 및 신체 포인트를 추출하는 중…",
  "비율과 조화를 계산하는 중…",
  "매력 포인트를 정리하는 중…",
  "리포트를 작성하는 중…",
];

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── 화면 전환 ── */
function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $("#" + id).classList.add("active");
  window.scrollTo(0, 0);
}

/* ── 1. 랜딩 ── */
document.querySelectorAll(".mode-card").forEach((card) => {
  card.addEventListener("click", () => {
    state.mode = card.dataset.mode;
    $("#infoTitle").textContent = state.mode === "face" ? "얼평 · 기본 정보" : "몸평 · 기본 정보";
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
  $("#poseIndicator").textContent = "카메라를 준비하고 있어요…";
  $("#cameraHint").textContent = "";
  $("#shutterBtn").disabled = true;

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    video.srcObject = mediaStream;
  } catch (err) {
    $("#poseIndicator").textContent = "카메라를 사용할 수 없어요";
    $("#cameraHint").textContent = "브라우저 카메라 권한을 허용해주세요. (HTTPS 또는 localhost에서만 동작합니다)";
    return;
  }

  // play() 는 별도 처리 — iOS Safari의 일시적 거부(AbortError)가 카메라 전체를
  // 중단시키지 않도록. 스트림은 이미 살아 있고 autoplay 속성이 재생을 이어받는다.
  try { await video.play(); } catch { /* autoplay 가 재생 담당 */ }

  $("#scanBar").classList.add("scanning");
  $("#poseIndicator").textContent = isBody
    ? "전신이 보이도록 서주세요"
    : "얼굴을 프레임에 맞춰주세요";
  $("#cameraHint").textContent = isBody
    ? "버튼을 누르면 6초 후 정면부터 자동 촬영이 시작돼요"
    : "버튼을 누르면 3초 후 정면부터 자동 촬영이 시작돼요";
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
    $("#poseIndicator").textContent = `${pose.label} 촬영 (${i + 1}/${poses.length})`;
    $("#cameraHint").textContent = pose.hint;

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

    capturePhoto(pose.label);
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

function capturePhoto(poseLabel) {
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

  state.photos.push({ pose: poseLabel, dataUrl: canvas.toDataURL("image/jpeg", 0.8) });
}

/* ── 4. 사진 확인 ── */
function renderReview() {
  $("#photoGrid").innerHTML = state.photos
    .map(
      (p) => `
      <div class="photo-item">
        <img src="${p.dataUrl}" alt="${p.pose} 촬영 사진" />
        <span class="pose-label">${p.pose}</span>
      </div>`
    )
    .join("");
}

$("#retakeBtn").addEventListener("click", () => enterCamera());
$("#analyzeBtn").addEventListener("click", () => runEvaluation());

/* ── 5~6. 분석 & 결과 ── */
let loadingTimer = null;

function startLoadingSteps() {
  let i = 0;
  $("#loadingStep").textContent = LOADING_STEPS[0];
  loadingTimer = setInterval(() => {
    i = (i + 1) % LOADING_STEPS.length;
    $("#loadingStep").textContent = LOADING_STEPS[i];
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
        images: state.photos.map((p) => ({
          pose: p.pose,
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
    alert(
      "분석을 진행할 수 없어요.\n" +
        (result.flag_reason || "옷을 착용한 상태로 다시 촬영해주세요.")
    );
    enterCamera();
    return;
  }

  renderResult(result, source);
  showScreen("screen-result");
}

function renderResult(r, source) {
  $("#resultBadge").textContent = state.mode === "face" ? "얼굴 분석 리포트" : "바디 분석 리포트";
  const badge = $("#demoBadge");
  if (source === "local") {
    badge.hidden = false;
    badge.textContent = "온디바이스 분석 · 실측 기반";
  } else if (source === "demo") {
    badge.hidden = false;
    badge.textContent = "데모 결과 · 분석 미연결";
  } else {
    badge.hidden = true;
  }

  $("#keywordChips").innerHTML = (r.keywords || [])
    .map((k) => `<span class="chip"># ${escapeHtml(k)}</span>`)
    .join("");

  $("#resultSummary").textContent = r.summary || "";
  $("#resultOverall").textContent = r.overall || "";

  $("#detailList").innerHTML = (r.details || [])
    .map(
      (d) => `
      <div class="detail-item">
        <span class="part">${escapeHtml(d.part)}</span>
        <p class="eval">${escapeHtml(d.evaluation)}</p>
      </div>`
    )
    .join("");

  $("#resultClosing").textContent = r.closing || "";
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
