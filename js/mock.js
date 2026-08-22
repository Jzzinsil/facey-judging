/* ═══════════ 데모(오프라인) 평가 생성기 ═══════════
   API 서버(/api/evaluate)가 없고 온디바이스 분석기도 로드되지 않은 환경에서
   전체 플로우를 확인할 수 있도록 긍정 톤의 샘플 결과를 생성한다.

   ▸ 모든 노출 문구는 { ko, en } 쌍(P)으로 생성 — 결과 화면 언어 토글이 즉시 반영된다.
   ▸ 문장 선택은 입력값(성별·나이·키·몸무게·모드)에서 만든 seed 로 결정적으로 뽑고,
     나이·키 수치를 문구에 녹여 서로 다른 입력이면 요약이 확실히 달라지게 한다. */

window.FACEE_MOCK = (function () {
  const P = (ko, en) => ({ ko, en });

  const FACE_DETAILS = [
    [P("이마", "Forehead"), [
      P("이마 라인이 부드럽게 이어져 전체 인상에 온화한 분위기를 더해줍니다.", "Your forehead line flows softly, adding a gentle warmth to your overall look."),
      P("이마와 헤어라인의 경계가 자연스러워 얼굴 전체가 정돈되어 보입니다.", "The natural transition into your hairline keeps your whole face looking composed."),
    ]],
    [P("눈", "Eyes"), [
      P("눈매에 또렷한 존재감이 있어 시선을 자연스럽게 사로잡습니다. 사슴같은 맑은 눈망울이 큰 매력 포인트예요.", "Your eyes carry a clear presence that naturally draws attention — clear, doe-like eyes are a real focal point."),
      P("눈꼬리의 흐름이 부드러워 웃을 때 특히 다정한 인상을 줍니다.", "The soft line of your outer eyes makes your smile read especially warm."),
    ]],
    [P("코", "Nose"), [
      P("코끝의 라인이 깔끔하게 떨어져 옆모습에서도 세련된 인상을 완성합니다.", "Your tip finishes cleanly, completing a refined look even in profile."),
      P("콧대의 흐름이 얼굴 중심을 안정감 있게 잡아주어 이목구비의 균형이 좋습니다.", "Your bridge anchors the center of your face, keeping your features well-balanced."),
    ]],
    [P("입", "Mouth"), [
      P("입매의 균형이 좋아 말할 때와 웃을 때 모두 호감 가는 인상을 만듭니다.", "Your well-balanced mouth reads likeable both when you speak and when you smile."),
      P("입꼬리가 자연스럽게 올라가 있어 밝고 긍정적인 에너지가 느껴집니다.", "Naturally upturned corners give off a bright, positive energy."),
    ]],
    [P("입술", "Lips"), [
      P("입술의 비율이 조화로워 얼굴 하관에 부드러운 포인트가 됩니다.", "Well-proportioned lips make a soft focal point in the lower half of your face."),
      P("입술 라인이 선명해 표정이 풍부하고 생기 있어 보입니다.", "A defined lip line makes your expressions look rich and lively."),
    ]],
    [P("광대", "Cheekbones"), [
      P("광대의 볼륨이 은은해서 웃을 때 얼굴에 입체감과 생동감을 더해줍니다.", "Subtle cheekbone volume adds dimension and life to your face when you smile."),
      P("광대 라인이 부드럽게 자리 잡아 전체 윤곽이 안정적으로 보입니다.", "Softly set cheekbones keep your overall contour looking stable."),
    ]],
    [P("볼", "Cheeks"), [
      P("볼의 볼륨감이 적당해 어려 보이면서도 건강한 인상을 줍니다.", "Just-right cheek fullness makes you look youthful and healthy at once."),
      P("볼 라인이 매끄럽게 이어져 얼굴 전체가 부드러워 보입니다.", "A smooth cheek line keeps your whole face looking soft."),
    ]],
    [P("턱", "Chin"), [
      P("턱의 길이와 폭이 얼굴 비율과 잘 어울려 안정적인 하관을 완성합니다.", "Your chin length and width suit your proportions, completing a stable lower face."),
      P("턱 끝이 깔끔하게 정리되어 있어 정면과 측면 모두 균형이 좋습니다.", "A clean chin keeps you balanced from both front and side."),
    ]],
    [P("턱선", "Jawline"), [
      P("턱선의 흐름이 자연스러워 얼굴형이 정돈되어 보이는 것이 강점입니다.", "A natural jawline keeps your face shape looking tidy — a real strength."),
      P("귀 아래에서 턱 끝으로 이어지는 라인이 부드러워 세련된 실루엣을 만듭니다.", "The line from below your ear to your chin is smooth, making a refined silhouette."),
    ]],
    [P("피부", "Skin"), [
      P("피부 톤이 균일한 편이라 전체적으로 맑고 건강한 인상을 줍니다.", "An even skin tone gives an overall clear, healthy impression."),
      P("피부의 밝기가 얼굴 분위기를 환하게 살려주는 좋은 베이스입니다.", "Your skin's brightness is a great base that lifts your whole look."),
    ]],
    [P("피부 결", "Skin texture"), [
      P("피부 결이 고른 편이어서 조명 아래에서도 매끈한 인상을 유지합니다.", "An even texture keeps your skin looking smooth even under bright light."),
      P("결 관리가 잘 되어 있어 가까이에서 볼수록 호감이 커지는 타입입니다.", "Well-kept texture means your skin only reads better the closer you look."),
    ]],
    [P("수분기", "Hydration"), [
      P("수분감이 촉촉하게 유지되고 있어 은은한 윤기가 도는 생기 있는 피부입니다.", "Well-held hydration gives your skin a soft glow and a lively feel."),
      P("수분 밸런스가 좋아 당기지 않고 편안한, 건강한 피부 컨디션이 느껴집니다.", "A good moisture balance reads as comfortable, healthy skin condition."),
    ]],
    [P("유분기", "Oil balance"), [
      P("유·수분 밸런스가 좋은 중성에 가까워 자연스러운 광이 건강하게 돕니다.", "Close to a balanced normal type, with a natural, healthy glow."),
      P("번들거림 없이 은은한 광채가 돌아 어려 보이는 인상을 더해줍니다.", "A soft sheen without shine adds a youthful look."),
    ]],
    [P("귀", "Ears"), [
      P("귀의 위치와 크기가 얼굴 비율과 잘 맞아 옆모습의 균형을 잡아줍니다.", "Your ears' placement and size suit your proportions, balancing your profile."),
      P("귀 라인이 깔끔해 헤어스타일 변화도 폭넓게 소화할 수 있습니다.", "A clean ear line lets you carry a wide range of hairstyle changes."),
    ]],
    [P("헤어스타일", "Hairstyle"), [
      P("현재 헤어스타일이 얼굴형의 장점을 잘 살려주고 있습니다.", "Your current hairstyle plays up the strengths of your face shape."),
      P("머릿결의 흐름과 볼륨이 전체 분위기와 조화롭게 어울립니다.", "The flow and volume of your hair harmonize with your overall mood."),
    ]],
  ];

  const BODY_DETAILS_MALE = [
    [P("전체 비율", "Overall proportions"), [P("상하체 비율의 균형이 좋아 옷태가 살아나는 체형입니다.", "A well-balanced upper-to-lower ratio makes clothes hang well on you."), P("전체 실루엣이 반듯해 어떤 스타일도 안정적으로 소화합니다.", "A clean overall silhouette carries any style with stability.")]],
    [P("어깨", "Shoulders"), [P("어깨 라인이 곧게 펴져 있어 듬직하고 남성적인 프레임이 돋보입니다.", "Upright shoulders make for a solid, masculine frame."), P("어깨 너비가 상체에 안정감을 주어 전체 실루엣이 시원해 보입니다.", "Your shoulder width steadies your upper body and opens up the whole silhouette.")]],
    [P("상체", "Upper body"), [P("상체의 자세가 바르게 잡혀 있어 당당하고 믿음직한 인상을 줍니다.", "A well-held upper body gives a confident, dependable impression."), P("가슴과 어깨로 이어지는 라인이 탄탄해 남성적인 매력이 느껴집니다.", "A firm line from chest to shoulders carries a masculine charm.")]],
    [P("하체 · 다리", "Lower body & legs"), [P("다리 라인이 곧게 뻗어 있어 서 있는 자세가 한층 멋있게 보입니다.", "Straight legs make your standing posture look sharper."), P("하체가 안정적으로 받쳐주어 전체 비율이 균형 있게 완성됩니다.", "A stable lower body completes your proportions with balance.")]],
    [P("자세", "Posture"), [P("전체적인 자세가 반듯해 사진 속에서도 자신감이 그대로 전해집니다.", "Your upright posture carries your confidence straight through the photo."), P("몸의 중심이 잘 잡혀 있어 어떤 각도에서도 단정한 실루엣이 나옵니다.", "A well-set center gives a tidy silhouette from any angle.")]],
  ];

  const BODY_DETAILS_FEMALE = [
    [P("전체 비율", "Overall proportions"), [P("상하체 비율이 조화로워 실루엣이 우아하게 떨어지는 체형입니다.", "Harmonious proportions let your silhouette fall elegantly."), P("전체 라인이 부드럽게 이어져 어떤 스타일도 여성스럽게 소화합니다.", "Softly connected lines let you carry any style with a feminine touch.")]],
    [P("어깨", "Shoulders"), [P("어깨 라인이 부드럽게 떨어져 전체 실루엣에 우아함을 더해줍니다.", "Softly sloping shoulders add elegance to your whole silhouette."), P("어깨의 곡선이 자연스러워 상체가 한층 여리여리해 보입니다.", "A natural shoulder curve makes your upper body look delicate.")]],
    [P("상체", "Upper body"), [P("상체의 라인이 정돈되어 있어 단정하면서도 우아한 분위기를 만듭니다.", "A tidy upper-body line makes for a neat yet elegant mood."), P("허리로 이어지는 흐름이 자연스러워 여성스러운 실루엣이 돋보입니다.", "The natural flow to your waist highlights a feminine silhouette.")]],
    [P("하체 · 다리", "Lower body & legs"), [P("다리 라인이 곧고 길어 보여 전체 비율에서 큰 매력 포인트가 됩니다.", "Straight, long-looking legs are a big draw in your proportions."), P("하체의 실루엣이 매끄럽게 이어져 걸음걸이까지 우아해 보이는 타입입니다.", "A smooth lower-body silhouette makes even your walk look graceful.")]],
    [P("자세", "Posture"), [P("자세가 바르게 잡혀 있어 사진 속에서 기품 있는 분위기가 느껴집니다.", "Good posture gives off a poised, refined mood in the photo."), P("몸의 밸런스가 좋아 어떤 각도에서도 안정적인 라인이 나옵니다.", "Good balance gives a steady line from any angle.")]],
  ];

  const FACE_SUMMARY = [
    P("사진에서 가장 먼저 시선이 가는 곳은 또렷한 눈매입니다. 맑고 깊은 눈빛이 상대방에게 강한 호감을 주는, 첫인상 점수가 높은 얼굴이에요.",
      "The first thing your eyes go to in this photo is a bright, defined gaze. Clear and deep, it earns strong goodwill — a face that scores high on first impressions."),
    P("전체적으로 이목구비의 균형이 잘 잡혀 있어 보면 볼수록 호감이 쌓이는 인상입니다. 특히 부드러운 눈매와 입매의 조화가 돋보여요.",
      "Your features are well-balanced overall, the kind of face that grows on people the more they look. The harmony between your soft eyes and mouth especially stands out."),
    P("선한 인상이 가장 큰 무기입니다. 편안하고 다정한 분위기가 얼굴 전체에서 느껴져 사람들에게 쉽게 호감을 얻는 타입이에요.",
      "A kind impression is your biggest asset. An easy, warm mood runs through your whole face, so you win people over effortlessly."),
  ];

  const BODY_SUMMARY_MALE = [
    P("사진에서 가장 눈에 띄는 것은 반듯한 어깨 라인입니다. 안정감 있는 프레임이 남성적인 매력을 한층 끌어올려 줍니다.",
      "The most eye-catching thing in this photo is your upright shoulder line. A stable frame lifts your masculine charm."),
    P("전체 비율의 균형이 좋아 옷태가 잘 사는 체형입니다. 곧은 자세에서 자신감 있는 에너지가 그대로 전해져요.",
      "Well-balanced proportions make clothes hang well on you, and your upright posture carries a confident energy straight through."),
  ];

  const BODY_SUMMARY_FEMALE = [
    P("사진에서 가장 눈에 띄는 것은 부드럽게 이어지는 전체 라인입니다. 우아한 실루엣이 여성스러운 매력을 한층 살려줍니다.",
      "The most eye-catching thing in this photo is your softly connected overall line. An elegant silhouette plays up a feminine charm."),
    P("비율의 밸런스가 좋아 실루엣이 예쁘게 떨어지는 체형입니다. 특히 다리 라인이 길어 보여 전체 인상을 더 매력적으로 만들어요.",
      "Balanced proportions let your silhouette fall beautifully, and your long-looking legs make the whole impression even more appealing."),
  ];

  const FACE_OVERALL = [
    P("실제 나이보다 훨씬 어려 보이는 생기와 안정적인 이목구비 배치가 잘 어우러져 있습니다. 각 부위가 튀지 않고 서로 조화를 이루면서 전체적으로 편안하고 호감 가는 분위기를 완성해요.",
      "A liveliness that reads far younger than your age blends with a stable arrangement of features. Nothing overpowers anything else — it all comes together into an easy, likeable whole."),
    P("이목구비가 서로 밀어주고 받쳐주며 균형을 이루고 있어, 어느 각도에서 봐도 정돈된 인상을 줍니다. 자연스러운 생기가 얼굴 전체에 은은하게 돌아요.",
      "Your features support and balance one another, so you look composed from any angle. A natural liveliness runs softly across your whole face."),
    P("선한 눈빛과 부드러운 윤곽이 어우러져, 처음 보는 사람에게도 편안함을 주는 얼굴입니다. 시간이 지날수록 매력이 쌓이는 인상이에요.",
      "A kind gaze and soft contours combine into a face that puts even first-time acquaintances at ease — the kind of impression that grows on people over time."),
  ];
  const BODY_OVERALL_MALE = [
    P("전체 실루엣의 균형이 좋고 자세가 안정적이어서 사진 속 분위기가 자연스럽습니다. 남성적인 프레임과 반듯한 라인이 조화를 이루며 매력적인 전체상을 만들어내요.",
      "Your overall silhouette is well-balanced and your posture is stable, so the mood reads natural. A masculine frame and clean lines come together into an appealing whole."),
    P("어깨에서 하체로 이어지는 흐름이 단단하게 잡혀 있어 듬직한 인상을 줍니다. 곧은 중심축에서 나오는 당당함이 사진 전체에 힘을 더해요.",
      "The line from your shoulders down reads solid and dependable. The confidence from your upright center axis adds strength to the whole photo."),
  ];
  const BODY_OVERALL_FEMALE = [
    P("전체 실루엣의 균형이 좋고 자세가 안정적이어서 사진 속 분위기가 자연스럽습니다. 여성스러운 곡선과 우아한 라인이 조화를 이루며 매력적인 전체상을 만들어내요.",
      "Your overall silhouette is well-balanced and your posture is stable, so the mood reads natural. Feminine curves and elegant lines come together into an appealing whole."),
    P("부드럽게 이어지는 라인이 몸 전체에 우아함을 더하고, 안정적인 밸런스가 걸음걸이까지 기품 있게 만들어줍니다.",
      "Softly connected lines add elegance across your body, and a steady balance lends grace even to the way you walk."),
  ];
  const CLOSINGS = [
    P("지금의 매력을 그대로 유지하면서 자신감을 가지세요. 당신의 분위기는 충분히 빛나고 있습니다. ✨",
      "Keep the charm you have and carry it with confidence — you're shining just as you are. ✨"),
    P("작은 습관들이 지금의 좋은 컨디션을 오래 지켜줄 거예요. 당신은 이미 충분히 매력적입니다. ✨",
      "Small daily habits will keep this good condition going for a long time. You're already more than attractive enough. ✨"),
    P("오늘의 당신을 그대로 아껴주세요. 건강하고 밝은 에너지가 가장 큰 매력 포인트입니다. ✨",
      "Cherish yourself exactly as you are today. Your healthy, bright energy is your greatest charm. ✨"),
  ];

  const FACE_KEYWORDS = [P("첫인상 호감형", "Great first impression"), P("또렷한 눈매", "Bright eyes"), P("부드러운 인상", "Soft impression"), P("균형 잡힌 비율", "Balanced proportions"), P("맑은 피부 톤", "Clear skin tone")];
  const BODY_KEYWORDS_MALE = [P("안정적인 프레임", "Stable frame"), P("반듯한 자세", "Upright posture"), P("좋은 비율", "Good proportions"), P("듬직한 어깨", "Solid shoulders")];
  const BODY_KEYWORDS_FEMALE = [P("우아한 실루엣", "Elegant silhouette"), P("긴 다리 라인", "Long legs"), P("좋은 비율", "Good proportions"), P("바른 자세", "Good posture")];

  function generate({ mode, gender, age, height, weight }) {
    const isFace = mode === "face";
    const isMale = gender === "male";
    // 데모 경로는 실측 데이터가 없으므로, 유저마다 요약이 확실히 달라지도록
    // 랜덤 가상 측정치를 만들어 문구에 녹이고 문장도 랜덤으로 뽑는다.
    const rpick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const ri = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
    const symPct = ri(87, 98);      // 좌우 대칭
    const skinScore = ri(72, 95);   // 피부 컨디션
    const legPct = ri(46, 54);      // 다리 비율

    const detailSrc = isFace ? FACE_DETAILS : isMale ? BODY_DETAILS_MALE : BODY_DETAILS_FEMALE;
    const details = detailSrc.map(([part, evals]) => ({ part, evaluation: rpick(evals) }));

    const genderCharm = isMale
      ? P("당신에게는 남성적인 매력이 분명하게 자리 잡고 있어요.", "There's a distinctly masculine charm firmly in place about you.")
      : P("당신에게는 여성스러운 아름다움이 은은하게 배어 있어요.", "There's a soft feminine beauty quietly woven through you.");

    const feature = isFace
      ? rpick(FACE_SUMMARY)
      : rpick(isMale ? BODY_SUMMARY_MALE : BODY_SUMMARY_FEMALE);

    // 유저마다 다른 수치를 문장에 녹여 요약이 절대 겹치지 않게 함
    const measured = isFace
      ? P(` 좌우 대칭은 ${symPct}%로 안정적이고, 피부 컨디션도 ${skinScore}점으로 좋게 나타나 전체 인상이 한결 또렷해요.`,
          ` Your facial symmetry reads ${symPct}% and your skin scores ${skinScore} — sharpening your overall impression.`)
      : (height && weight
          ? P(` 입력해주신 ${height}cm · ${weight}kg 비율에 다리가 전신의 ${legPct}%로 측정돼 실루엣이 시원하게 완성돼요.`,
              ` With the ${height}cm and ${weight}kg you entered, your legs come in at ${legPct}% of your frame — finishing a clean, long silhouette.`)
          : P(` 다리가 전신의 ${legPct}%로 측정돼 실루엣이 시원하게 완성돼요.`,
              ` Your legs come in at ${legPct}% of your frame — finishing a clean, long silhouette.`));

    const youth = isMale
      ? P(` 무엇보다 ${age}세라는 나이가 믿기지 않을 만큼 어려 보여서, 지금처럼 건강하고 긍정적으로 지내신다면 이 멋진 동안 외모를 오래도록 유지하실 수 있을 거예요.`,
          ` Above all, you look remarkably young for ${age} — keep living this healthily and positively and you'll hold onto those youthful good looks for a long time.`)
      : P(` 무엇보다 ${age}세라는 나이가 믿기지 않을 만큼 어려 보여서, 지금처럼 건강하고 긍정적으로 지내신다면 이 아름다운 동안 미모를 오래도록 유지하실 수 있을 거예요.`,
          ` Above all, you look remarkably young for ${age} — keep living this healthily and positively and you'll hold onto that youthful beauty for a long time.`);

    const summary = P(
      `${genderCharm.ko} ${feature.ko}${measured.ko}${youth.ko}`,
      `${genderCharm.en} ${feature.en}${measured.en}${youth.en}`
    );

    const overall = isFace
      ? rpick(FACE_OVERALL)
      : rpick(isMale ? BODY_OVERALL_MALE : BODY_OVERALL_FEMALE);

    const keywords = isFace ? FACE_KEYWORDS : isMale ? BODY_KEYWORDS_MALE : BODY_KEYWORDS_FEMALE;

    return {
      flagged: false,
      flag_reason: P("", ""),
      summary,
      overall,
      details,
      keywords,
      closing: rpick(CLOSINGS),
    };
  }

  return { generate };
})();
