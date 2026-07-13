/* ═══════════════════════════════════════════════════════════════
   NoiraAI — Complete SPA Frontend
   ═══════════════════════════════════════════════════════════════ */

'use strict';

// ═══════════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════════
const State = {
    userId:         localStorage.getItem('noiraai_userId'),
    conversationId: localStorage.getItem('noiraai_convId'),
    username:       localStorage.getItem('noiraai_username'),
    email:          localStorage.getItem('noiraai_email'),
    currentPage:    'dashboard',
    msgCount:       0,
    busy:           false,
    sessionStart:   Date.now(),
    charts:         {}   // Chart.js instances keyed by canvas id
};

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════
const PHASES = ['NewUser', 'WarmUp', 'Engagement', 'Qualification', 'Retention', 'Reactivation'];

const PHASE_LABELS = {
    NewUser: 'New User', WarmUp: 'Warm Up', Engagement: 'Engagement',
    Qualification: 'Qualification', Retention: 'Retention', Reactivation: 'Reactivation'
};

const EMOTION_EMOJI = {
    Neutral:    '😊', Happy:     '😄', Excited:    '🤩', Curious:    '🤔',
    Empathetic: '🤗', Concerned: '😟', Playful:    '😜',
    Supportive: '💪', Frustrated:'😤', Sad:        '😢'
};

const SEGMENT_CLASS = {
    Whale: 'whale', HighSpender: 'high', MediumSpender: 'medium',
    LowSpender: 'low', RelationshipSeeker: 'relationship',
    CasualUser: 'casual', ImpulseBuyer: 'impulse'
};

const SEGMENT_COLORS = {
    Whale:             '#fbbf24',
    HighSpender:       '#818cf8',
    MediumSpender:     '#60a5fa',
    LowSpender:        '#34d399',
    RelationshipSeeker:'#f472b6',
    CasualUser:        '#a1a1aa',
    ImpulseBuyer:      '#f87171'
};

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════
function $(id) { return document.getElementById(id); }

function escape(str) {
    const d = document.createElement('div');
    d.appendChild(document.createTextNode(str || ''));
    return d.innerHTML.replace(/\n/g, '<br>');
}

function fmtTime(dateStr) {
    return new Date(dateStr || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtRelative(dateStr) {
    if (!dateStr) return '—';
    const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
    if (diff < 60)      return 'just now';
    if (diff < 3600)    return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400)   return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

function segmentClass(seg) {
    return SEGMENT_CLASS[seg] || 'casual';
}

function segmentLabel(seg) {
    if (!seg) return 'Casual User';
    return seg.replace(/([A-Z])/g, ' $1').trim();
}

let _toastTimer = null;
function showToast(msg, type = '', dur = 3200) {
    const t = $('toast');
    t.textContent = msg;
    t.className = `toast${type ? ' ' + type : ''}`;
    t.classList.remove('hidden');
    if (_toastTimer) clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => t.classList.add('hidden'), dur);
}

function debounce(fn, delay) {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
}

// ═══════════════════════════════════════════════════════════════
// API CLIENT
// ═══════════════════════════════════════════════════════════════
async function api(method, path, body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) opts.body = JSON.stringify(body);

    const res = await fetch(`/api${path}`, opts);

    if (res.status === 204) return null;

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
        throw new Error(data.message || data.title || `HTTP ${res.status}`);
    }
    return data;
}

async function createUser(username, email) {
    const externalId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return api('POST', '/users', {
        externalId,
        username,
        email: email || undefined,
        platform: 'web'
    });
}

async function sendMessageToApi(userId, content, conversationId) {
    return api('POST', '/conversations/message', {
        userId,
        content,
        conversationId: conversationId || undefined
    });
}

async function getProfile(userId) {
    return api('GET', `/users/${userId}/profile`);
}

async function getMemory(userId) {
    return api('GET', `/users/${userId}/memory`);
}

async function getDashboardStats() {
    return api('GET', '/admin/stats');
}

async function getUsers(page = 1, limit = 20, search = '', segment = '') {
    const params = new URLSearchParams({ page, limit });
    if (search)  params.set('search', search);
    if (segment) params.set('segment', segment);
    return api('GET', `/admin/users?${params}`);
}

async function getConversations(page = 1, limit = 20) {
    const params = new URLSearchParams({ page, limit });
    return api('GET', `/admin/conversations?${params}`);
}

