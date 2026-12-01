:root {
  --bg-dark: #14161a;
  --bg-sidebar: #181b20;
  --bg-card-dark: #20242c;
  --border-dark: #2d323d;
  --bg-canvas: #f3f4f6;
  --bg-surface: #ffffff;
  --bg-subtle: #f8fafc;
  --border: #e5e7eb;
  --border-strong: #d1d5db;
  --text: #111827;
  --text-muted: #6b7280;
  --text-light: #f9fafb;
  --text-dark-muted: #9ca3af;
  --accent: #facc15;
  --accent-hover: #eab308;
  --accent-deep: #b45309;
  --accent-soft: #fef9c3;
  --accent-border: #fde047;
  --green: #16a34a;
  --green-soft: #dcfce7;
  --green-text: #166534;
  --red: #dc2626;
  --red-soft: #fee2e2;
  --red-text: #991b1b;
  --blue: #2563eb;
  --blue-soft: #dbeafe;
  --blue-text: #1e40af;
  --wa: #25d366;
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 4px 14px rgba(15, 23, 42, 0.08);
  --shadow-lg: 0 18px 40px rgba(15, 23, 42, 0.18);
  --radius: 12px;
  --radius-sm: 8px;
  --topbar-h: 64px;
  --sidebar-w: 236px;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  min-height: 100%;
  font-family: "Inter", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif;
  color: var(--text);
  background: var(--bg-canvas);
  -webkit-font-smoothing: antialiased;
}

.hidden {
  display: none !important;
}

button,
input,
select,
textarea {
  font-family: inherit;
}

/* ===== AUTH SCREEN ===== */
.auth-screen {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: radial-gradient(circle at top right, #232730 0%, #14161a 55%, #0d0f12 100%);
}

.auth-card {
  width: 100%;
  max-width: 440px;
  background: var(--bg-surface);
  border-radius: 16px;
  padding: 32px 28px;
  box-shadow: var(--shadow-lg);
  border-top: 4px solid var(--accent);
}

.auth-brand {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 22px;
}

.brand-icon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: rgba(250, 204, 21, 0.14);
  border: 1px solid rgba(250, 204, 21, 0.38);
  color: var(--accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.brand-icon-dark {
  background: var(--bg-dark);
  border-color: var(--bg-dark);
}

.auth-brand h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.auth-brand p {
  margin: 2px 0 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--accent-deep);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.auth-subtitle {
  margin: 0 0 18px;
  font-size: 14px;
  color: var(--text-muted);
  line-height: 1.45;
}

.auth-footer-links {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  flex-wrap: wrap;
}

.text-btn {
  background: none;
  border: none;
  padding: 4px 0;
  color: var(--accent-deep);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.text-btn:hover {
  text-decoration: underline;
}

.text-btn:focus-visible,
.link-action:focus-visible {
  outline: 2px solid var(--accent-hover);
  outline-offset: 2px;
  border-radius: 4px;
}

.auth-alert {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  margin-bottom: 14px;
  line-height: 1.4;
}

.auth-alert.error {
  background: var(--red-soft);
  color: var(--red-text);
  border: 1px solid #fecaca;
}

.auth-alert.success {
  background: var(--green-soft);
  color: var(--green-text);
  border: 1px solid #bbf7d0;
}

.auth-alert.info {
  background: var(--accent-soft);
  color: #78350f;
  border: 1px solid var(--accent-border);
}

/* ===== APP SHELL ===== */
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  height: var(--topbar-h);
  background: var(--bg-dark);
  color: var(--text-light);
  border-bottom: 1px solid var(--border-dark);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  gap: 16px;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.mobile-menu-btn {
  display: none;
  background: var(--bg-card-dark);
  border: 1px solid var(--border-dark);
  color: var(--text-light);
  width: 38px;
  height: 38px;
  border-radius: 8px;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.topbar-brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.topbar-title-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  white-space: nowrap;
}

.topbar-title-row strong {
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.topbar-title-row span {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-dark-muted);
  letter-spacing: 0.04em;
}

.topbar-sub {
  font-size: 11px;
  font-weight: 800;
  color: var(--accent);
  letter-spacing: 0.08em;
}

.topbar-center {
  display: flex;
  align-items: center;
}

.month-picker-box {
  background: var(--bg-card-dark);
  border: 1px solid var(--border-dark);
  border-radius: 10px;
  padding: 6px 12px;
  display: flex;
  flex-direction: column;
  min-width: 196px;
}

.month-picker-label {
  font-size: 10px;
  color: var(--text-dark-muted);
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 2px;
}

.month-picker-input {
  background: transparent;
  border: none;
  color: var(--text-light);
  font-size: 13px;
  font-weight: 700;
  outline: none;
  cursor: pointer;
  padding: 0;
  color-scheme: dark;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.user-pill {
  background: transparent;
  border: 1px solid transparent;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 10px;
  transition: background 0.15s, border-color 0.15s;
}

.user-pill:hover {
  background: var(--bg-card-dark);
  border-color: var(--border-dark);
}

.user-avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #2f3542;
  color: var(--accent);
  font-weight: 800;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(250, 204, 21, 0.35);
}

.user-meta {
  display: flex;
  flex-direction: column;
  text-align: left;
}

.user-meta strong {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-light);
  line-height: 1.2;
}

.user-meta span {
  font-size: 11px;
  color: var(--text-dark-muted);
}

.icon-logout-btn {
  background: transparent;
  border: 1px solid var(--border-dark);
  color: var(--text-dark-muted);
  width: 36px;
  height: 36px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.icon-logout-btn:hover {
  color: var(--text-light);
  background: var(--bg-card-dark);
  border-color: #4b5563;
}

/* ===== BODY + SIDEBAR ===== */
.shell-body {
  display: flex;
  flex: 1;
  min-height: calc(100vh - var(--topbar-h));
}

.sidebar-backdrop {
  position: fixed;
  inset: var(--topbar-h) 0 0 0;
  background: rgba(15, 23, 42, 0.5);
  z-index: 45;
}

.sidebar {
  width: var(--sidebar-w);
  background: var(--bg-sidebar);
  color: var(--text-light);
  border-right: 1px solid var(--border-dark);
  padding: 20px 14px;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.sidebar-brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 6px 8px 22px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  margin-bottom: 18px;
}

.sidebar-brand .brand-icon {
  margin-bottom: 10px;
}

.sidebar-brand strong {
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.sidebar-brand span {
  font-size: 11px;
  font-weight: 800;
  color: var(--accent);
  letter-spacing: 0.12em;
  margin-top: 3px;
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.nav-item {
  width: 100%;
  background: transparent;
  border: none;
  color: #d1d5db;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 14px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
}

.nav-item:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #ffffff;
}

.nav-item.active {
  background: var(--accent);
  color: #111827;
  font-weight: 700;
  box-shadow: 0 2px 10px rgba(250, 204, 21, 0.25);
}

.sidebar-footer {
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 11px;
  color: var(--text-dark-muted);
  line-height: 1.5;
}

.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
  background: var(--green);
}

.status-dot.warn {
  background: var(--accent);
}

.status-dot.err {
  background: var(--red);
}

.main-content {
  flex: 1;
  padding: 26px 32px 48px;
  max-width: 1320px;
  width: 100%;
  margin: 0 auto;
}

/* ===== PAGE HEADERS ===== */
.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.page-eyebrow {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  text-transform: uppercase;
  margin-bottom: 4px;
}

.page-title {
  margin: 0;
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text);
}

.page-sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--text-muted);
}

