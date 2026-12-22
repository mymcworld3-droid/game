window.socket = io();
const socket = window.socket;
window.UI = {
    gameWindow: document.getElementById('game-window'),
    gameContent: document.getElementById('game-content'),
    leaveGameBtn: document.getElementById('leave-game-btn'),
    customAlertModal: document.getElementById('custom-alert-modal'),
    customAlertMessage: document.getElementById('custom-alert-message'),
    customAlertBtn: document.getElementById('custom-alert-btn')
};
const {gameWindow, gameContent, leaveGameBtn, customAlertModal, customAlertMessage, customAlertBtn} = window.UI;
const loginScreen = document.getElementById('login-screen');
const lobbyScreen = document.getElementById('lobby-screen');
const welcomeText = document.getElementById('welcome-text');
const playerListUl = document.getElementById('player-list-ul');
const profileContainer = document.getElementById('profile-container');
const expDisplay = document.getElementById('exp-display');
const connectionStatus = document.getElementById('connection-status');
const gameName = document.getElementById('active-game-name');
const gameListContainer = document.getElementById('dynamic-game-list');
const scripts = new Map();
const gamesById = new Map();
let gamePending = false;
let requestId = 0;
let lastGameTrigger = null;
let authType = 'guest';
const cardsArtwork = new Set(['dotsandboxes', 'gomoku', 'hexgomoku', 'tictactoe']);

function shortName(name) { return String(name).replace(/\s*\([^)]*\)\s*$/, ''); }
function setWaiting(title, detail) {
    const wrap = document.createElement('div');
    wrap.className = 'waiting-panel';
    wrap.setAttribute('role', 'status');
    const spinner = document.createElement('div'); spinner.className = 'waiting-spinner'; spinner.setAttribute('aria-hidden', 'true');
    const h = document.createElement('h3'); h.textContent = title;
    const p = document.createElement('p'); p.textContent = detail;
    wrap.append(spinner, h, p); gameContent.replaceChildren(wrap);
}
function openGame(id, title, detail) {
    if (gamePending || gameWindow.style.display === 'flex') return false;
    gamePending = true; lastGameTrigger = document.activeElement;
    gameName.textContent = gamesById.has(id) ? shortName(gamesById.get(id).name) : '對戰';
    gameWindow.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    lobbyScreen.inert = true;
    setWaiting(title, detail);
    leaveGameBtn.focus();
    return true;
}
function ensureGameScript(game) {
    if (!game) return Promise.reject(new Error('找不到遊戲'));
    if (!scripts.has(game.script)) {
        const promise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = game.script;
            script.onload = resolve;
            script.onerror = () => { script.remove(); scripts.delete(game.script); reject(new Error('遊戲載入失敗')); };
            document.body.appendChild(script);
        });
        scripts.set(game.script, promise);
    }
    return scripts.get(game.script);
}
function closeGame(emitLeave = true) {
    gamePending = false;
    requestId++;
    gameWindow.style.display = 'none';
    gameContent.replaceChildren();
    document.body.style.overflow = '';
    lobbyScreen.inert = false;
    if (emitLeave && socket.connected) socket.emit('leave_game');
    window.dispatchEvent(new Event('game_left'));
    if (lastGameTrigger && document.contains(lastGameTrigger)) lastGameTrigger.focus();
    lastGameTrigger = null;
}
async function startGame(id, event, payload, trigger) {
    if (!socket.connected) return alert('連線尚未建立，請稍後再試。');
    if (!openGame(id, '連線中…', '正在準備棋局')) return;
    lastGameTrigger = trigger || lastGameTrigger;
    const token = ++requestId;
    try {
        await ensureGameScript(gamesById.get(id));
        // 玩家可能在載入完成前已返回大廳。
        if (token === requestId && gamePending && gameWindow.style.display === 'flex') socket.emit(event, payload);
    } catch (error) {
        if (token === requestId && gameWindow.style.display === 'flex') { closeGame(false); alert(error.message); }
    }
}
socket.on('init_games', games => {
    gamesById.clear();
    gameListContainer.replaceChildren();
    for (const game of games) {
        gamesById.set(game.id, game);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'game-card'; card.id = 'btn-' + game.id;
        const art = document.createElement('span');
        art.className = 'game-art' + (cardsArtwork.has(game.id) ? ' game-art--' + game.id : '');
        art.setAttribute('aria-hidden', 'true');
        const copy = document.createElement('span'); copy.className = 'game-card-copy';
        const heading = document.createElement('span'); heading.className = 'game-card-title'; heading.textContent = shortName(game.name);
        const desc = document.createElement('span'); desc.className = 'game-card-desc'; desc.textContent = game.desc;
        const action = document.createElement('span'); action.className = 'card-action';
        const actionText = document.createElement('span'); actionText.textContent = '開始配對';
        const arrow = document.createElement('span'); arrow.className = 'card-arrow'; arrow.textContent = '→'; arrow.setAttribute('aria-hidden', 'true');
        action.append(actionText, arrow); copy.append(heading, desc, action); card.append(art, copy);
        card.addEventListener('click', () => startGame(game.id, 'join_game', game.id, card));
        gameListContainer.appendChild(card);
        // 預載模組；重連或重建卡片時不重複載入。
        ensureGameScript(game).catch(() => {});
    }
    document.getElementById('game-count').textContent = games.length + ' 款遊戲';
});
socket.on('waiting_for_opponent', () => {
    if (gameWindow.style.display === 'flex') setWaiting('等待對手加入…', '另一位玩家加入後將自動開始。');
});
socket.on('game_start', data => {
    if (!gamePending || gameWindow.style.display !== 'flex') return;
    gamePending = false;
    if (gamesById.has(data.game)) gameName.textContent = shortName(gamesById.get(data.game).name);
});
socket.on('spectate_start', data => {
    gamePending = false;
    if (gamesById.has(data.game)) gameName.textContent = shortName(gamesById.get(data.game).name);
});
leaveGameBtn.addEventListener('click', () => closeGame());
customAlertBtn.addEventListener('click', () => {
    customAlertModal.style.display = 'none';
    gameWindow.inert = false;
    closeGame(false);
});
socket.on('game_error', message => {
    if (gameWindow.style.display !== 'flex' || !gamePending) return;
    customAlertMessage.textContent = String(message);
    customAlertModal.style.display = 'flex';
    gameWindow.inert = true;
    customAlertBtn.focus();
});
socket.on('player_disconnected', () => {
    customAlertMessage.textContent = '對手已離開遊戲或斷線！';
    customAlertModal.style.display = 'flex';
    gameWindow.inert = true;
    customAlertBtn.focus();
});