async function getAnalyticsReport(from, to) {
    const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    return api('GET', `/analytics/report?${params}`);
}

async function getDailyMetrics(from, to) {
    const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    return api('GET', `/analytics/daily?${params}`);
}

// ═══════════════════════════════════════════════════════════════
// ROUTER
// ═══════════════════════════════════════════════════════════════
function navigateTo(page) {
    State.currentPage = page;

    // Update sections
    document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
    const target = $(`page-${page}`);
    if (target) target.classList.add('active');

    // Update nav items
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.page === page);
    });

    // Close sidebar on mobile
    closeMobileSidebar();

    // Trigger page-specific loading
    switch (page) {
        case 'dashboard': loadDashboard(); break;
        case 'users':     loadUsers();     break;
        case 'analytics': initAnalyticsDefaults(); break;
        case 'settings':  renderSettings(); break;
        case 'chat':      /* chat is always live */ break;
    }
}

// ═══════════════════════════════════════════════════════════════
// DASHBOARD PAGE
// ═══════════════════════════════════════════════════════════════
async function loadDashboard() {
    renderKpis(null); // show skeletons

    try {
        const [stats, convs] = await Promise.all([
            getDashboardStats(),
            getConversations(1, 8)
        ]);
        renderKpis(stats);
        renderRecentConversations(convs);
    } catch (e) {
        showToast('Failed to load dashboard: ' + e.message, 'error');
    }
}

function renderKpis(stats) {
    if (!stats) {
        // Skeleton state
        ['kpiTotalUsers', 'kpiActiveToday', 'kpiConversion', 'kpiMessages'].forEach(id => {
            const el = $(id);
            if (el) el.textContent = '—';
        });
        return;
    }

    $('kpiTotalUsers').textContent  = stats.totalUsers.toLocaleString();
    $('kpiActiveToday').textContent = stats.activeToday.toLocaleString();
    $('kpiConversion').textContent  = stats.conversionRate.toFixed(1) + '%';
    $('kpiMessages').textContent    = stats.totalMessages.toLocaleString();

    document.querySelectorAll('.kpi-card').forEach(c => c.classList.remove('skeleton'));
}