.page-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

/* ===== BUTTONS ===== */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--accent);
  color: #111827;
  border-color: var(--accent);
}

.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
}

.btn-secondary {
  background: var(--bg-surface);
  color: var(--text);
  border-color: var(--border-strong);
}

.btn-secondary:hover:not(:disabled) {
  background: var(--bg-subtle);
}

.btn-dark {
  background: var(--bg-dark);
  color: var(--text-light);
}

.btn-dark:hover:not(:disabled) {
  background: #232730;
}

.btn-wa {
  background: var(--wa);
  color: #ffffff;
}

.btn-wa:hover:not(:disabled) {
  filter: brightness(0.95);
}

.btn-danger {
  background: var(--red-soft);
  color: var(--red-text);
  border-color: #fecaca;
}

.btn-danger:hover:not(:disabled) {
  background: #fecaca;
}

.btn-sm {
  padding: 7px 12px;
  font-size: 12px;
  border-radius: 8px;
}

.link-action {
  background: none;
  border: none;
  padding: 2px 4px;
  color: var(--accent-deep);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.link-action:hover {
  text-decoration: underline;
}

.link-action.danger {
  color: var(--red-text);
}

/* ===== CARDS & FILTERS ===== */
.card {
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
  padding: 20px;
  margin-bottom: 18px;
}

.filter-bar {
  background: #eef0f4;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px 16px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  gap: 12px;
  align-items: end;
  margin-bottom: 18px;
}

.filter-bar.two-col {
  grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field-label {
  font-size: 12px;
  font-weight: 700;
  color: #374151;
}

.req-star {
  color: var(--red);
  margin-left: 2px;
}

.input,
.select,
.textarea {
  width: 100%;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text);
  font-size: 14px;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.input:focus,
.select:focus,
.textarea:focus {
  outline: none;
  border-color: var(--accent-hover);
  box-shadow: 0 0 0 3px rgba(250, 204, 21, 0.28);
}

.input[readonly],
.select:disabled {
  background: #f1f5f9;
  color: #475569;
  cursor: default;
}

.textarea {
  min-height: 90px;
  resize: vertical;
}

.search-box {
  position: relative;
  margin-bottom: 14px;
}

.search-box svg {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
  pointer-events: none;
}

.search-box .input {
  padding-left: 38px;
}

/* ===== KPI CARDS ===== */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 18px;
}

.kpi-card {
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-top: 3px solid var(--accent);
  border-radius: var(--radius);
  padding: 18px;
  box-shadow: var(--shadow-sm);
}

.kpi-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.kpi-head span {
  font-size: 12.5px;
  font-weight: 700;
  color: #4b5563;
}

.kpi-value {
  font-size: 32px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.1;
  color: var(--text);
  margin-bottom: 6px;
}

.kpi-foot {
  font-size: 11.5px;
  color: var(--text-muted);
}

/* ===== DASHBOARD CHART & PARTICIPATION ===== */
.dash-split {
  display: grid;
  grid-template-columns: 1.7fr 1fr;
  gap: 18px;
  margin-bottom: 18px;
}

.card-accent-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.card-accent-left {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.accent-bar {
  width: 3px;
  height: 20px;
  border-radius: 99px;
  background: var(--accent-hover);
  margin-top: 2px;
  flex-shrink: 0;
}

.card-accent-left h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}

.card-accent-left p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.pill-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  color: #374151;
}

