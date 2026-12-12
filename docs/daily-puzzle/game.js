// Daily Puzzle — Wordle-style daily word game
// Runs inside an iframe. Saves stats to localStorage, syncs to Supabase.

(function () {
  'use strict';

  const SUPABASE_URL = "https://yuuopbgzfrwcatmhuypr.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_Ev9umZevWcT-AwVHTPQLnw_DHdpDHWR";

  // Common 5-letter words for validation (subset - expand as needed)
  const VALID_WORDS = new Set([
    'CRANE','SLATE','TRACE','ADIEU','ROAST','PILOT','MOUNT','BRICK','FLAME','GHOST',
    'ABOUT','ABOVE','ABUSE','ACTOR','ACUTE','ADMIT','ADOPT','ADULT','AFTER','AGAIN',
    'AGENT','AGREE','AHEAD','ALARM','ALBUM','ALERT','ALIEN','ALIGN','ALIKE','ALIVE',
    'ALLOW','ALONE','ALONG','ALTER','AMONG','ANGER','ANGLE','ANGRY','APART','APPLE',
    'APPLY','ARENA','ARGUE','ARISE','ARRAY','ASIDE','ASSET','AUDIO','AUDIT','AVOID',
    'AWAIT','AWAKE','AWARD','AWARE','BADLY','BAKER','BASES','BASIC','BEACH','BEGAN',
    'BEGIN','BEING','BELOW','BENCH','BILLY','BIRTH','BLACK','BLAME','BLANK','BLIND',
    'BLOCK','BLOOD','BOARD','BOOST','BOOTH','BOUND','BRAIN','BRAND','BREAD','BREAK',
    'BREED','BRIEF','BRING','BROAD','BROKE','BROWN','BUILD','BUILT','BUYER','CABLE',
    'CALIF','CARRY','CATCH','CAUSE','CHAIN','CHAIR','CHAOS','CHARM','CHART','CHASE',
    'CHEAP','CHECK','CHEST','CHIEF','CHILD','CHINA','CHOSE','CIVIL','CLAIM','CLASS',
    'CLEAN','CLEAR','CLICK','CLIMB','CLOCK','CLOSE','CLOUD','COACH','COAST','COULD',
    'COUNT','COURT','COVER','CRAFT','CRASH','CREAM','CRIME','CROSS','CROWD','CROWN',
    'CRUDE','CURVE','CYCLE','DAILY','DANCE','DATED','DEALT','DEATH','DEBUT','DELAY',
    'DEPTH','DOING','DOUBT','DOZEN','DRAFT','DRAWN','DREAM','DRESS','DRILL','DRINK',
    'DRIVE','DROVE','DYING','EAGER','EARLY','EARTH','EIGHT','ELITE','EMPTY','ENEMY',
    'ENJOY','ENTER','ENTRY','EQUAL','ERROR','EVENT','EVERY','EXACT','EXIST','EXTRA',
    'FAITH','FALSE','FAULT','FIBER','FIELD','FIFTH','FIFTY','FIGHT','FINAL','FIRST',
    'FIXED','FLASH','FLEET','FLOOR','FLUID','FOCUS','FORCE','FORTH','FORTY','FORUM',
    'FOUND','FRAME','FRANK','FRAUD','FRESH','FRONT','FRUIT','FULLY','FUNNY','GIANT',
    'GIVEN','GLASS','GLOBE','GOING','GRACE','GRADE','GRAND','GRANT','GRASS','GRAVE',
    'GREAT','GREEN','GROSS','GROUP','GROWN','GUARD','GUESS','GUEST','GUIDE','HAPPY',
    'HARRY','HEART','HEAVY','HENCE','HENRY','HORSE','HOTEL','HOUSE','HUMAN','IDEAL',
    'IMAGE','INDEX','INNER','INPUT','ISSUE','JAPAN','JIMMY','JOINT','JONES','JUDGE',
    'KNOWN','LABEL','LARGE','LASER','LATER','LAUGH','LAYER','LEARN','LEASE','LEAST',
    'LEAVE','LEGAL','LEVEL','LEWIS','LIGHT','LIMIT','LINKS','LIVES','LOCAL','LOOSE',
    'LOWER','LUCKY','LUNCH','LYING','MAGIC','MAJOR','MAKER','MARCH','MARIA','MATCH',
    'MAYBE','MAYOR','MEANT','MEDIA','METAL','MIGHT','MINOR','MINUS','MIXED','MODEL',
    'MONEY','MONTH','MORAL','MOTOR','MOUNT','MOUSE','MOUTH','MOVIE','MUSIC','NEEDS',
    'NEVER','NEWLY','NIGHT','NOISE','NORTH','NOTED','NOVEL','NURSE','OCCUR','OCEAN',
    'OFFER','OFTEN','ORDER','OTHER','OUGHT','OWNER','PAINT','PANEL','PAPER','PARTY',
    'PEACE','PETER','PHASE','PHONE','PHOTO','PIECE','PILOT','PITCH','PLACE','PLAIN',
    'PLANE','PLANT','PLATE','POINT','POUND','POWER','PRESS','PRICE','PRIDE','PRIME',
    'PRINT','PRIOR','PRIZE','PROOF','PROUD','PROVE','QUEEN','QUICK','QUIET','QUITE',
    'RADIO','RAISE','RANGE','RAPID','RATIO','REACH','READY','REFER','RIGHT','RIVAL',
    'RIVER','ROBIN','ROGER','ROMAN','ROUGH','ROUND','ROUTE','ROYAL','RURAL','SCALE',
    'SCENE','SCOPE','SCORE','SENSE','SERVE','SETUP','SEVEN','SHALL','SHAPE','SHARE',
    'SHARP','SHEET','SHELF','SHELL','SHIFT','SHIRT','SHOCK','SHOOT','SHORT','SHOWN',
    'SIGHT','SINCE','SIXTH','SIXTY','SIZED','SKILL','SLEEP','SLIDE','SMALL','SMART',
    'SMILE','SMITH','SMOKE','SOLID','SOLVE','SORRY','SOUND','SOUTH','SPACE','SPARE',
    'SPEAK','SPEED','SPEND','SPENT','SPLIT','SPOKE','SPORT','SQUAD','STAFF','STAGE',
    'STAKE','STAND','START','STATE','STEAM','STEEL','STEEP','STEER','STEVE','STICK',
    'STILL','STOCK','STONE','STOOD','STORE','STORM','STORY','STRIP','STUCK','STUDY',
    'STUFF','STYLE','SUGAR','SUITE','SUPER','SWEET','TABLE','TAKEN','TASTE','TAXES',
    'TEACH','TEAMS','TEETH','TERRY','TEXAS','THANK','THEIR','THERE','THESE','THICK',
    'THING','THINK','THIRD','THOSE','THREE','THREW','THROW','TIGHT','TIMES','TIRED',
    'TITLE','TODAY','TOPIC','TOTAL','TOUCH','TOUGH','TOWER','TRACK','TRADE','TRAIN',
    'TREAT','TREND','TRIAL','TRIBE','TRICK','TRIED','TRIES','TRUCK','TRULY','TRUNK',
    'TRUST','TRUTH','TWICE','UNDER','UNDUE','UNION','UNITY','UNTIL','UPPER','UPSET',
    'URBAN','USAGE','USUAL','VALID','VALUE','VIDEO','VIRUS','VISIT','VITAL','VOICE',
    'WASTE','WATCH','WATER','WAVES','WEIGH','WEIRD','WHEEL','WHERE','WHICH','WHILE',
    'WHITE','WHOLE','WHOSE','WOMAN','WOMEN','WORLD','WORRY','WORSE','WORST','WORTH',
    'WOULD','WRITE','WRONG','WROTE','YIELD','YOUNG','YOUTH'
  ]);

  // Word lists for answers (curated, no obscure words)
  const ANSWER_WORDS = [
    'CRANE','SLATE','TRACE','ADIEU','ROAST','PILOT','MOUNT','BRICK','FLAME','GHOST',
    'ABOUT','ABOVE','ACTOR','ACUTE','ADMIT','ADOPT','ADULT','AFTER','AGAIN','AGENT',
    'AGREE','AHEAD','ALARM','ALBUM','ALERT','ALIEN','ALIGN','ALIKE','ALIVE','ALLOW',
    'ALONE','ALONG','ALTER','AMONG','ANGER','ANGLE','ANGRY','APART','APPLE','APPLY',
    'ARENA','ARGUE','ARISE','ARRAY','ASIDE','ASSET','AUDIO','AUDIT','AVOID','AWAIT',
    'AWAKE','AWARD','AWARE','BADLY','BAKER','BASES','BASIC','BEACH','BEGAN','BEGIN',
    'BEING','BELOW','BENCH','BIRTH','BLACK','BLAME','BLANK','BLIND','BLOCK','BLOOD',
    'BOARD','BOOST','BOOTH','BOUND','BRAIN','BRAND','BREAD','BREAK','BREED','BRIEF',
    'BRING','BROAD','BROKE','BROWN','BUILD','BUILT','BUYER','CABLE','CATCH','CAUSE',
    'CHAIN','CHAIR','CHAOS','CHARM','CHART','CHASE','CHEAP','CHECK','CHEST','CHIEF',
    'CHILD','CHINA','CHOSE','CIVIL','CLAIM','CLASS','CLEAN','CLEAR','CLICK','CLIMB',
    'CLOCK','CLOSE','CLOUD','COACH','COAST','COULD','COUNT','COURT','COVER','CRAFT',
    'CRASH','CREAM','CRIME','CROSS','CROWD','CROWN','CRUDE','CURVE','CYCLE','DAILY',
    'DANCE','DATED','DEALT','DEATH','DEBUT','DELAY','DEPTH','DOING','DOUBT','DOZEN',
    'DRAFT','DRAWN','DREAM','DRESS','DRILL','DRINK','DRIVE','DROVE','EAGER','EARLY',
    'EARTH','EIGHT','ELITE','EMPTY','ENEMY','ENJOY','ENTER','ENTRY','EQUAL','ERROR',
    'EVENT','EVERY','EXACT','EXIST','EXTRA','FAITH','FALSE','FAULT','FIBER','FIELD',
    'FIFTH','FIFTY','FIGHT','FINAL','FIRST','FIXED','FLASH','FLEET','FLOOR','FLUID',
    'FOCUS','FORCE','FORTH','FORTY','FORUM','FOUND','FRAME','FRANK','FRAUD','FRESH',
    'FRONT','FRUIT','FULLY','FUNNY','GIANT','GIVEN','GLASS','GLOBE','GOING','GRACE',
    'GRADE','GRAND','GRANT','GRASS','GRAVE','GREAT','GREEN','GROSS','GROUP','GROWN',
    'GUARD','GUESS','GUEST','GUIDE','HAPPY','HEART','HEAVY','HENCE','HORSE','HOTEL',
    'HOUSE','HUMAN','IDEAL','IMAGE','INDEX','INNER','INPUT','ISSUE','JAPAN','JOINT',
    'JUDGE','KNOWN','LABEL','LARGE','LASER','LATER','LAUGH','LAYER','LEARN','LEASE',
    'LEAST','LEAVE','LEGAL','LEVEL','LIGHT','LIMIT','LINKS','LIVES','LOCAL','LOOSE',
    'LOWER','LUCKY','LUNCH','MAGIC','MAJOR','MAKER','MARCH','MATCH','MAYBE','MAYOR',
    'MEANT','MEDIA','METAL','MIGHT','MINOR','MINUS','MIXED','MODEL','MONEY','MONTH',
    'MORAL','MOTOR','MOUSE','MOUTH','MOVIE','MUSIC','NEEDS','NEVER','NEWLY','NIGHT',
    'NOISE','NORTH','NOTED','NOVEL','NURSE','OCCUR','OCEAN','OFFER','OFTEN','ORDER',
    'OTHER','OUGHT','OWNER','PAINT','PANEL','PAPER','PARTY','PEACE','PETER','PHASE',
    'PHONE','PHOTO','PIECE','PITCH','PLACE','PLAIN','PLANE','PLANT','PLATE','POINT',
    'POUND','POWER','PRESS','PRICE','PRIDE','PRIME','PRINT','PRIOR','PRIZE','PROOF',
    'PROUD','PROVE','QUEEN','QUICK','QUIET','QUITE','RADIO','RAISE','RANGE','RAPID',
    'RATIO','REACH','READY','REFER','RIGHT','RIVAL','RIVER','ROUGH','ROUND','ROUTE',
    'ROYAL','RURAL','SCALE','SCENE','SCOPE','SCORE','SENSE','SERVE','SETUP','SEVEN',
    'SHALL','SHAPE','SHARE','SHARP','SHEET','SHELF','SHELL','SHIFT','SHIRT','SHOCK',
    'SHOOT','SHORT','SHOWN','SIGHT','SINCE','SIXTH','SIXTY','SKILL','SLEEP','SLIDE',
    'SMALL','SMART','SMILE','SMOKE','SOLID','SOLVE','SORRY','SOUND','SOUTH','SPACE',
    'SPARE','SPEAK','SPEED','SPEND','SPENT','SPLIT','SPOKE','SPORT','SQUAD','STAFF',
    'STAGE','STAKE','STAND','START','STATE','STEAM','STEEL','STEEP','STEER','STICK',
    'STILL','STOCK','STONE','STOOD','STORE','STORM','STORY','STRIP','STUCK','STUDY',
    'STUFF','STYLE','SUGAR','SUITE','SUPER','SWEET','TABLE','TAKEN','TASTE','TEACH',
    'TEAMS','TEETH','THANK','THEIR','THERE','THESE','THICK','THING','THINK','THIRD',
    'THOSE','THREE','THREW','THROW','TIGHT','TIMES','TIRED','TITLE','TODAY','TOPIC',
    'TOTAL','TOUCH','TOUGH','TOWER','TRACK','TRADE','TRAIN','TREAT','TREND','TRIAL',
    'TRIBE','TRICK','TRIED','TRIES','TRUCK','TRULY','TRUNK','TRUST','TRUTH','TWICE',
    'UNDER','UNDUE','UNION','UNITY','UNTIL','UPPER','UPSET','URBAN','USAGE','USUAL',
    'VALID','VALUE','VIDEO','VIRUS','VISIT','VITAL','VOICE','WASTE','WATCH','WATER',
    'WAVES','WEIGH','WEIRD','WHEEL','WHERE','WHICH','WHILE','WHITE','WHOLE','WHOSE',
    'WOMAN','WOMEN','WORLD','WORRY','WORSE','WORST','WORTH','WOULD','WRITE','WRONG',
    'WROTE','YIELD','YOUNG','YOUTH'
  ];

  const STORAGE_KEY = 'dailypuzzle.stats_v1';
  const PUZZLE_DATE_KEY = 'dailypuzzle.date_v1';

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  }

  function loadStats() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { played: 0, won: 0, streak: 0, maxStreak: 0, guessDist: [0,0,0,0,0,0] };
      var parsed = JSON.parse(raw);
      return {
        played: parsed.played || 0,
        won: parsed.won || 0,
        streak: parsed.streak || 0,
        maxStreak: parsed.maxStreak || 0,
        guessDist: parsed.guessDist || [0,0,0,0,0,0]
      };
    } catch (e) { return { played: 0, won: 0, streak: 0, maxStreak: 0, guessDist: [0,0,0,0,0] }; }
  }

  function saveStats(s) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function loadTodayState() {
    var key = todayKey();
    var stored = localStorage.getItem(PUZZLE_DATE_KEY + '_' + key);
    if (!stored) return { guesses: [], finished: false, won: false };
    try { return JSON.parse(stored); } catch (e) { return { guesses: [], finished: false, won: false }; }
  }

  function saveTodayState(state) {
    var key = todayKey();
    localStorage.setItem(PUZZLE_DATE_KEY + '_' + key, JSON.stringify(state));
  }

  function getTodaysAnswer() {
    // Deterministic from date for offline play; Supabase overrides if available
    var key = todayKey();
    var idx = 0;
    for (var i = 0; i < key.length; i++) idx = (idx * 31 + key.charCodeAt(i)) >>> 0;
    return ANSWER_WORDS[idx % ANSWER_WORDS.length];
  }

  // Supabase sync
  let dpSupabase = null;
  function dpClient() {
    if (!dpSupabase && typeof window.supabase !== 'undefined') {
      try { dpSupabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY); } catch (e) {}
    }
    return dpSupabase;
  }

  function dpSignedIn() {
    try {
      var token = localStorage.getItem('lessfun_session_token') || '';
      if (!token) return false;
      var user = localStorage.getItem('lessfun_user');
      if (!user) return false;
      var parsed = JSON.parse(user);
      return !!(parsed && parsed.type === 'user' && parsed.username);
    } catch (e) { return false; }
  }

  function dpUsername() {
    try {
      var user = localStorage.getItem('lessfun_user');
      if (!user) return '';
      var parsed = JSON.parse(user);
      return (parsed && parsed.type === 'user') ? String(parsed.username || '') : '';
    } catch (e) { return ''; }
  }

  async function dpFetchAnswer() {
    if (!dpSignedIn()) return null;
    var client = dpClient();
    if (!client) return null;
    try {
      var res = await client.from('daily_puzzles').select('answer').eq('puzzle_date', todayKey()).maybeSingle();
      if (res.data && res.data.answer) return res.data.answer.toUpperCase();
    } catch (e) {}
    return null;
  }

  async function dpSubmitAttempt(guesses, won) {
    if (!dpSignedIn()) return;
    var client = dpClient();
    if (!client) return;
    try {
      await client.from('daily_puzzle_attempts').upsert({
        username: dpUsername(),
        puzzle_date: todayKey(),
        guesses: guesses,
        won: won,
        finished_at: new Date().toISOString()
      });
    } catch (e) {}
  }

  async function dpFetchStats() {
    if (!dpSignedIn()) return null;
    var client = dpClient();
    if (!client) return null;
    try {
      var res = await client.from('daily_puzzle_attempts').select('won, guesses').eq('username', dpUsername());
      if (!res.data) return null;
      var played = res.data.length;
      var won = res.data.filter(r => r.won).length;
      var streak = 0, maxStreak = 0, currentStreak = 0;
      var guessDist = [0,0,0,0,0,0];
      var sorted = res.data.sort((a,b) => new Date(b.puzzle_date) - new Date(a.puzzle_date));
      for (var r of sorted) {
        if (r.won) {
          currentStreak++;
          if (currentStreak > maxStreak) maxStreak = currentStreak;
          guessDist[r.guesses.length - 1]++;
        } else {
          currentStreak = 0;
        }
      }
      streak = currentStreak;
      return { played, won, streak, maxStreak, guessDist };
    } catch (e) { return null; }
  }

  // Game state
  var state = {
    answer: '',
    guesses: [],
    currentGuess: '',
    row: 0,
    finished: false,
    won: false,
    animating: false,
    answerSource: 'local'
  };

  var els = {};

  function initUI() {
    els = {
      board: document.getElementById('dpBoard'),
      message: document.getElementById('dpMessage'),
      keyboard: document.getElementById('dpKeyboard'),
      streak: document.getElementById('dpStreak'),
      stats: document.getElementById('dpStats'),
      statPlayed: document.getElementById('dpStatPlayed'),
      statWin: document.getElementById('dpStatWin'),
      statStreak: document.getElementById('dpStatStreak'),
      statMaxStreak: document.getElementById('dpStatMaxStreak'),
      modal: document.getElementById('dpModal'),
      modalTitle: document.getElementById('dpModalTitle'),
      modalText: document.getElementById('dpModalText'),
      modalShare: document.getElementById('dpShare'),
      modalBtn: document.getElementById('dpModalBtn'),
      modalShareBtn: document.getElementById('dpModalShare')
    };
    if (!els.board) return;

    buildBoard();
    buildKeyboard();
    loadGame();
    renderStats();
    startGame();
  }

  function buildBoard() {
    els.board.innerHTML = '';
    for (var r = 0; r < 6; r++) {
      for (var c = 0; c < 5; c++) {
        var tile = document.createElement('div');
        tile.className = 'dp-tile';
        tile.dataset.row = r;
        tile.dataset.col = c;
        els.board.appendChild(tile);
      }
    }
  }

  function buildKeyboard() {
    var rows = [
      { class: 'row1', keys: ['Q','W','E','R','T','Y','U','I','O','P'] },
      { class: 'row2', keys: ['A','S','D','F','G','H','J','K','L'] },
      { class: 'row3', keys: ['ENTER','Z','X','C','V','B','N','M','BACK'] }
    ];
    els.keyboard.innerHTML = '';
    rows.forEach(function (row) {
      var rowDiv = document.createElement('div');
      rowDiv.className = 'dp-keyboard-row ' + row.class;
      row.keys.forEach(function (key) {
        var btn = document.createElement('button');
        if (key === 'ENTER' || key === 'BACK') {
          btn.className = 'dp-key wide';
          btn.textContent = key === 'ENTER' ? '⏎' : '⌫';
        } else {
          btn.className = 'dp-key';
          btn.textContent = key;
        }
        btn.dataset.key = key;
        btn.addEventListener('click', () => handleKey(key));
        rowDiv.appendChild(btn);
      });
      els.keyboard.appendChild(rowDiv);
    });
  }

  async function startGame() {
    // Try Supabase for answer
    var remote = await dpFetchAnswer();
    state.answer = remote || getTodaysAnswer();
    state.answerSource = remote ? 'supabase' : 'local';
    state.answer = state.answer.toUpperCase();

    // Load today's progress
    var today = loadTodayState();
    state.guesses = today.guesses || [];
    state.row = state.guesses.length;
    state.finished = today.finished || false;
    state.won = today.won || false;

    renderBoard();
    updateKeyboard();
    if (state.finished) showResult();
  }

  function loadGame() {
    var stats = loadStats();
    renderStats(stats);
  }

  function renderStats(stats) {
    stats = stats || loadStats();
    if (els.streak) els.streak.textContent = '🔥 ' + stats.streak;
    if (els.statPlayed) els.statPlayed.textContent = stats.played;
    if (els.statWin) els.statWin.textContent = stats.played ? Math.round(stats.won / stats.played * 100) + '%' : '0%';
    if (els.statStreak) els.statStreak.textContent = stats.streak;
    if (els.statMaxStreak) els.statMaxStreak.textContent = stats.maxStreak;
    if (els.stats) els.stats.style.display = 'flex';
  }

  function renderBoard() {
    var tiles = els.board.querySelectorAll('.dp-tile');
    tiles.forEach(function (tile) {
      var r = parseInt(tile.dataset.row);
      var c = parseInt(tile.dataset.col);
      tile.textContent = '';
      tile.className = 'dp-tile';
      if (r < state.guesses.length) {
        var ch = state.guesses[r][c];
        tile.textContent = ch;
        tile.classList.add('filled');
        // Apply persistent color from evaluation
        var result = evaluateGuess(state.guesses[r]);
        if (result[c] === 2) tile.classList.add('correct');
        else if (result[c] === 1) tile.classList.add('present');
        else tile.classList.add('absent');
      } else if (r === state.row && c < state.currentGuess.length) {
        tile.textContent = state.currentGuess[c];
        tile.classList.add('filled');
      }
    });
  }

  function updateKeyboard() {
    var keyStates = {}; // correct > present > absent
    state.guesses.forEach(function (guess) {
      var result = evaluateGuess(guess);
      for (var i = 0; i < 5; i++) {
        var ch = guess[i];
        var cur = keyStates[ch] || 0;
        if (result[i] > cur) keyStates[ch] = result[i];
      }
    });
    els.keyboard.querySelectorAll('.dp-key').forEach(function (btn) {
      var ch = btn.dataset.key;
      if (ch === 'ENTER' || ch === 'BACK') return;
      var st = keyStates[ch];
      btn.classList.remove('correct','present','absent');
      if (st === 2) btn.classList.add('correct');
      else if (st === 1) btn.classList.add('present');
      else if (st === 0) btn.classList.add('absent');
    });
  }

  function evaluateGuess(guess) {
    // 2 = correct (green), 1 = present/yellow, 0 = absent/gray
    var answer = state.answer;
    var result = [0,0,0,0,0];
    var answerCounts = {};

    // First pass: correct positions
    for (var i = 0; i < 5; i++) {
      if (guess[i] === answer[i]) {
        result[i] = 2;
      } else {
        answerCounts[answer[i]] = (answerCounts[answer[i]] || 0) + 1;
      }
    }
    // Second pass: present
    for (var i = 0; i < 5; i++) {
      if (result[i] === 0 && answerCounts[guess[i]] > 0) {
        result[i] = 1;
        answerCounts[guess[i]]--;
      }
    }
    return result;
  }

  function handleKey(key) {
    if (state.finished || state.animating) return;
    if (key === 'ENTER') submitGuess();
    else if (key === 'BACK') deleteLetter();
    else if (/^[A-Z]$/.test(key)) addLetter(key);
  }

  function addLetter(ch) {
    if (state.currentGuess.length >= 5) return;
    state.currentGuess += ch;
    renderBoard();
  }

  function deleteLetter() {
    if (state.currentGuess.length === 0) return;
    state.currentGuess = state.currentGuess.slice(0, -1);
    renderBoard();
  }

  function submitGuess() {
    if (state.currentGuess.length !== 5) {
      shakeRow(state.row);
      showMessage('Not enough letters');
      return;
    }
    if (!VALID_WORDS.has(state.currentGuess)) {
      shakeRow(state.row);
      showMessage('Not in word list');
      return;
    }

    state.animating = true;
    var guess = state.currentGuess;
    state.guesses.push(guess);
    state.currentGuess = '';
    state.row = state.guesses.length;

    var result = evaluateGuess(guess);
    animateReveal(result, function () {
      state.animating = false;
      if (guess === state.answer) {
        state.finished = true;
        state.won = true;
        finishGame(true);
      } else if (state.row >= 6) {
        state.finished = true;
        state.won = false;
        finishGame(false);
      } else {
        saveTodayState({ guesses: state.guesses, finished: state.finished, won: state.won });
        renderBoard();
        updateKeyboard();
      }
    });
  }

  function animateReveal(result, callback) {
    var tiles = els.board.querySelectorAll('.dp-tile[data-row="' + (state.row - 1) + '"]');
    var delay = 0;
    tiles.forEach(function (tile, i) {
      setTimeout(function () {
        tile.classList.remove('filled');
        if (result[i] === 2) tile.classList.add('correct');
        else if (result[i] === 1) tile.classList.add('present');
        else tile.classList.add('absent');
      }, delay);
      delay += 100;
    });
    setTimeout(callback, delay + 200);
  }

  function shakeRow(row) {
    var tiles = els.board.querySelectorAll('.dp-tile[data-row="' + row + '"]');
    tiles.forEach(function (tile) {
      tile.style.animation = 'dpShake .4s';
      setTimeout(() => tile.style.animation = '', 400);
    });
  }

  function showMessage(msg) {
    if (els.message) {
      els.message.textContent = msg;
      setTimeout(() => { if (els.message) els.message.textContent = ''; }, 1500);
    }
  }

  function finishGame(won) {
    var stats = loadStats();
    stats.played++;
    if (won) {
      stats.won++;
      stats.streak++;
      if (stats.streak > stats.maxStreak) stats.maxStreak = stats.streak;
      stats.guessDist[state.guesses.length - 1]++;
    } else {
      stats.streak = 0;
    }
    saveStats(stats);
    renderStats(stats);
    saveTodayState({ guesses: state.guesses, finished: true, won: won });
    dpSubmitAttempt(state.guesses, won);
    showResult(won);
  }

  function showResult(won) {
    renderBoard();
    updateKeyboard();
    if (won) {
      var msgs = ['Genius!', 'Magnificent!', 'Impressive!', 'Splendid!', 'Great!', 'Phew!'];
      els.modalTitle.textContent = msgs[state.guesses.length - 1] || 'You got it!';
      els.modalText.textContent = 'The word was ' + state.answer;
    } else {
      els.modalTitle.textContent = 'Nice try';
      els.modalText.textContent = 'The word was ' + state.answer;
    }
    // Build share emoji grid
    var shareHtml = '';
    state.guesses.forEach(function (guess) {
      var res = evaluateGuess(guess);
      res.forEach(function (r) {
        var cls = r === 2 ? 'correct' : r === 1 ? 'present' : 'absent';
        shareHtml += '<span class="dp-share-tile ' + cls + '"></span>';
      });
      shareHtml += '<br>';
    });
    els.modalShare.innerHTML = shareHtml;
    els.modalShare.style.display = 'block';
    els.modalShareBtn.style.display = 'inline-block';
    els.modal.classList.add('active');
  }

  function closeModal() {
    els.modal.classList.remove('active');
  }

  function shareResult() {
    var text = 'Daily Puzzle ' + todayKey() + ' ' + state.guesses.length + '/6\n\n';
    state.guesses.forEach(function (guess) {
      var res = evaluateGuess(guess);
      res.forEach(function (r) {
        text += r === 2 ? '🟩' : r === 1 ? '🟨' : '⬛';
      });
      text += '\n';
    });
    text += '\nlessfun.github.io';
    if (navigator.share) {
      navigator.share({ title: 'Daily Puzzle', text: text });
    } else {
      navigator.clipboard.writeText(text).then(function () {
        els.modalBtn.textContent = 'Copied!';
        setTimeout(() => { els.modalBtn.textContent = 'OK'; }, 1500);
      });
    }
  }

  // Keyboard support
  document.addEventListener('keydown', function (e) {
    if (state.finished || state.animating) return;
    if (e.key === 'Enter') submitGuess();
    else if (e.key === 'Backspace') deleteLetter();
    else if (/^[a-zA-Z]$/.test(e.key)) addLetter(e.key.toUpperCase());
  });

  // Public API
  window.DailyPuzzleUI = {
    init: initUI,
    closeModal: closeModal,
    shareResult: shareResult
  };

})();