function renderRecentConversations(data) {
    const wrap = $('dashConvsTable');
    if (!wrap) return;

    if (!data || !data.items || data.items.length === 0) {
        wrap.innerHTML = '<div class="table-loading">No conversations yet</div>';
        return;
    }

    const rows = data.items.map(c => `
        <tr>
            <td><span class="table-primary">${escape(c.username)}</span></td>
            <td><span class="segment-pill casual">${escape(c.state)}</span></td>
            <td>${escape(c.communicationMode)}</td>
            <td>${c.messageCount}</td>
            <td><span class="state-badge ${c.isActive ? 'state-active' : 'state-inactive'}">${c.isActive ? 'Active' : 'Ended'}</span></td>
            <td>${fmtRelative(c.lastMessageAt)}</td>
        </tr>`).join('');

    wrap.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>User</th>
                    <th>Phase</th>
                    <th>Mode</th>
                    <th>Messages</th>
                    <th>Status</th>
                    <th>Last Activity</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>`;
}

// ═══════════════════════════════════════════════════════════════
// CHAT PAGE
// ═══════════════════════════════════════════════════════════════
function addMessage(role, content, ts) {
    const area = $('messagesArea');
    const welcome = $('welcomeState');
    if (welcome) welcome.remove();

    const isUser   = role === 'user';
    const initials = isUser ? (State.username?.[0] || 'U').toUpperCase() : 'N';

    const row = document.createElement('div');
    row.className = `msg-row ${isUser ? 'user' : 'ai'}`;
    row.innerHTML = `
        <div class="msg-av ${isUser ? 'user-av' : ''}">${initials}</div>
        <div class="msg-col">
            <div class="bubble">${escape(content)}</div>
            <div class="msg-time">${fmtTime(ts)}</div>
        </div>`;

    area.appendChild(row);
    area.scrollTop = area.scrollHeight;

    State.msgCount++;
    const badge = $('msgBadge');
    if (badge) badge.textContent = `${State.msgCount} message${State.msgCount !== 1 ? 's' : ''}`;

    const statMsgs = $('statMsgs');
    if (statMsgs) statMsgs.textContent = State.msgCount;

    const navBadge = $('chatNavBadge');
    if (navBadge) {
        navBadge.textContent = State.msgCount;
        navBadge.classList.remove('hidden');
    }
}

function showTyping(on) {
    const row = $('typingRow');
    if (!row) return;
    row.classList.toggle('hidden', !on);
    if (on) $('messagesArea').scrollTop = $('messagesArea').scrollHeight;
}

function updatePhases(currentState) {
    const track = $('phaseTrack');
    if (!track) return;
    const idx = PHASES.indexOf(currentState);
    track.innerHTML = PHASES.map((p, i) => {
        const cls = i < idx ? 'done' : i === idx ? 'active' : '';
        return `<div class="phase-item ${cls}">
            <div class="phase-dot"></div>
            <span>${PHASE_LABELS[p]}</span>
        </div>`;
    }).join('');
}

function updateSegment(segment) {
    const pill = $('segmentPill');
    if (!pill) return;
    pill.className = `segment-pill ${segmentClass(segment)}`;
    pill.textContent = segmentLabel(segment);
}

function updateInsights(res) {
    const emotion = res.emotionalTone || 'Neutral';
    const emotionEmoji = $('emotionEmoji');
    const emotionLabel = $('emotionLabel');
    if (emotionEmoji) emotionEmoji.textContent = EMOTION_EMOJI[emotion] || '😊';
    if (emotionLabel) emotionLabel.textContent = emotion;

    const buy = Math.round((res.buyProbability || 0) * 100);
    const buyMeter = $('buyMeter');
    const buyVal   = $('buyVal');
    if (buyMeter) buyMeter.style.width = buy + '%';
    if (buyVal)   buyVal.textContent   = buy + '%';

    const signalCard = $('signalCard');
    if (signalCard) signalCard.classList.toggle('hidden', !res.purchaseSignalDetected);

    const strategyText = $('strategyText');
    if (strategyText && res.nextActionRecommendation)
        strategyText.textContent = res.nextActionRecommendation;

    if (res.conversationState) updatePhases(res.conversationState);

    const opps = res.upsellOpportunities || [];
    const oppList = $('oppList');
    if (oppList) {
        oppList.innerHTML = opps.length
            ? opps.map(o => `<div class="opp-item">${escape(o)}</div>`).join('')
            : '<div class="opp-empty">No opportunities yet</div>';
    }
}

function updateMemoryUI(data) {
    if (!data) return;

    const all = [
        ...(data.interests     || []).map(m => ({ ...m, mtype: 'interest' })),
        ...(data.preferences   || []).map(m => ({ ...m, mtype: 'preference' })),
        ...(data.shortTermMemories || []).slice(0, 4),
        ...(data.longTermMemories  || []).slice(0, 3),
    ];

    const total = (data.interests?.length || 0) +
                  (data.preferences?.length || 0) +
                  (data.shortTermMemories?.length || 0) +
                  (data.longTermMemories?.length || 0);

    const memBadge = $('memBadge');
    if (memBadge) memBadge.textContent = total;

    const memChips = $('memChips');
    if (!memChips) return;

    if (!all.length) {
        memChips.innerHTML = '<div class="mem-empty">No memories yet</div>';
        return;
    }

    memChips.innerHTML = all.slice(0, 14).map(m => {
        const val = (m.value || '').slice(0, 28);
        const cls = m.mtype || m.memoryType?.toLowerCase() || '';
        return `<div class="mem-chip ${cls}" title="${escape(m.value || '')}">${escape(val)}</div>`;
    }).join('');
}

function updateProfileUI(profile) {
    if (!profile) return;

    const eng = Math.round((profile.engagementScore || 0) * 100);
    const engMeter = $('engMeter');
    const engVal   = $('engVal');
    if (engMeter) engMeter.style.width = eng + '%';
    if (engVal)   engVal.textContent   = eng + '%';

    const loy = Math.round((profile.loyaltyScore || 0) * 100);
    const loyaltyMeter = $('loyaltyMeter');
    const loyaltyVal   = $('loyaltyVal');
    if (loyaltyMeter) loyaltyMeter.style.width = loy + '%';
    if (loyaltyVal)   loyaltyVal.textContent   = loy + '%';

    const statSpent = $('statSpent');
    if (statSpent) statSpent.textContent = '$' + (profile.averageOrderValue || 0).toFixed(0);

    const statSessions = $('statSessions');
    if (statSessions) statSessions.textContent = profile.sessionsThisMonth || 0;
}

async function loadMemory() {
    if (!State.userId) return;
    try {
        const data = await getMemory(State.userId);
        updateMemoryUI(data);
    } catch { /* silent */ }
}

async function loadProfile() {
    if (!State.userId) return;
    try {
        const data = await getProfile(State.userId);
        updateProfileUI(data);
    } catch { /* silent */ }
}

async function sendMessage() {
    const input = $('msgInput');
    const text  = input.value.trim();
    if (!text || State.busy) return;

    input.value = '';
    input.style.height = 'auto';
    updateCharCount();
    updateSendBtn();
    State.busy = true;

    addMessage('user', text);
    showTyping(true);

    try {
        const res = await sendMessageToApi(State.userId, text, State.conversationId);

        State.conversationId = res.conversationId;
        localStorage.setItem('noiraai_convId', res.conversationId);

        showTyping(false);
        addMessage('ai', res.response, res.timestamp);
        updateInsights(res);

        loadMemory();
    } catch (e) {
        showTyping(false);
        addMessage('ai', `Connection error: ${e.message}. Please try again.`);
        showToast(e.message, 'error');
    } finally {
        State.busy = false;
        updateSendBtn();
        input.focus();
    }
}

function updateCharCount() {
    const input  = $('msgInput');
    const charEl = $('charCount');
    if (!input || !charEl) return;
    charEl.textContent = `${input.value.length} / 4000`;
    updateSendBtn();
}

function updateSendBtn() {
    const btn   = $('sendBtn');
    const input = $('msgInput');
    if (btn && input) btn.disabled = !input.value.trim() || State.busy;
}

async function resetConversation() {
    // Tell server to close old conversation and create a fresh one
    if (State.userId) {
        try {
            const res = await api('POST', `/conversations/new?userId=${State.userId}`);
            State.conversationId = res.conversationId;
            localStorage.setItem('noiraai_convId', res.conversationId);
        } catch (e) {
            // If API fails, just clear local state — server will create new on next message
            State.conversationId = null;
            localStorage.removeItem('noiraai_convId');
        }
    } else {
        State.conversationId = null;
        localStorage.removeItem('noiraai_convId');
    }

    State.msgCount = 0;

    const area = $('messagesArea');
    if (area) {
        area.innerHTML = `
            <div class="welcome-state" id="welcomeState">
                <div class="welcome-av">N</div>
                <div class="welcome-text">
                    <strong>Hi there! I'm Noira 👋</strong>
                    <span>Type something to start our conversation</span>
                </div>
            </div>`;
    }

    const msgBadge = $('msgBadge');
    if (msgBadge) msgBadge.textContent = '0 messages';

    const statMsgs = $('statMsgs');
    if (statMsgs) statMsgs.textContent = '0';

    const navBadge = $('chatNavBadge');
    if (navBadge) navBadge.classList.add('hidden');

    const signalCard = $('signalCard');
    if (signalCard) signalCard.classList.add('hidden');

    const oppList = $('oppList');
    if (oppList) oppList.innerHTML = '<div class="opp-empty">Send messages to discover</div>';

    const strategyText = $('strategyText');
    if (strategyText) strategyText.textContent = 'Waiting for conversation…';

    const buyMeter = $('buyMeter');
    const buyVal   = $('buyVal');
    if (buyMeter) buyMeter.style.width = '0%';
    if (buyVal)   buyVal.textContent   = '0%';
}

// ═══════════════════════════════════════════════════════════════
// USERS / CRM PAGE
// ═══════════════════════════════════════════════════════════════
let _usersPage   = 1;
let _usersSearch = '';
let _usersSegment= '';

async function loadUsers(page, search, segment) {
    if (page    !== undefined) _usersPage    = page;
    if (search  !== undefined) _usersSearch  = search;
    if (segment !== undefined) _usersSegment = segment;

    const wrap = $('usersTable');
    if (!wrap) return;
    wrap.innerHTML = '<div class="table-loading">Loading users…</div>';

    try {
        const data = await getUsers(_usersPage, 20, _usersSearch, _usersSegment);
        renderUsersTable(data);
        renderUsersPagination(data);
    } catch (e) {
        wrap.innerHTML = `<div class="table-loading" style="color:#f87171">Failed to load users: ${escape(e.message)}</div>`;
    }
}

function renderUsersTable(data) {
    const wrap = $('usersTable');
    if (!wrap) return;

    if (!data || !data.items || data.items.length === 0) {
        wrap.innerHTML = '<div class="table-loading">No users found</div>';
        return;
    }

    const rows = data.items.map(u => `
        <tr>
            <td>
                <span class="table-primary">${escape(u.username)}</span>
            </td>
            <td>${escape(u.email || '—')}</td>
            <td><span class="segment-pill ${segmentClass(u.segment)}">${segmentLabel(u.segment)}</span></td>
            <td><span class="state-badge state-active" style="text-transform:none">${escape(u.conversationState)}</span></td>
            <td>${u.totalInteractions.toLocaleString()}</td>
            <td>$${u.totalSpent.toFixed(2)}</td>
            <td>${Math.round(u.engagementScore * 100)}%</td>
            <td>${fmtRelative(u.lastActiveAt)}</td>
            <td>
                <button class="tbl-action" onclick="openUserChat('${u.id}', '${escape(u.username)}')">Chat</button>
            </td>
        </tr>`).join('');

    wrap.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Username</th>
                    <th>Email</th>
                    <th>Segment</th>
                    <th>State</th>
                    <th>Interactions</th>
                    <th>Spent</th>
                    <th>Engagement</th>
                    <th>Last Active</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>`;
}