.pill-badge.green {
  background: var(--green-soft);
  border-color: #bbf7d0;
  color: var(--green-text);
}

.pill-badge.amber {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: #92400e;
}

.pill-badge.red {
  background: var(--red-soft);
  border-color: #fecaca;
  color: var(--red-text);
}

.chart-wrap {
  position: relative;
  height: 210px;
  display: flex;
  align-items: flex-end;
  gap: 4px;
  padding: 20px 8px 26px 36px;
  border-bottom: 1px solid var(--border);
}

.chart-yaxis {
  position: absolute;
  left: 0;
  top: 12px;
  bottom: 24px;
  width: 32px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font-size: 10.5px;
  color: var(--text-muted);
  text-align: right;
  padding-right: 4px;
}

.chart-bar-col {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  position: relative;
  min-width: 6px;
}

.chart-bar {
  width: 100%;
  max-width: 20px;
  background: var(--accent-hover);
  border-radius: 4px 4px 0 0;
  min-height: 2px;
  transition: height 0.25s ease, background 0.15s;
}

.chart-bar.zero {
  background: #e5e7eb;
  height: 2px !important;
}

.chart-bar-col:hover .chart-bar:not(.zero) {
  background: var(--accent-hover);
}

.chart-xlabel {
  position: absolute;
  bottom: -22px;
  font-size: 10px;
  color: var(--text-muted);
}

.chart-tooltip {
  display: none;
  position: absolute;
  bottom: calc(100% + 4px);
  left: 50%;
  transform: translateX(-50%);
  background: var(--bg-dark);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 6px;
  white-space: nowrap;
  z-index: 10;
  pointer-events: none;
}

.chart-bar-col:hover .chart-tooltip {
  display: block;
}

.stat-list {
  display: flex;
  flex-direction: column;
}

.stat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13.5px;
}

.stat-row:last-of-type {
  border-bottom: none;
}

.stat-row span {
  color: #4b5563;
}

.stat-row strong {
  font-size: 16px;
  font-weight: 800;
  color: var(--text);
}

.stat-note {
  margin-top: 10px;
  font-size: 11.5px;
  color: var(--text-muted);
  line-height: 1.45;
}

/* ===== TABLES ===== */
.table-wrap {
  width: 100%;
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.data-table th {
  text-align: left;
  background: var(--bg-subtle);
  color: #4b5563;
  font-size: 12px;
  font-weight: 700;
  padding: 11px 14px;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.data-table td {
  padding: 13px 14px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.data-table tbody tr:hover {
  background: #fafafa;
}

.cell-main {
  font-weight: 700;
  color: var(--text);
}

.cell-sub {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-top: 2px;
}

.act-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 8px;
  vertical-align: middle;
}

/* ===== RESUMO GERAL ACTIVITY CARDS ===== */
.activity-cards-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.activity-acc-card {
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent-hover);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}

.activity-acc-head {
  width: 100%;
  background: transparent;
  border: none;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  text-align: left;
}

.activity-acc-head:hover {
  background: #fafafa;
}

.activity-acc-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14.5px;
  font-weight: 800;
  color: var(--text);
}

