'use client';

import { useState, useEffect, useCallback } from 'react';

// ─── Types ────────────────────────────────────────────────────────
interface Lead {
  Name: string;
  Company: string;
  Role: string;
  Email: string;
  Subject: string;
  'Email Body': string;
  Status: string;
}

interface Stats {
  total: number;
  pending: number;
  completed: number;
  failed: number;
}

interface JobResult {
  timestamp: string;
  total: number;
  pending: number;
  sent: number;
  failed: number;
  errors: string[];
}

interface Toast {
  id: number;
  type: 'success' | 'error' | 'info';
  msg: string;
}

// ─── Helpers ──────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toLowerCase().trim();
  return (
    <span className={`badge badge-${s === 'completed' ? 'completed' : s === 'failed' ? 'failed' : 'pending'}`}>
      <span className="badge-dot" />
      {s || 'pending'}
    </span>
  );
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function nextRunCountdown() {
  const now = new Date();
  const next = new Date();
  next.setHours(23, 0, 0, 0);
  if (now >= next) next.setDate(next.getDate() + 1);
  const diff = next.getTime() - now.getTime();
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  return `${h}h ${m}m`;
}

// ─── Main Dashboard ───────────────────────────────────────────────
export default function Dashboard() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, pending: 0, completed: 0, failed: 0 });
  const [logs, setLogs] = useState<JobResult[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<JobResult | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [clock, setClock] = useState('');
  const [countdown, setCountdown] = useState('');

  // Selection, Pagination & Filtering
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortField, setSortField] = useState<keyof Lead | 'Status'>('Status');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'failed'>('pending');

  // Clock
  useEffect(() => {
    const tick = () => {
      setClock(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true }));
      setCountdown(nextRunCountdown());
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Toast helper
  const addToast = useCallback((type: Toast['type'], msg: string) => {
    const id = Date.now();
    setToasts(t => [...t, { id, type, msg }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5000);
  }, []);

  // Fetch leads
  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/leads');
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setLeads(data.leads || []);
      setStats(data.stats || { total: 0, pending: 0, completed: 0, failed: 0 });
    } catch (e) {
      addToast('error', `Failed to load leads: ${e instanceof Error ? e.message : e}`);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  // Fetch logs
  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch('/api/logs');
      if (res.ok) setLogs(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    fetchLeads();
    fetchLogs();
  }, [fetchLeads, fetchLogs]);

  // Run job manually
  const runJob = async (emails?: string[]) => {
    setRunning(true);
    setLastResult(null);
    addToast('info', emails ? `Sending ${emails.length} email(s)…` : 'Email job started…');
    try {
      const res = await fetch('/api/run-job', { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: emails ? JSON.stringify({ emails }) : undefined
      });
      const data: JobResult = await res.json();
      setLastResult(data);
      if (data.sent > 0) {
        addToast('success', `✅ Sent ${data.sent} email${data.sent !== 1 ? 's' : ''}${data.failed > 0 ? `, ${data.failed} failed` : ''}`);
      } else if (data.errors.length > 0) {
        addToast('error', data.errors[0]);
      } else if (data.errors.includes('Job was cancelled by user.')) {
        addToast('info', 'Job cancelled.');
      } else {
        addToast('info', 'No pending leads to send.');
      }
      setSelectedEmails(new Set());
      await fetchLeads();
      await fetchLogs();
    } catch (e) {
      addToast('error', `Job failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setRunning(false);
    }
  };

  const cancelJob = async () => {
    try {
      await fetch('/api/cancel-job', { method: 'POST' });
      addToast('info', 'Stopping job…');
    } catch (e) {
      addToast('error', 'Failed to cancel job');
    }
  };

  // Filtered & Sorted leads
  const sorted = [...leads].sort((a, b) => {
    // Default to status pending first
    if (sortField === 'Status' && sortOrder === 'asc') {
        const sA = (a.Status || '').toLowerCase();
        const sB = (b.Status || '').toLowerCase();
        if (sA === 'pending' && sB !== 'pending') return -1;
        if (sA !== 'pending' && sB === 'pending') return 1;
    }

    const valA = String(a[sortField as keyof Lead] || '').toLowerCase();
    const valB = String(b[sortField as keyof Lead] || '').toLowerCase();
    
    if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
    if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  const filtered = sorted.filter(l => {
    const matchesSearch = !search ||
      l.Name?.toLowerCase().includes(search.toLowerCase()) ||
      l.Company?.toLowerCase().includes(search.toLowerCase()) ||
      l.Email?.toLowerCase().includes(search.toLowerCase()) ||
      l.Status?.toLowerCase().includes(search.toLowerCase());
    
    const matchesFilter = statusFilter === 'all' || (l.Status || '').toLowerCase() === statusFilter;
    
    return matchesSearch && matchesFilter;
  });

  // Pagination
  const totalPages = Math.ceil(filtered.length / pageSize);
  const pagedLeads = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const toggleSelect = (email: string) => {
    const next = new Set(selectedEmails);
    if (next.has(email)) next.delete(email);
    else next.add(email);
    setSelectedEmails(next);
  };

  const toggleSelectAll = () => {
    if (selectedEmails.size === pagedLeads.length) {
      setSelectedEmails(new Set());
    } else {
      setSelectedEmails(new Set(pagedLeads.map(l => l.Email)));
    }
  };

  const handleSort = (field: keyof Lead | 'Status') => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  return (
    <>
      <div className="app-wrapper">
        {/* ─── Header ───────────────────────────────────────── */}
        <header className="header">
          <div className="header-brand">
            <div className="header-logo">📧</div>
            <div>
              <div className="header-title">Lead Generator</div>
              <div className="header-subtitle">Automated Email Campaigns · Hostinger SMTP · Google Drive</div>
            </div>
          </div>
          <div className="header-right">
            <div className="cron-badge">
              <span className="cron-dot" />
              Cron: 23:00 IST
            </div>
            <div className="header-clock">🕐 {clock}</div>
          </div>
        </header>

        {/* ─── Stats ────────────────────────────────────────── */}
        <div className="stats-grid fade-in">
          <div className="stat-card">
            <div className="stat-icon blue">📋</div>
            <div className="stat-info">
              <div className="stat-value stat-blue">{stats.total}</div>
              <div className="stat-label">Total Leads</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon amber">⏳</div>
            <div className="stat-info">
              <div className="stat-value stat-amber">{stats.pending}</div>
              <div className="stat-label">Pending</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon green">✅</div>
            <div className="stat-info">
              <div className="stat-value stat-green">{stats.completed}</div>
              <div className="stat-label">Completed</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon red">❌</div>
            <div className="stat-info">
              <div className="stat-value stat-red">{stats.failed}</div>
              <div className="stat-label">Failed</div>
            </div>
          </div>
        </div>

        {/* ─── Main Grid ────────────────────────────────────── */}
        <div className="main-grid">

          {/* Leads Table */}
          <div className="section fade-in">
            <div className="section-header">
              <div className="section-title">📄 Leads from Google Drive</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <select 
                  className="search-input" 
                  style={{ width: 120 }}
                  value={statusFilter}
                  onChange={e => {
                    setStatusFilter(e.target.value as any);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                </select>
                <input
                  className="search-input"
                  placeholder="Search leads…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
                <button className="btn btn-ghost" onClick={() => { fetchLeads(); fetchLogs(); }}>
                  🔄 Refresh
                </button>
              </div>
            </div>
            {selectedEmails.size > 0 && (
              <div className="bulk-actions fade-in">
                <span className="bulk-text">Selected {selectedEmails.size} lead(s)</span>
                <button 
                  className="btn btn-primary btn-mini" 
                  onClick={() => runJob(Array.from(selectedEmails))}
                  disabled={running}
                >
                  📧 Send Specific
                </button>
                <button className="btn btn-ghost btn-mini" onClick={() => setSelectedEmails(new Set())}>
                  Dismiss
                </button>
              </div>
            )}

            <div className="table-wrap">
              <table className="leads-table">
                <thead>
                  <tr>
                    <th className="check-col">
                      <input 
                        type="checkbox" 
                        className="check-input" 
                        checked={pagedLeads.length > 0 && selectedEmails.size === pagedLeads.length}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th className="sortable" onClick={() => handleSort('Name')}>
                      Name {sortField === 'Name' && (sortOrder === 'asc' ? '↑' : '↓')}
                    </th>
                    <th className="sortable" onClick={() => handleSort('Company')}>
                      Company {sortField === 'Company' && (sortOrder === 'asc' ? '↑' : '↓')}
                    </th>
                    <th>Role</th>
                    <th className="sortable" onClick={() => handleSort('Email')}>
                      Email {sortField === 'Email' && (sortOrder === 'asc' ? '↑' : '↓')}
                    </th>
                    <th>Subject</th>
                    <th className="sortable" onClick={() => handleSort('Status')}>
                      Status {sortField === 'Status' && (sortOrder === 'asc' ? '↑' : '↓')}
                    </th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr className="loading-row">
                      <td colSpan={8}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                          <div className="spinner" style={{ borderTopColor: 'var(--accent)' }} />
                          Loading from Google Drive…
                        </div>
                      </td>
                    </tr>
                  ) : pagedLeads.length === 0 ? (
                    <tr>
                      <td colSpan={8}>
                        <div className="empty-state">
                          <div className="empty-icon">📂</div>
                          <p>{search ? 'No leads match your search.' : 'No leads found. Make sure your CSV is on Google Drive.'}</p>
                        </div>
                      </td>
                    </tr>
                  ) : pagedLeads.map((lead, i) => (
                    <tr key={i} className={selectedEmails.has(lead.Email) ? 'selected-row' : ''}>
                      <td className="check-col">
                        <input 
                          type="checkbox" 
                          className="check-input" 
                          checked={selectedEmails.has(lead.Email)}
                          onChange={() => toggleSelect(lead.Email)}
                        />
                      </td>
                      <td className="lead-name">{lead.Name}</td>
                      <td>{lead.Company}</td>
                      <td>{lead.Role}</td>
                      <td className="lead-email">{lead.Email}</td>
                      <td style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lead.Subject}</td>
                      <td><StatusBadge status={lead.Status} /></td>
                      <td style={{ textAlign: 'right' }}>
                        {(lead.Status || '').toLowerCase() === 'pending' && (
                          <button 
                            className="btn btn-primary btn-mini"
                            onClick={() => runJob([lead.Email])}
                            disabled={running}
                          >
                            Send
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filtered.length > 0 && (
              <div className="pagination-wrap">
                <div className="pagination-info">
                  Showing {(currentPage - 1) * pageSize + 1} to {Math.min(filtered.length, currentPage * pageSize)} of {filtered.length} entries
                </div>
                <div className="pagination-controls">
                  <button 
                    className="btn-page" 
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(paged => Math.max(1, paged - 1))}
                  >
                    Prev
                  </button>
                  {[...Array(totalPages)].map((_, i) => (
                    <button 
                      key={i} 
                      className={`btn-page ${currentPage === i + 1 ? 'active' : ''}`}
                      onClick={() => setCurrentPage(i + 1)}
                    >
                      {i + 1}
                    </button>
                  )).slice(Math.max(0, currentPage - 3), Math.min(totalPages, currentPage + 2))}
                  <button 
                    className="btn-page" 
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage(paged => Math.min(totalPages, paged + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column */}
          <div className="right-col">

            {/* Run Job Panel */}
            <div className="section fade-in">
              <div className="section-header">
                <div className="section-title">⚡ Automation</div>
              </div>
              <div className="run-panel">
                <div className="run-title">Nightly Email Job</div>
                <div className="run-desc">
                  Reads your CSV from Google Drive, sends emails to all <strong style={{ color: 'var(--amber)' }}>pending</strong> leads via Hostinger SMTP, then updates the CSV back on Drive.
                </div>

                <div className="schedule-info">
                  <div className="label">Next auto-run in</div>
                  <div className="value">{countdown}</div>
                  <div className="sub">Every night at 11:00 PM IST</div>
                </div>

                <div className="run-actions">
                  <button
                    className="btn btn-primary btn-run"
                    onClick={() => runJob()}
                    disabled={running}
                    id="btn-run-now"
                    style={{ flex: 1 }}
                  >
                    {running
                      ? <><div className="spinner" /> Running…</>
                      : <>🚀 Run All Pending</>
                    }
                  </button>

                  {running && (
                    <button 
                      className="btn btn-cancel" 
                      onClick={cancelJob}
                    >
                      🛑 Cancel
                    </button>
                  )}
                </div>

                {lastResult && (
                  <div className="progress-panel">
                    <div className="progress-title">Last run result</div>
                    <div className="progress-row">
                      <span className="progress-key">Total leads</span>
                      <span className="progress-val">{lastResult.total}</span>
                    </div>
                    <div className="progress-row">
                      <span className="progress-key">Pending</span>
                      <span className="progress-val">{lastResult.pending}</span>
                    </div>
                    <div className="progress-row">
                      <span className="progress-key" style={{ color: 'var(--green)' }}>✅ Sent</span>
                      <span className="progress-val" style={{ color: 'var(--green)' }}>{lastResult.sent}</span>
                    </div>
                    <div className="progress-row">
                      <span className="progress-key" style={{ color: 'var(--red)' }}>❌ Failed</span>
                      <span className="progress-val" style={{ color: 'var(--red)' }}>{lastResult.failed}</span>
                    </div>
                    {lastResult.errors.length > 0 && (
                      <div style={{ marginTop: 8, fontSize: 11, color: 'var(--red)', opacity: 0.8 }}>
                        {lastResult.errors[0]}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Job Logs */}
            <div className="section fade-in">
              <div className="section-header">
                <div className="section-title">📋 Job History</div>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{logs.length} runs</span>
              </div>
              <div className="logs-body">
                {logs.length === 0 ? (
                  <div className="empty-state" style={{ padding: '36px 24px' }}>
                    <div className="empty-icon">🕓</div>
                    <p>No job runs yet.</p>
                  </div>
                ) : logs.map((log, i) => (
                  <div key={i} className="log-item">
                    <div className="log-time">{formatTime(log.timestamp)}</div>
                    <div className="log-stats">
                      <span className="log-chip chip-total">Total: {log.total}</span>
                      <span className="log-chip chip-sent">Sent: {log.sent}</span>
                      {log.failed > 0 && <span className="log-chip chip-failed">Failed: {log.failed}</span>}
                    </div>
                    {log.errors.length > 0 && log.errors[0] !== 'No pending leads found.' && (
                      <div className="log-errors">
                        <span className="log-error-text">{log.errors[0]}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* ─── Toast Container ───────────────────────────────── */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span className="toast-icon">
              {t.type === 'success' ? '✅' : t.type === 'error' ? '❌' : 'ℹ️'}
            </span>
            <span className="toast-msg">{t.msg}</span>
          </div>
        ))}
      </div>
    </>
  );
}