function renderUsersPagination(data) {
    const wrap = $('usersPagination');
    if (!wrap || !data) return;

    const { totalCount, page, limit, totalPages } = data;
    const start = Math.min((page - 1) * limit + 1, totalCount);
    const end   = Math.min(page * limit, totalCount);

    let btnHtml = `<span>${start}–${end} of ${totalCount.toLocaleString()}</span>`;
    btnHtml += `<div class="pagination-btns">`;
    btnHtml += `<button class="page-btn" onclick="loadUsers(${page - 1})" ${page <= 1 ? 'disabled' : ''}>← Prev</button>`;

    const maxPages = 5;
    let startP = Math.max(1, page - Math.floor(maxPages / 2));
    let endP   = Math.min(totalPages, startP + maxPages - 1);
    if (endP - startP < maxPages - 1) startP = Math.max(1, endP - maxPages + 1);

    for (let i = startP; i <= endP; i++) {
        btnHtml += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="loadUsers(${i})">${i}</button>`;
    }

    btnHtml += `<button class="page-btn" onclick="loadUsers(${page + 1})" ${page >= totalPages ? 'disabled' : ''}>Next →</button>`;
    btnHtml += `</div>`;

    wrap.innerHTML = btnHtml;
}

function openUserChat(userId, username) {
    // Switch to chat page and pre-set the chat context
    State.userId   = userId;
    State.username = username;
    localStorage.setItem('noiraai_userId',   userId);
    localStorage.setItem('noiraai_username', username);

    updateChatUserUI();
    resetConversation();
    navigateTo('chat');
    showToast(`Switched to ${username}'s conversation`, 'success');
    loadProfile();
    loadMemory();
}

// ═══════════════════════════════════════════════════════════════
// ANALYTICS PAGE
// ═══════════════════════════════════════════════════════════════
function initAnalyticsDefaults() {
    const toInput   = $('analyticsTo');
    const fromInput = $('analyticsFrom');
    if (!toInput || !fromInput) return;

    const to   = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 30);

    toInput.value   = to.toISOString().split('T')[0];
    fromInput.value = from.toISOString().split('T')[0];

    loadAnalytics(from, to);
}

