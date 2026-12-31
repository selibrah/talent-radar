(() => {
	"use strict";

	const PROD_API_BASE =
		"https://talent-radar-api.elibrahimi-soufiane.workers.dev";
	const STORAGE_KEY = "tr_partner_key_v1";
	const LANG_KEY = "tr_drop_lang_v1";

	const isLocalHost = ["127.0.0.1", "localhost"].includes(
		window.location.hostname,
	);
	const API_BASE = isLocalHost
		? window.__TR_API_BASE ||
			`${window.location.protocol}//${window.location.hostname}:8788`
		: PROD_API_BASE;

	let partnerKey = "";
	let currentState = null;
	let activeTab = "replies";
	let selectedLang = "auto";
	let toastTimer = null;

	const $ = (id) => document.getElementById(id);

	function captureKeyFromUrl() {
		const url = new URL(window.location.href);
		const k = (url.searchParams.get("k") || "").trim();
		if (k) {
			try {
				localStorage.setItem(STORAGE_KEY, k);
			} catch (_) {}
			url.searchParams.delete("k");
			const clean =
				url.pathname +
				(url.searchParams.toString() ? `?${url.searchParams.toString()}` : "") +
				url.hash;
			window.history.replaceState({}, "", clean);
			return k;
		}
		try {
			return (localStorage.getItem(STORAGE_KEY) || "").trim();
		} catch (_) {
			return "";
		}
	}

	function extractKeyFromInput(raw) {
		const s = String(raw || "").trim();
		if (!s) return "";
		if (s.includes("?k=") || s.includes("&k=")) {
			try {
				const u = new URL(s);
				return (u.searchParams.get("k") || "").trim();
			} catch (_) {}
		}
		return s;
	}

	function showToast(message, tone = "dark") {
		const el = $("toast");
		el.textContent = message;
		el.className =
			"toast" +
			(tone === "emerald" ? " is-emerald" : tone === "rose" ? " is-rose" : "");
		el.hidden = false;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			el.hidden = true;
		}, 2600);
	}

	function escapeHtml(value) {
		return String(value == null ? "" : value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#39;");
	}

	function safeHref(raw) {
		if (!raw) return "";
		try {
			const u = new URL(String(raw));
			if (u.protocol === "https:" || u.protocol === "http:")
				return u.toString();
		} catch (_) {}
		return "";
	}

	function timeAgo(iso) {
		if (!iso) return "waiting sync";
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return "live";
		const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
		if (diffSec < 45) return "just now";
		if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
		if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
		return `${Math.floor(diffSec / 86400)}d ago`;
	}

	function fmtNum(n) {
		const num = Number(n);
		if (!Number.isFinite(num)) return "0";
		return num.toLocaleString("en-US");
	}

	function showLock(message = "") {
		$("app-view").hidden = true;
		$("lock-view").hidden = false;
		const err = $("lock-error");
		if (message) {
			err.textContent = message;
			err.hidden = false;
		} else {
			err.hidden = true;
		}
	}

	function showApp() {
		$("lock-view").hidden = true;
		$("app-view").hidden = false;
	}

	async function apiFetch(path, options = {}) {
		const res = await fetch(`${API_BASE}${path}`, {
			...options,
			headers: {
				"Content-Type": "application/json",
				"X-Partner-Key": partnerKey,
				...(options.headers || {}),
			},
			cache: "no-store",
		});
		let json = {};
		try {
			json = await res.json();
		} catch (_) {}
		if (!res.ok) {
			const err = new Error(json.error || `http_${res.status}`);
			err.status = res.status;
			throw err;
		}
		return json;
	}

	function updateSyncHeader(state) {
		const ts = state.last_sync_at_utc || state.updated_at_utc;
		const label = ts ? `Synced ${timeAgo(ts)}` : "Live portal";
		$("sync-label").textContent = label;
		const ageMin = ts ? (Date.now() - new Date(ts).getTime()) / 60000 : 999;
		$("sync-dot").classList.toggle("is-stale", ageMin > 120);
	}

	function renderHero(state) {
		const sprint = state.sprint || {};
		const kpis = state.kpis || {};
		const accepted = Number(sprint.accepted) || 0;
		const target = Number(sprint.target) > 0 ? Number(sprint.target) : 300;
		const projected =
			Number(sprint.projected_usd) ||
			accepted * (Number(sprint.cash_per_creator_usd) || 10);
		const pct = Math.min(100, (accepted / target) * 100);

		$("sprint-accepted").textContent = fmtNum(accepted);
		$("sprint-target").textContent = `/ ${fmtNum(target)} accepted`;
		$("sprint-projected").textContent = `$${fmtNum(projected)}`;
		$("sprint-track").setAttribute("aria-valuemax", String(target));
		$("sprint-track").setAttribute("aria-valuenow", String(accepted));
		$("sprint-fill").style.width = `${pct.toFixed(1)}%`;

		const totalSent = Number(kpis.total_sent) || 0;
		const emailSent = Number(kpis.email_sent) || 0;
		const dmSent = Number(kpis.dm_sent) || 0;
		const repliesCount =
			Number(kpis.replies_count) ||
			(Array.isArray(state.replies) ? state.replies.length : 0);
		const replyRate = Number(kpis.reply_rate_pct) || 0;
		const delivRate = Number(kpis.delivery_rate_pct) || 0;
		const nextReady = Number(kpis.next_wave_ready) || 0;
		const waveStatus = kpis.wave3_status || "Queued";

		$("kpi-sent").textContent = fmtNum(totalSent);
		$("kpi-sent-sub").textContent =
			`${fmtNum(emailSent)} email · ${fmtNum(dmSent)} DM`;
		$("kpi-replies").textContent = fmtNum(repliesCount);
		$("kpi-replies-sub").textContent = `${replyRate.toFixed(1)}% rate`;
		$("kpi-next").textContent = fmtNum(nextReady);
		$("kpi-next-sub").textContent = waveStatus;

		$("strip-delivery").textContent = `${delivRate.toFixed(1)}%`;
		$("strip-reply").textContent = `${replyRate.toFixed(1)}%`;
		$("strip-channels").textContent = dmSent > 0 ? "Email · IG" : "Email";

		const pendingCount = (
			Array.isArray(state.replies) ? state.replies : []
		).filter((r) => !r.decision || r.decision === "pending").length;
		const badgeReplies = $("badge-replies");
		badgeReplies.textContent = String(pendingCount);
		badgeReplies.hidden = pendingCount === 0;

		const dropsCount = Array.isArray(state.suggestions)
			? state.suggestions.length
			: 0;
		const badgeDrops = $("badge-drops");
		badgeDrops.textContent = String(dropsCount);
		badgeDrops.hidden = dropsCount === 0;
	}

	function renderReplies(state) {
		const container = $("replies-list");
		const replies = Array.isArray(state.replies) ? [...state.replies] : [];
		if (!replies.length) {
			container.innerHTML = `<div class="empty-card"><strong>No replies waiting</strong>New creator replies appear here automatically after each sweep.</div>`;
			return;
		}

		const order = { pending: 0, accepted: 1, passed: 2 };
		replies.sort((a, b) => {
			const oa = order[a.decision || "pending"] ?? 0;
			const ob = order[b.decision || "pending"] ?? 0;
			if (oa !== ob) return oa - ob;
			return String(b.received_at_utc || "").localeCompare(
				String(a.received_at_utc || ""),
			);
		});

		container.innerHTML = replies
			.map((r) => {
				const decision = r.decision || "pending";
				const channelLabel =
					String(r.channel || "email").toLowerCase() === "ig_dm"
						? "IG DM"
						: "Email";
				const langLabel = String(r.language || "EN").toUpperCase();
				const profileHref = safeHref(r.profile_url);
				const videoHref = safeHref(r.best_video_url);
				const subParts = [];
				if (r.display_name) subParts.push(r.display_name);
				if (r.platform)
					subParts.push(
						{
							youtube: "YouTube",
							yt: "YouTube",
							instagram: "Instagram",
							ig: "Instagram",
							tiktok: "TikTok",
							vimeo: "Vimeo",
							x: "X",
							twitter: "X",
						}[String(r.platform).toLowerCase()] ||
							String(r.platform).charAt(0).toUpperCase() +
								String(r.platform).slice(1),
					);
				if (r.followers) subParts.push(`${fmtNum(r.followers)} followers`);

				const statusBadge =
					decision === "accepted"
						? '<span class="pill pill-emerald">Accepted</span>'
						: decision === "passed"
							? '<span class="pill pill-rose">Passed</span>'
							: `<span class="pill pill-cobalt">${escapeHtml(channelLabel)}</span>`;

				const acceptClass =
					decision === "accepted"
						? "thumb-btn thumb-accept is-selected"
						: "thumb-btn thumb-accept is-idle";
				const passClass =
					decision === "passed"
						? "thumb-btn thumb-pass is-selected"
						: "thumb-btn thumb-pass";

				return `
        <article class="reply-card ${decision === "accepted" ? "is-accepted" : decision === "passed" ? "is-passed" : ""}" data-reply-id="${escapeHtml(r.reply_id)}">
          <div class="card-top">
            <div class="creator-id">
              <h3 class="creator-handle">${escapeHtml(r.handle || "Creator")}</h3>
              <p class="creator-sub">${escapeHtml(subParts.join(" · ") || "Creator reply")}</p>
            </div>
            <div class="pill-row">
              ${statusBadge}
              <span class="pill pill-neutral">${escapeHtml(langLabel)}</span>
            </div>
          </div>
          <p class="reply-excerpt">${escapeHtml(r.reply_excerpt || "Replied via outreach thread.")}</p>
          <div class="link-row">
            ${profileHref ? `<a class="quick-link" href="${escapeHtml(profileHref)}" target="_blank" rel="noopener noreferrer">Open profile</a>` : ""}
            ${videoHref ? `<a class="quick-link" href="${escapeHtml(videoHref)}" target="_blank" rel="noopener noreferrer">Open video</a>` : ""}
            <span class="reply-time tabular">${escapeHtml(timeAgo(r.received_at_utc))}</span>
          </div>
          <div class="decision-row">
            <button class="${acceptClass}" type="button" data-action="triage" data-reply-id="${escapeHtml(r.reply_id)}" data-decision="${decision === "accepted" ? "pending" : "accepted"}">
              ${decision === "accepted" ? "Accepted ✓" : "Accept"}
            </button>
            <button class="${passClass}" type="button" data-action="triage" data-reply-id="${escapeHtml(r.reply_id)}" data-decision="${decision === "passed" ? "pending" : "passed"}">
              ${decision === "passed" ? "Passed" : "Pass"}
            </button>
          </div>
        </article>
      `;
			})
			.join("");
	}

	function statusStepIndex(status) {
		const map = {
			Queued: 1,
			Contacting: 2,
			Sent: 3,
			Replied: 4,
			Accepted: 5,
			Passed: 4,
		};
		return map[status] || 1;
	}

	function statusPillClass(status) {
		if (status === "Accepted") return "pill-emerald";
		if (status === "Replied") return "pill-cobalt";
		if (status === "Sent" || status === "Contacting") return "pill-amber";
		if (status === "Passed") return "pill-rose";
		return "pill-neutral";
	}

	function renderDrops(state) {
		const container = $("drops-list");
		const drops = Array.isArray(state.suggestions) ? state.suggestions : [];
		if (!drops.length) {
			container.innerHTML = `<div class="empty-card"><strong>No creator drops yet</strong>Paste any IG, YouTube, TikTok, Vimeo, or X link in the bottom bar to queue it for scouting.</div>`;
			return;
		}

		container.innerHTML = drops
			.map((s) => {
				const status = s.status || "Queued";
				const step = statusStepIndex(status);
				const href = safeHref(s.url);
				const langText =
					s.language && s.language !== "auto"
						? s.language.toUpperCase()
						: "Auto";
				const bars = [1, 2, 3, 4, 5]
					.map((i) => {
						if (i > step) return '<span class="step-bar"></span>';
						return `<span class="step-bar ${status === "Accepted" ? "is-accepted" : "is-done"}"></span>`;
					})
					.join("");
				const displayHandle = s.handle_guess || s.platform || "Link";

				return `
        <article class="drop-card">
          <div class="drop-top">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span class="pill pill-cobalt">${escapeHtml(s.platform || "Web")}</span>
              <span class="drop-handle">${escapeHtml(displayHandle)}</span>
            </div>
            <span class="pill ${statusPillClass(status)}">${escapeHtml(status)}</span>
          </div>
          ${href ? `<a class="drop-url" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.url)}</a>` : ""}
          ${s.note ? `<p class="drop-note">${escapeHtml(s.note)}</p>` : ""}
          <div class="pipeline-steps" aria-label="Pipeline stage ${escapeHtml(status)}">${bars}</div>
          <div class="drop-meta">
            <span>Language: ${escapeHtml(langText)}</span>
            <span class="tabular">${escapeHtml(timeAgo(s.created_at_utc))}</span>
          </div>
        </article>
      `;
			})
			.join("");
	}

	function renderPerformance(state) {
		const channels = Array.isArray(state.channel_split)
			? state.channel_split
			: [];
		const maxCh = Math.max(1, ...channels.map((c) => Number(c.sent) || 0));
		$("channel-split-list").innerHTML = channels.length
			? channels
					.map((c) => {
						const sent = Number(c.sent) || 0;
						const pct = Math.min(100, (sent / maxCh) * 100);
						const cls =
							c.color_key === "emerald"
								? "is-emerald"
								: c.color_key === "amber"
									? "is-amber"
									: "";
						const meta = `${fmtNum(sent)} sent · ${fmtNum(c.delivered ?? sent)} delivered · ${fmtNum(c.replies || 0)} replies`;
						return `
          <div class="metric-row">
            <div class="metric-labels">
              <span class="metric-name">${escapeHtml(c.label || "Channel")}</span>
              <span class="metric-val tabular">${escapeHtml(meta)}</span>
            </div>
            <div class="metric-bar-bg"><div class="metric-bar-fill ${cls}" style="width:${pct.toFixed(1)}%"></div></div>
          </div>
        `;
					})
					.join("")
			: '<p class="drop-note">No channel metrics synced yet.</p>';

		const funnel = Array.isArray(state.funnel) ? state.funnel : [];
		const maxF = Math.max(1, ...funnel.map((f) => Number(f.count) || 0));
		$("funnel-list").innerHTML = funnel.length
			? funnel
					.map((f, idx) => {
						const cnt = Number(f.count) || 0;
						const pct = Math.min(100, (cnt / maxF) * 100);
						const cls = idx >= funnel.length - 1 ? "is-emerald" : "";
						return `
          <div class="metric-row">
            <div class="metric-labels">
              <span class="metric-name">${escapeHtml(f.stage || "")}</span>
              <span class="metric-val tabular">${fmtNum(cnt)}${f.detail ? ` · ${escapeHtml(f.detail)}` : ""}</span>
            </div>
            <div class="metric-bar-bg"><div class="metric-bar-fill ${cls}" style="width:${pct.toFixed(1)}%"></div></div>
          </div>
        `;
					})
					.join("")
			: '<p class="drop-note">No funnel data synced yet.</p>';

		const kpis = state.kpis || {};
		$("next-wave-card").innerHTML = `
      <div class="next-wave-left">
        <span class="next-wave-num tabular">${fmtNum(kpis.next_wave_ready || 0)}</span>
        <span class="next-wave-sub tabular">${fmtNum(kpis.next_wave_email || 0)} email · ${fmtNum(kpis.next_wave_dm || 0)} IG DM</span>
      </div>
      <span class="pill pill-amber">${escapeHtml(kpis.wave3_status || "Queued")}</span>
    `;

		const acts = Array.isArray(state.activity) ? state.activity : [];
		$("activity-list").innerHTML = acts.length
			? acts
					.slice(0, 18)
					.map(
						(a) => `
          <div class="activity-item">
            <span class="activity-text">${escapeHtml(a.summary || a.handle || "Update")}</span>
            <span class="activity-time tabular">${escapeHtml(timeAgo(a.ts_utc))}</span>
          </div>
        `,
					)
					.join("")
			: '<p class="drop-note">No recent activity logged.</p>';
	}

	function renderAll() {
		if (!currentState) return;
		updateSyncHeader(currentState);
		renderHero(currentState);
		renderReplies(currentState);
		renderDrops(currentState);
		renderPerformance(currentState);
	}

	function switchTab(tab) {
		activeTab = tab;
		document.querySelectorAll(".segment-btn").forEach((btn) => {
			const active = btn.dataset.tab === tab;
			btn.classList.toggle("is-active", active);
			btn.setAttribute("aria-selected", active ? "true" : "false");
		});
		["replies", "drops", "performance"].forEach((name) => {
			$(`panel-${name}`).hidden = name !== tab;
		});
	}

	async function loadLiveState({ silent = false } = {}) {
		if (!partnerKey) {
			showLock();
			return false;
		}
		const btn = $("refresh-btn");
		if (!silent) btn.classList.add("is-spinning");
		try {
			const data = await apiFetch("/api/state", { method: "GET" });
			currentState = data.state;
			showApp();
			renderAll();
			return true;
		} catch (err) {
			if (err.status === 401) {
				try {
					localStorage.removeItem(STORAGE_KEY);
				} catch (_) {}
				partnerKey = "";
				showLock(
					"Access link invalid or expired. Please paste your current invite link.",
				);
			} else {
				showToast("Could not refresh right now", "rose");
			}
			return false;
		} finally {
			btn.classList.remove("is-spinning");
		}
	}

	async function handleTriage(replyId, decision) {
		if (!currentState || !Array.isArray(currentState.replies)) return;
		const reply = currentState.replies.find((r) => r.reply_id === replyId);
		if (!reply) return;

		// Optimistic update + rollback snapshot
		const snapshot = JSON.parse(JSON.stringify(currentState));
		reply.decision = decision;
		reply.decided_at_utc =
			decision === "pending" ? null : new Date().toISOString();
		const accepted = currentState.replies.filter(
			(r) => r.decision === "accepted",
		).length;
		const cashPer = Number(currentState.sprint?.cash_per_creator_usd) || 10;
		currentState.sprint.accepted = accepted;
		currentState.sprint.projected_usd = accepted * cashPer;
		renderAll();

		try {
			const res = await apiFetch("/api/triage", {
				method: "POST",
				body: JSON.stringify({ reply_id: replyId, decision }),
			});
			if (res.sprint) currentState.sprint = res.sprint;
			if (res.reply) {
				const idx = currentState.replies.findIndex(
					(r) => r.reply_id === replyId,
				);
				if (idx >= 0) currentState.replies[idx] = res.reply;
			}
			renderAll();
			if (decision === "accepted")
				showToast(`Accepted ${reply.handle}`, "emerald");
			else if (decision === "passed")
				showToast(`Passed ${reply.handle}`, "dark");
			else showToast(`Moved ${reply.handle} to review`, "dark");
		} catch (err) {
			currentState = snapshot;
			renderAll();
			if (err.status === 401) {
				showLock("Access link required.");
			} else {
				showToast("Save failed — reverted", "rose");
			}
		}
	}

	async function submitDrop(rawUrl) {
		const clean = String(rawUrl || "").trim();
		if (!clean) {
			showToast("Paste a creator link first", "rose");
			return;
		}
		const btn = $("drop-btn");
		btn.disabled = true;
		try {
			const res = await apiFetch("/api/suggest", {
				method: "POST",
				body: JSON.stringify({ url: clean, language: selectedLang }),
			});
			$("drop-input").value = "";
			if (!Array.isArray(currentState.suggestions))
				currentState.suggestions = [];
			if (!res.duplicate && res.suggestion) {
				currentState.suggestions.unshift(res.suggestion);
				renderAll();
				switchTab("drops");
				showToast(
					`Queued ${res.suggestion.handle_guess || res.suggestion.platform}`,
					"emerald",
				);
			} else if (res.duplicate && res.suggestion) {
				switchTab("drops");
				showToast(
					`Already queued (${res.suggestion.handle_guess || res.suggestion.platform})`,
					"dark",
				);
			}
		} catch (err) {
			if (err.status === 400) {
				showToast("Please paste a valid creator URL", "rose");
			} else if (err.status === 401) {
				showLock("Access link required.");
			} else {
				showToast("Could not drop link right now", "rose");
			}
		} finally {
			btn.disabled = false;
		}
	}

	function bindEvents() {
		$("unlock-form").addEventListener("submit", async (e) => {
			e.preventDefault();
			const extracted = extractKeyFromInput($("unlock-input").value);
			if (!extracted) {
				showLock("Paste your invite link or key first.");
				return;
			}
			partnerKey = extracted;
			try {
				localStorage.setItem(STORAGE_KEY, partnerKey);
			} catch (_) {}
			const ok = await loadLiveState();
			if (ok) $("unlock-input").value = "";
		});

		$("refresh-btn").addEventListener("click", () => loadLiveState());

		document.querySelectorAll(".segment-btn").forEach((btn) => {
			btn.addEventListener("click", () => switchTab(btn.dataset.tab));
		});

		$("replies-list").addEventListener("click", (e) => {
			const target = e.target.closest('button[data-action="triage"]');
			if (!target) return;
			handleTriage(target.dataset.replyId, target.dataset.decision);
		});

		document.querySelectorAll(".lang-chip").forEach((chip) => {
			chip.addEventListener("click", () => {
				selectedLang = chip.dataset.lang || "auto";
				try {
					localStorage.setItem(LANG_KEY, selectedLang);
				} catch (_) {}
				document
					.querySelectorAll(".lang-chip")
					.forEach((c) => c.classList.toggle("is-selected", c === chip));
			});
		});

		$("drop-form").addEventListener("submit", async (e) => {
			e.preventDefault();
			const input = $("drop-input");
			let value = input.value.trim();
			if (!value && navigator.clipboard && navigator.clipboard.readText) {
				try {
					const clip = ((await navigator.clipboard.readText()) || "").trim();
					if (
						/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}\//i.test(clip) ||
						/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}$/i.test(clip)
					) {
						value = clip;
						input.value = clip;
					}
				} catch (_) {
					input.focus();
					showToast("Tap input and paste your link", "dark");
					return;
				}
			}
			if (!value) {
				input.focus();
				showToast("Paste a creator or reel link", "dark");
				return;
			}
			await submitDrop(value);
		});
	}

	function init() {
		try {
			const savedLang = localStorage.getItem(LANG_KEY);
			if (savedLang) {
				selectedLang = savedLang;
				document
					.querySelectorAll(".lang-chip")
					.forEach((c) =>
						c.classList.toggle("is-selected", c.dataset.lang === selectedLang),
					);
			}
		} catch (_) {}

		bindEvents();
		partnerKey = captureKeyFromUrl();
		if (!partnerKey) {
			showLock();
			return;
		}
		loadLiveState();
	}

	init();
})();