const tabs = { guest: document.getElementById('tab-guest'), login: document.getElementById('tab-login'), register: document.getElementById('tab-register') };
const forms = { guest: document.getElementById('form-guest'), login: document.getElementById('form-login'), register: document.getElementById('form-register') };
function switchAuthTab(type) {
    authType = type;
    for (const key of Object.keys(tabs)) {
        const active = key === type;
        tabs[key].classList.toggle('active', active);
        tabs[key].setAttribute('aria-pressed', String(active));
        forms[key].classList.toggle('active', active);
    }
}
for (const key of Object.keys(tabs)) tabs[key].onclick = () => switchAuthTab(key);
function requireConnection() { if (!socket.connected) { alert('連線尚未建立，請稍後再試。'); return false; } return true; }
document.getElementById('btn-guest-login').onclick = () => { if (requireConnection()) socket.emit('auth_guest'); };
forms.register.addEventListener('submit', e => {
    e.preventDefault();
    const account = document.getElementById('reg-account').value.trim();
    const password = document.getElementById('reg-password').value.trim();
    const nickname = document.getElementById('reg-nickname').value.trim();
    if (!account || !password || !nickname) return alert('請填寫完整資訊！');
    if (requireConnection()) socket.emit('auth_register', { account, password, nickname });
});
forms.login.addEventListener('submit', e => {
    e.preventDefault();
    const account = document.getElementById('login-account').value.trim();
    const password = document.getElementById('login-password').value.trim();
    if (!account || !password) return alert('請輸入帳號密碼！');
    if (requireConnection()) socket.emit('auth_login', { account, password });
});
socket.on('register_result', res => {
    if (res.success) { alert('註冊成功！請登入。'); switchAuthTab('login'); }
    else alert('註冊失敗：' + res.msg);
});
socket.on('login_result', res => alert('登入失敗：' + res.msg));
socket.on('login_success', userData => {
    loginScreen.style.display = 'none';
    lobbyScreen.style.display = 'block';
    welcomeText.textContent = '歡迎，' + userData.username;
    profileContainer.style.display = userData.isGuest ? 'none' : 'flex';
    expDisplay.textContent = 'EXP: ' + userData.exp;
});
socket.on('update_profile', userData => {
    welcomeText.textContent = '歡迎，' + userData.username;
    expDisplay.textContent = 'EXP: ' + userData.exp;
});
document.getElementById('btn-change-name').onclick = () => {
    const newName = prompt('請輸入新的遊戲暱稱：');
    if (newName && newName.trim() && requireConnection()) socket.emit('change_name', newName.trim());
};
socket.on('connect', () => {
    connectionStatus.classList.add('connected'); connectionStatus.textContent = '已連線';
});
socket.on('disconnect', () => {
    connectionStatus.classList.remove('connected'); connectionStatus.textContent = '連線中斷，正在重連…';
    customAlertModal.style.display = 'none'; gameWindow.inert = false;
    closeGame(false);
    lobbyScreen.style.display = 'none'; loginScreen.style.display = 'grid'; switchAuthTab(authType);
});
const statusLabels = {playing:'遊戲中', spectating:'觀戰中', waiting:'等待對手', idle:'閒置中'};
socket.on('update_player_list', players => {
    playerListUl.replaceChildren();
    const entries = Object.entries(players);
    document.getElementById('online-count').textContent = entries.length + ' 人';
    document.getElementById('player-empty').hidden = entries.length > 0;
    for (const [id, player] of entries) {
        const li = document.createElement('li');
        const info = document.createElement('span'); info.className = 'player-info';
        const name = document.createElement('span'); name.textContent = player.username + (id === socket.id ? '（你）' : '');
        const status = document.createElement('small'); status.className = 'status-' + (statusLabels[player.status] ? player.status : 'idle');
        status.textContent = statusLabels[player.status] || statusLabels.idle;
        if (gamesById.has(player.game) && player.status !== 'idle') status.textContent += ' · ' + shortName(gamesById.get(player.game).name);
        info.append(name, status); li.appendChild(info);
        if (id !== socket.id && (player.status === 'playing' || player.status === 'waiting')) {
            const b = document.createElement('button'); b.className = 'spectate-btn' + (player.status === 'waiting' ? ' join-btn' : '');
            b.textContent = player.status === 'waiting' ? '加入' : '觀戰';
            b.onclick = () => startGame(player.game, player.status === 'waiting' ? 'join_specific' : 'spectate', id, b);
            li.append(b);
        }
        playerListUl.append(li);
    }
});