async function loadAnalytics(from, to) {
    const analyticsTable = $('analyticsTable');
    if (analyticsTable) analyticsTable.innerHTML = '<div class="table-loading">Loading…</div>';

    try {
        const [report, daily] = await Promise.all([
            getAnalyticsReport(from, to).catch(() => null),
            getDailyMetrics(from, to).catch(() => [])
        ]);

        if (report) renderAnalyticsCharts(report);
        renderAnalyticsTable(daily || []);
    } catch (e) {
        if (analyticsTable) {
            analyticsTable.innerHTML = `<div class="table-loading" style="color:#f87171">Failed to load: ${escape(e.message)}</div>`;
        }
    }
}

function renderAnalyticsCharts(data) {
    // ── Daily Active Users line chart ──
    const dauDates = (data.dailyMetrics || []).map(d => fmtDate(d.date));
    const dauVals  = (data.dailyMetrics || []).map(d => d.activeUsers);
    buildOrUpdateChart('dauChart', 'line', dauDates, [{
        label:           'Active Users',
        data:            dauVals,
        borderColor:     '#6366f1',
        backgroundColor: 'rgba(99,102,241,0.1)',
        tension:         0.4,
        fill:            true,
        pointRadius:     3,
        pointHoverRadius:5
    }]);

    // ── Messages per day bar chart ──
    const msgDates = (data.dailyMetrics || []).map(d => fmtDate(d.date));
    const msgVals  = (data.dailyMetrics || []).map(d => d.messages);
    buildOrUpdateChart('msgChart', 'bar', msgDates, [{
        label:           'Messages',
        data:            msgVals,
        backgroundColor: 'rgba(236,72,153,0.5)',
        borderColor:     '#ec4899',
        borderWidth:     1,
        borderRadius:    4
    }]);

    // ── Segment doughnut ──
    const breakdown = data.segmentBreakdown || {};
    const segKeys   = Object.keys(breakdown);
    const segVals   = segKeys.map(k => breakdown[k]);
    const segColors = segKeys.map(k => SEGMENT_COLORS[k] || '#6366f1');
    const segLabels = segKeys.map(segmentLabel);

    buildOrUpdateChart('segmentChart', 'doughnut', segLabels, [{
        data:            segVals,
        backgroundColor: segColors,
        borderColor:     '#18181b',
        borderWidth:     2,
        hoverOffset:     4
    }]);
}