.activity-acc-meta {
  font-size: 12.5px;
  color: var(--text-muted);
  font-weight: 600;
}

.activity-acc-body {
  padding: 0 20px 18px;
  border-top: 1px solid var(--border);
}

.ind-section-title {
  font-size: 14px;
  font-weight: 800;
  color: var(--text);
  margin: 16px 0 8px;
}

.ind-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
  gap: 16px;
}

.ind-row:last-child {
  border-bottom: none;
}

.ind-row span {
  color: #374151;
}

.ind-row strong {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

/* ===== NOVO LANCAMENTO ===== */
.identity-banner {
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  border-radius: 12px;
  padding: 14px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.identity-banner-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.identity-shield {
  width: 36px;
  height: 36px;
  border-radius: 9px;
  background: rgba(234, 179, 8, 0.22);
  color: var(--accent-deep);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.identity-banner strong {
  display: block;
  font-size: 14.5px;
  font-weight: 800;
}

.identity-banner span {
  font-size: 12px;
  color: #78350f;
}

.step-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.step-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent-deep);
  font-size: 12px;
  font-weight: 800;
}

.step-title-wrap h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
}

.form-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.form-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.form-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.form-section-box {
  border: 1px solid var(--border);
  border-radius: 12px;
  margin-top: 14px;
  overflow: hidden;
}

.form-section-head {
  width: 100%;
  background: var(--bg-subtle);
  border: none;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  font-size: 14px;
  font-weight: 800;
  color: var(--text);
}

.form-section-grid {
  padding: 14px 16px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.metric-item {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: #fff;
}

.metric-item.locked {
  background: #f8fafc;
  color: var(--text-muted);
  opacity: 0.85;
}

.metric-item-label {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
}

.metric-item-sub {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}

.metric-num-input {
  width: 96px;
  text-align: right;
  font-weight: 700;
  flex-shrink: 0;
}

.bo-row {
  display: grid;
  grid-template-columns: 1fr 1fr 1.2fr 1fr auto;
  gap: 10px;
  align-items: end;
  padding: 10px;
  border: 1px dashed var(--border-strong);
  border-radius: 10px;
  margin-bottom: 10px;
  background: var(--bg-subtle);
}

.submit-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

/* ===== MODALS ===== */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.56);
  backdrop-filter: blur(2px);
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}

.modal-card {
  width: 100%;
  max-width: 520px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--bg-surface);
  border-radius: 16px;
  padding: 24px;
  box-shadow: var(--shadow-lg);
}

.modal-card.wide {
  max-width: 780px;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.modal-head h3 {
  margin: 0;
  font-size: 19px;
  font-weight: 800;
}

.modal-head p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--text-muted);
}

.modal-close {
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 6px;
}

.modal-close:hover {
  color: var(--text);
}

.modal-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  flex-wrap: wrap;
  margin-top: 18px;
}

/* ===== TOAST ===== */
.toast {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 120;
  background: var(--bg-dark);
  color: #ffffff;
  border: 1px solid var(--border-dark);
  border-left: 4px solid var(--accent);
  padding: 12px 16px;
  border-radius: 10px;
  font-size: 13.5px;
  font-weight: 600;
  box-shadow: var(--shadow-lg);
  max-width: 380px;
}

/* ===== CHECKBOX / MISC ===== */
.checkbox-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #374151;
  font-weight: 600;
  cursor: pointer;
  margin-bottom: 12px;
}

.empty-state {
  text-align: center;
  padding: 36px 16px;
  color: var(--text-muted);
  font-size: 14px;
}

.pre-whatsapp {
  background: #f8fafc;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  max-height: 220px;
  overflow-y: auto;
}

/* ===== RESPONSIVE ===== */
@media (max-width: 1080px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .dash-split {
    grid-template-columns: 1fr;
  }
  .form-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .form-section-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 820px) {
  .mobile-menu-btn {
    display: inline-flex;
  }
  .topbar-title-row span {
    display: none;
  }
  .sidebar {
    position: fixed;
    top: var(--topbar-h);
    left: 0;
    bottom: 0;
    z-index: 50;
    transform: translateX(-100%);
    transition: transform 0.2s ease;
  }
  .sidebar.open {
    transform: translateX(0);
  }
  .main-content {
    padding: 18px 14px 40px;
  }
  .filter-bar,
  .filter-bar.two-col {
    grid-template-columns: 1fr;
  }
  .bo-row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .kpi-grid,
  .form-grid-4,
  .form-grid-3,
  .form-grid-2 {
    grid-template-columns: 1fr;
  }
  .month-picker-box {
    min-width: 146px;
    padding: 4px 8px;
  }
  .user-meta {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
}
