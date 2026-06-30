const $ = (selector) => document.querySelector(selector);

const intro = $('#intro');
const oracle = $('#oracle');
const enterBtn = $('#enterBtn');
const cameraBtn = $('#cameraBtn');
const cameraStatus = $('#cameraStatus');
const cameraView = $('#cameraView');
const inputVideo = $('#inputVideo');
const handCanvas = $('#handCanvas');
const cardDeck = $('#cardDeck');
const statusText = $('#statusText');
const spreadBtn = $('#spreadBtn');
const drawBtn = $('#drawBtn');
const resetBtn = $('#resetBtn');
const cooldownBar = $('#cooldownBar');

const CARD_COUNT = 15;
const COOLDOWN_MS = 3500;

const state = {
  mode: 'deck', // deck | spread | drawn | returning | cooldown
  cards: [],
  usedAnswers: [],
  selectedCard: null,
  gestureTrace: [],
  lastSwipeAt: 0,
  pinchLocked: false,
  cameraStarted: false,
  handsReady: false,
};

function setStatus(message) {
  statusText.textContent = message;
}

function setCameraStatus(message, ready = false) {
  cameraStatus.textContent = message;
  cameraStatus.classList.toggle('ready', ready);
}

function createCards() {
  cardDeck.innerHTML = '';
  state.cards = [];

  for (let i = 0; i < CARD_COUNT; i += 1) {
    const card = document.createElement('article');
    card.className = 'card';
    card.dataset.index = String(i);
    card.style.zIndex = String(i + 1);
    card.style.setProperty('--tx', `${i * 0.8}px`);
    card.style.setProperty('--ty', `${-i * 0.35}px`);
    card.style.setProperty('--rot', `${(i - CARD_COUNT / 2) * 0.18}deg`);
    cardDeck.appendChild(card);
    state.cards.push(card);
  }
}

function setMode(nextMode) {
  state.mode = nextMode;
  spreadBtn.disabled = !['deck', 'cooldown'].includes(nextMode);
  drawBtn.disabled = nextMode !== 'spread';

  if (nextMode === 'cooldown') {
    spreadBtn.disabled = true;
    drawBtn.disabled = true;
  }
}

function spreadCards() {
  if (state.mode !== 'deck') return;
  setMode('spread');
  setStatus('牌阵已展开。默念问题，然后捏合手指，或点击“抽一张牌”。');

  const center = (CARD_COUNT - 1) / 2;
  const width = Math.min(window.innerWidth * 0.64, 720);

  state.cards.forEach((card, index) => {
    const offset = index - center;
    const tx = (offset / center) * (width / 2);
    const ty = Math.abs(offset) * 7 - 16;
    const rot = offset * 7.5;
    card.classList.remove('faded', 'drawn', 'returning');
    card.style.zIndex = String(index + 1);
    card.style.setProperty('--tx', `${tx}px`);
    card.style.setProperty('--ty', `${ty}px`);
    card.style.setProperty('--rot', `${rot}deg`);
  });
}

function getFreshAnswer() {
  if (!Array.isArray(window.ANSWERS) || window.ANSWERS.length === 0) {
    return { kind: '答案', text: '答案暂时藏进了黑夜。' };
  }

  if (state.usedAnswers.length >= window.ANSWERS.length) {
    state.usedAnswers = [];
  }

  const available = window.ANSWERS
    .map((answer, index) => ({ answer, index }))
    .filter((item) => !state.usedAnswers.includes(item.index));

  const picked = available[Math.floor(Math.random() * available.length)];
  state.usedAnswers.push(picked.index);
  return picked.answer;
}

function drawCard() {
  if (state.mode !== 'spread') return;
  setMode('drawn');
  setStatus('答案已经出现。点击牌面右上角 ×，让它回到牌堆。');

  const answer = getFreshAnswer();
  const selectedIndex = Math.floor(Math.random() * state.cards.length);
  const selected = state.cards[selectedIndex];
  state.selectedCard = selected;

  state.cards.forEach((card, index) => {
    if (index !== selectedIndex) {
      card.classList.add('faded');
    }
  });

  selected.innerHTML = `
    <div class="answer-card-content">
      <button class="answer-close" type="button" aria-label="关闭并放回牌堆">×</button>
      <p class="answer-sentence">${answer.text}</p>
      <span class="answer-foot">${answer.kind}</span>
    </div>
  `;

  requestAnimationFrame(() => {
    selected.classList.add('drawn');
  });

  selected.querySelector('.answer-close').addEventListener('click', returnCard, { once: true });
}

function returnCard() {
  if (state.mode !== 'drawn' || !state.selectedCard) return;
  setMode('returning');
  setStatus('答案正在回到牌堆。请等待下一次指引。');

  const selected = state.selectedCard;
  selected.classList.add('returning');
  selected.classList.remove('drawn');

  state.cards.forEach((card, index) => {
    card.classList.remove('faded');
    card.style.zIndex = String(index + 1);
    card.style.setProperty('--tx', `${index * 0.8}px`);
    card.style.setProperty('--ty', `${-index * 0.35}px`);
    card.style.setProperty('--rot', `${(index - CARD_COUNT / 2) * 0.18}deg`);
  });

  window.setTimeout(() => {
    selected.classList.remove('returning');
    selected.innerHTML = '';
    state.selectedCard = null;
    startCooldown();
  }, 820);
}