function buildOrUpdateChart(canvasId, type, labels, datasets) {
    const canvas = $(canvasId);
    if (!canvas) return;

    if (State.charts[canvasId]) {
        State.charts[canvasId].destroy();
    }

    const isDoughnut = type === 'doughnut';

    State.charts[canvasId] = new Chart(canvas, {
        type,
        data: { labels, datasets },
        options: {
            responsive:          true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: isDoughnut,
                    position: 'right',
                    labels: {
                        color:     '#a1a1aa',
                        font:      { size: 11 },
                        boxWidth:  12,
                        padding:   10
                    }
                },
                tooltip: {
                    backgroundColor: '#27272a',
                    titleColor:      '#fafafa',
                    bodyColor:       '#a1a1aa',
                    borderColor:     '#3f3f46',
                    borderWidth:     1,
                    cornerRadius:    8,
                    padding:         10
                }
            },
            scales: isDoughnut ? {} : {
                x: {
                    grid:   { color: 'rgba(255,255,255,0.04)' },
                    ticks:  { color: '#71717a', font: { size: 11 }, maxTicksLimit: 8 }
                },
                y: {
                    grid:   { color: 'rgba(255,255,255,0.04)' },
                    ticks:  { color: '#71717a', font: { size: 11 } },
                    beginAtZero: true
                }
            }
        }
    });
}

function renderAnalyticsTable(dailyMetrics) {
    const wrap = $('analyticsTable');
    if (!wrap) return;

    if (!dailyMetrics || dailyMetrics.length === 0) {
        wrap.innerHTML = '<div class="table-loading">No data for selected period</div>';
        return;
    }

    const rows = dailyMetrics.map(d => `
        <tr>
            <td class="table-primary">${fmtDate(d.date)}</td>
            <td>${d.activeUsers}</td>
            <td>${d.newUsers}</td>
            <td>${d.messages.toLocaleString()}</td>
            <td>${d.conversations}</td>
            <td>${(d.conversionRate * 100).toFixed(1)}%</td>
            <td>${(d.engagementScore * 100).toFixed(1)}%</td>
        </tr>`).join('');

    wrap.innerHTML = `
        <table class="data-table analytics-table">
            <thead>
                <tr>
                    <th>Date</th>
                    <th>Active Users</th>
                    <th>New Users</th>
                    <th>Messages</th>
                    <th>Conversations</th>
                    <th>Conversion</th>
                    <th>Engagement</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>`;
}

// ═══════════════════════════════════════════════════════════════
// SETTINGS PAGE
// ═══════════════════════════════════════════════════════════════
function renderSettings() {
    const avatar   = $('settingsAvatar');
    const uname    = $('settingsUsername');
    const email    = $('settingsEmail');
    const userId   = $('settingsUserId');
    const sessStart= $('settingsSessionStart');
    const nameInp  = $('settingsNameInput');

    if (avatar)    avatar.textContent   = (State.username?.[0] || 'U').toUpperCase();
    if (uname)     uname.textContent    = State.username || '—';
    if (email)     email.textContent    = State.email    || 'No email set';
    if (userId)    userId.textContent   = State.userId   ? State.userId.slice(0, 8) + '…' : '—';
    if (sessStart) sessStart.textContent= new Date(State.sessionStart).toLocaleString();
    if (nameInp)   nameInp.value        = State.username || '';
}

async function saveProfileSettings() {
    const nameInp = $('settingsNameInput');
    const commPref= $('settingsCommPref');
    const newName = nameInp ? nameInp.value.trim() : State.username;

    if (!newName) {
        showToast('Name cannot be empty', 'error');
        return;
    }

    try {
        if (State.userId) {
            await api('PATCH', `/users/${State.userId}/profile`, {
                userId: State.userId,
                preferredCommunicationMode: commPref ? commPref.value : undefined
            });
        }

        State.username = newName;
        localStorage.setItem('noiraai_username', newName);

        updateGlobalUsernameUI();
        renderSettings();
        showToast('Settings saved', 'success');
    } catch (e) {
        showToast('Failed to save: ' + e.message, 'error');
    }
}

// ═══════════════════════════════════════════════════════════════
// GLOBAL UI HELPERS
// ═══════════════════════════════════════════════════════════════
function updateChatUserUI() {
    const initial = (State.username?.[0] || 'U').toUpperCase();

    const chatAvatar = $('chatUserAvatar');
    if (chatAvatar) chatAvatar.textContent = initial;

    const chatUsername = $('chatUsername');
    if (chatUsername) chatUsername.textContent = State.username || 'You';
}

function updateGlobalUsernameUI() {
    const initial = (State.username?.[0] || 'U').toUpperCase();

    const sidebarAvatar  = $('sidebarAvatar');
    const sidebarUsername= $('sidebarUsername');
    const topbarAvatar   = $('topbarAvatar');

    if (sidebarAvatar)   sidebarAvatar.textContent   = initial;
    if (sidebarUsername) sidebarUsername.textContent = State.username || 'User';
    if (topbarAvatar)    topbarAvatar.textContent    = initial;

    updateChatUserUI();
}

// ═══════════════════════════════════════════════════════════════
// MOBILE SIDEBAR
// ═══════════════════════════════════════════════════════════════
function openMobileSidebar() {
    const sidebar  = $('sidebar');
    const overlay  = $('sidebarOverlay');
    if (sidebar)  sidebar.classList.add('open');
    if (overlay)  overlay.classList.remove('hidden');
}

function closeMobileSidebar() {
    const sidebar  = $('sidebar');
    const overlay  = $('sidebarOverlay');
    if (sidebar)  sidebar.classList.remove('open');
    if (overlay)  overlay.classList.add('hidden');
}

// ═══════════════════════════════════════════════════════════════
// SETUP & AUTH
// ═══════════════════════════════════════════════════════════════
async function handleSetup() {
    const username = $('usernameInput').value.trim();
    const email    = $('emailInput').value.trim();

    if (!username) {
        $('setupError').textContent = 'Please enter your name';
        $('setupError').classList.remove('hidden');
        return;
    }

    const btn = $('startBtn');
    btn.disabled = true;
    btn.textContent = 'Setting up…';
    $('setupError').classList.add('hidden');

    try {
        const user = await createUser(username, email);
        State.userId   = user.id;
        State.username = username;
        State.email    = email;

        localStorage.setItem('noiraai_userId',   user.id);
        localStorage.setItem('noiraai_username', username);
        if (email) localStorage.setItem('noiraai_email', email);

        initApp();
    } catch (e) {
        $('setupError').textContent = `Could not connect: ${e.message}`;
        $('setupError').classList.remove('hidden');
        btn.disabled = false;
        btn.innerHTML = 'Get Started <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
    }
}

function initApp() {
    $('setupModal').classList.add('hidden');
    $('app').classList.remove('hidden');

    updateGlobalUsernameUI();
    updatePhases('NewUser');
    loadProfile();
    loadMemory();
    navigateTo('dashboard');
}