function startCooldown() {
  setMode('cooldown');
  cooldownBar.classList.remove('running');
  void cooldownBar.offsetWidth;
  cooldownBar.classList.add('running');
  setStatus('牌已经归位。冷却 3.5 秒后可以再次抽牌。');

  window.setTimeout(() => {
    cooldownBar.classList.remove('running');
    setMode('deck');
    setStatus('可以再次开始：左 → 右扫手摊牌，捏合抽牌。');
  }, COOLDOWN_MS);
}

function resetAll() {
  state.usedAnswers = [];
  state.selectedCard = null;
  setMode('deck');
  cooldownBar.classList.remove('running');
  createCards();
  setStatus('已重置。按“摊开牌阵”或用手从左向右扫过屏幕。');
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function checkSwipe(x, y) {
  const now = performance.now();
  state.gestureTrace.push({ x, y, t: now });
  state.gestureTrace = state.gestureTrace.filter((point) => now - point.t < 950);

  if (state.mode !== 'deck' || now - state.lastSwipeAt < 1400) return;
  if (state.gestureTrace.length < 5) return;

  const first = state.gestureTrace[0];
  const last = state.gestureTrace[state.gestureTrace.length - 1];
  const dx = last.x - first.x;
  const dy = Math.abs(last.y - first.y);

  // 摄像头预览是镜像显示，所以这里兼容两个方向：只要是明显横向扫过，就触发摊牌。
  if (Math.abs(dx) > 0.34 && dy < 0.22) {
    state.lastSwipeAt = now;
    state.gestureTrace = [];
    spreadCards();
  }
}

function checkPinch(landmarks) {
  if (state.mode !== 'spread') return;
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const pinchDistance = distance(thumbTip, indexTip);

  if (pinchDistance < 0.055 && !state.pinchLocked) {
    state.pinchLocked = true;
    drawCard();
  }

  if (pinchDistance > 0.09) {
    state.pinchLocked = false;
  }
}

function drawHandOverlay(results) {
  const canvas = handCanvas;
  const ctx = canvas.getContext('2d');
  canvas.width = inputVideo.videoWidth || cameraView.clientWidth;
  canvas.height = inputVideo.videoHeight || cameraView.clientHeight;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) return;

  const landmarks = results.multiHandLandmarks[0];
  ctx.save();
  ctx.fillStyle = 'rgba(186,255,87,0.9)';
  landmarks.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x * canvas.width, point.y * canvas.height, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

async function startCameraGesture() {
  if (state.cameraStarted) return;

  if (!window.Hands || !window.Camera) {
    setCameraStatus('手势库没有加载成功，请用按钮试玩', false);
    return;
  }

  try {
    cameraBtn.disabled = true;
    setCameraStatus('正在启动摄像头，请允许权限…', false);
    cameraView.classList.remove('hidden');

    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.65,
      minTrackingConfidence: 0.65,
    });

    hands.onResults((results) => {
      drawHandOverlay(results);

      if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
        return;
      }

      const landmarks = results.multiHandLandmarks[0];
      const indexTip = landmarks[8];
      checkSwipe(indexTip.x, indexTip.y);
      checkPinch(landmarks);
    });

    const camera = new Camera(inputVideo, {
      onFrame: async () => {
        await hands.send({ image: inputVideo });
      },
      width: 640,
      height: 480,
    });

    await camera.start();
    state.cameraStarted = true;
    state.handsReady = true;
    cameraBtn.textContent = '手势识别已启动';
    setCameraStatus('手势识别已启动：扫手摊牌，捏合抽牌', true);
  } catch (error) {
    console.error(error);
    cameraBtn.disabled = false;
    cameraView.classList.add('hidden');
    setCameraStatus('摄像头启动失败，请用按钮试玩', false);
  }
}

let pointerStart = null;

function onPointerDown(event) {
  pointerStart = {
    x: event.clientX,
    y: event.clientY,
    t: performance.now(),
  };
}

function onPointerUp(event) {
  if (!pointerStart) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  pointerStart = null;

  if (state.mode === 'deck' && dx > 90 && Math.abs(dy) < 100) {
    spreadCards();
  }
}

enterBtn.addEventListener('click', () => {
  intro.classList.remove('active');
  window.setTimeout(() => {
    oracle.classList.add('active');
    createCards();
    setMode('deck');
  }, 260);
});

cameraBtn.addEventListener('click', startCameraGesture);
spreadBtn.addEventListener('click', spreadCards);
drawBtn.addEventListener('click', drawCard);
resetBtn.addEventListener('click', resetAll);
window.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointerup', onPointerUp);

createCards();
setMode('deck');