function signOut() {
    localStorage.clear();
    location.reload();
}

// ═══════════════════════════════════════════════════════════════
// BOOTSTRAP
// ═══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {

    // ── Session restore ──────────────────────────────────────
    if (State.userId && State.username) {
        initApp();
    }

    // ── Setup form ────────────────────────────────────────────
    const startBtn      = $('startBtn');
    const usernameInput = $('usernameInput');
    if (startBtn)      startBtn.addEventListener('click', handleSetup);
    if (usernameInput) usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') handleSetup(); });

    // ── Nav items ─────────────────────────────────────────────
    document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
        btn.addEventListener('click', () => navigateTo(btn.dataset.page));
    });

    // ── btn-link elements that do navigation ──────────────────
    document.querySelectorAll('[data-page]').forEach(el => {
        if (!el.classList.contains('nav-item')) {
            el.addEventListener('click', () => navigateTo(el.dataset.page));
        }
    });

    // ── Sign out buttons ──────────────────────────────────────
    const navSignoutBtn      = $('navSignoutBtn');
    const settingsSignOutBtn = $('settingsSignOutBtn');
    if (navSignoutBtn)      navSignoutBtn.addEventListener('click', signOut);
    if (settingsSignOutBtn) settingsSignOutBtn.addEventListener('click', signOut);

    // ── Dashboard refresh ─────────────────────────────────────
    const dashRefreshBtn = $('dashRefreshBtn');
    if (dashRefreshBtn) dashRefreshBtn.addEventListener('click', loadDashboard);

    // ── Chat — send message ────────────────────────────────────
    const sendBtn = $('sendBtn');
    const msgInput= $('msgInput');

    if (sendBtn)  sendBtn.addEventListener('click', sendMessage);

    if (msgInput) {
        msgInput.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });

        msgInput.addEventListener('input', () => {
            msgInput.style.height = 'auto';
            msgInput.style.height = Math.min(msgInput.scrollHeight, 120) + 'px';
            updateCharCount();
        });
    }

    // ── Chat — new conversation ────────────────────────────────
    const newConvoBtn = $('newConvoBtn');
    if (newConvoBtn) {
        newConvoBtn.addEventListener('click', () => {
            resetConversation();
            showToast('New conversation started', 'success');
        });
    }

    // ── Users — search & filter ────────────────────────────────
    const userSearch     = $('userSearch');
    const segmentFilter  = $('segmentFilter');

    const debouncedSearch = debounce((val) => loadUsers(1, val, _usersSegment), 400);

    if (userSearch) {
        userSearch.addEventListener('input', () => {
            debouncedSearch(userSearch.value.trim());
        });
    }

    if (segmentFilter) {
        segmentFilter.addEventListener('change', () => {
            loadUsers(1, _usersSearch, segmentFilter.value);
        });
    }

    // ── Analytics — run button ────────────────────────────────
    const analyticsRunBtn = $('analyticsRunBtn');
    if (analyticsRunBtn) {
        analyticsRunBtn.addEventListener('click', () => {
            const fromVal = $('analyticsFrom').value;
            const toVal   = $('analyticsTo').value;
            if (!fromVal || !toVal) { showToast('Select a date range', 'error'); return; }
            loadAnalytics(new Date(fromVal), new Date(toVal + 'T23:59:59'));
        });
    }

    // ── Settings — save ───────────────────────────────────────
    const saveProfileBtn = $('saveProfileBtn');
    if (saveProfileBtn) saveProfileBtn.addEventListener('click', saveProfileSettings);

    // ── Mobile hamburger ──────────────────────────────────────
    const hamburgerBtn   = $('hamburgerBtn');
    const sidebarOverlay = $('sidebarOverlay');
    if (hamburgerBtn)   hamburgerBtn.addEventListener('click', openMobileSidebar);
    if (sidebarOverlay) sidebarOverlay.addEventListener('click', closeMobileSidebar);

    // ── Periodic background refresh ───────────────────────────
    setInterval(() => {
        if (State.userId && State.currentPage === 'chat') {
            loadProfile();
            loadMemory();
        }
    }, 60_000);

    setInterval(() => {
        if (State.userId && State.currentPage === 'dashboard') {
            loadDashboard();
        }
    }, 120_000);
});
