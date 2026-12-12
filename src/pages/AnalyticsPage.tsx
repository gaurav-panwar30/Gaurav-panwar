import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FlaskConical,
  ShieldAlert,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import { DEPARTMENTS } from '../data/seedData';
import { t } from '../i18n/translations';
import { WorkflowStatus } from '../types/jalmitra';
import {
  getWaterPointQualityPendingInfo,
  isComplaintActive,
  isComplaintOverdue,
} from '../utils/priorityEngine';
import {
  formatShortDate,
  PriorityBadge,
  QualityStatusTag,
} from '../components/StatusVisuals';

interface AnalyticsPageProps {
  onNavigate: (hash: string) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({ onNavigate }) => {
  const { state, currentUser, currentTime, priorityMap } = useJalMitra();
  const lang = state.language;

  const [statusFilter, setStatusFilter] = useState<'all' | WorkflowStatus>('all');
  const [dateWindow, setDateWindow] = useState<'all' | '7d' | '30d' | '90d' | '180d'>('all');

  const filteredComplaints = useMemo(() => {
    return state.complaints.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (dateWindow === '7d' && currentTime - c.createdAt > 7 * DAY_MS) return false;
      if (dateWindow === '30d' && currentTime - c.createdAt > 30 * DAY_MS) return false;
      if (dateWindow === '90d' && currentTime - c.createdAt > 90 * DAY_MS) return false;
      if (dateWindow === '180d' && currentTime - c.createdAt > 180 * DAY_MS) return false;
      return true;
    });
  }, [state.complaints, statusFilter, dateWindow, currentTime]);

  const overdueList = useMemo(() => {
    return filteredComplaints
      .filter((c) => isComplaintOverdue(c, currentTime))
      .map((c) => {
        const daysOverdue = Math.max(
          1,
          Math.ceil((currentTime - (c.targetDate || currentTime)) / DAY_MS)
        );
        const wp = state.waterPoints.find((w) => w.id === c.waterPointId);
        const dept = DEPARTMENTS.find((d) => d.id === c.assignedDepartmentId);
        return { complaint: c, daysOverdue, wp, dept };
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [filteredComplaints, currentTime, state.waterPoints]);

  const qualitySummary = useMemo(() => {
    return state.waterPoints.map((wp) => {
      const info = getWaterPointQualityPendingInfo(wp.id, state.qualityRecords, currentTime);
      return { wp, ...info };
    });
  }, [state.waterPoints, state.qualityRecords, currentTime]);

  const pendingQualityPoints = useMemo(
    () => qualitySummary.filter((item) => item.pending),
    [qualitySummary]
  );

  const metrics = useMemo(() => {
    const total = filteredComplaints.length;
    const resolved = filteredComplaints.filter((c) => c.status === 'Resolved');
    const active = filteredComplaints.filter(isComplaintActive);
    const resolutionRate = total > 0 ? Math.round((resolved.length / total) * 100) : 0;

    const resTimesDays = resolved
      .filter((c) => c.resolvedAt)
      .map((c) => Math.max(0.1, (c.resolvedAt! - c.createdAt) / DAY_MS));
    const avgResolutionDays =
      resTimesDays.length > 0
        ? (resTimesDays.reduce((a, b) => a + b, 0) / resTimesDays.length).toFixed(1)
        : '—';

    const overdueCount = overdueList.length;

    const suspiciousCount = filteredComplaints.filter(
      (c) =>
        c.suspiciousFlags.length > 0 &&
        c.status !== 'Resolved' &&
        c.status !== 'Rejected'
    ).length;

    const dupCount = filteredComplaints.filter((c) => c.status === 'Duplicate').length;
    const dupRate = total > 0 ? Math.round((dupCount / total) * 100) : 0;

    const testedCount = qualitySummary.filter((q) => !q.pending).length;
    const testingCoverage =
      state.waterPoints.length > 0
        ? Math.round((testedCount / state.waterPoints.length) * 100)
        : 0;

    const wpFailureCounts: Record<string, number> = {};
    for (const c of filteredComplaints) {
      if (c.status === 'Rejected' || c.status === 'Duplicate') continue;
      wpFailureCounts[c.waterPointId] =
        (wpFailureCounts[c.waterPointId] || 0) + Math.max(1, c.repairHistory.length);
    }
    const repeatFailurePoints = Object.entries(wpFailureCounts)
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1]);

    return {
      total,
      activeCount: active.length,
      resolvedCount: resolved.length,
      resolutionRate,
      avgResolutionDays,
      overdueCount,
      suspiciousCount,
      dupRate,
      testingCoverage,
      testedCount,
      pendingQualityCount: pendingQualityPoints.length,
      repeatFailurePoints,
    };
  }, [
    filteredComplaints,
    overdueList.length,
    qualitySummary,
    pendingQualityPoints.length,
    state.waterPoints.length,
  ]);

  // Water point status counts
  const wpStatusData = useMemo(() => {
    const counts = {
      Working: state.waterPoints.filter((w) => w.status === 'working').length,
      'Not Working': state.waterPoints.filter((w) => w.status === 'not_working').length,
      Maintenance: state.waterPoints.filter((w) => w.status === 'under_maintenance').length,
      'Quality Concern': state.waterPoints.filter((w) => w.status === 'quality_concern').length,
    };
    return [
      { name: 'Working', value: counts.Working, color: '#16a34a' },
      { name: 'Not Working', value: counts['Not Working'], color: '#dc2626' },
      { name: 'Maintenance', value: counts.Maintenance, color: '#eab308' },
      { name: 'Quality Concern', value: counts['Quality Concern'], color: '#ea580c' },
    ];
  }, [state.waterPoints]);

  // Priority breakdown across complaints
  const priorityData = useMemo(() => {
    const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const c of filteredComplaints) {
      const lvl = priorityMap[c.waterPointId]?.effectiveLevel || 'LOW';
      counts[lvl] += 1;
    }
    return [
      { level: 'CRITICAL', count: counts.CRITICAL, color: '#dc2626' },
      { level: 'HIGH', count: counts.HIGH, color: '#ea580c' },
      { level: 'MEDIUM', count: counts.MEDIUM, color: '#eab308' },
      { level: 'LOW', count: counts.LOW, color: '#64748b' },
    ];
  }, [filteredComplaints, priorityMap]);

  // Priority factors summary across all 12+ water points
  const priorityFactorsSummary = useMemo(() => {
    const assessments = Object.values(priorityMap);
    const noAltNotWorking = state.waterPoints.filter(
      (w) => w.status === 'not_working' && w.alternativeSource === 'none'
    ).length;
    const qualityFail = assessments.filter((a) =>
      a.reasons.some((r) => r.toLowerCase().includes('quality test is a serious fail'))
    ).length;
    const repeatFailures = assessments.filter((a) => a.breakdowns90d >= 3).length;
    const multiReports = assessments.filter((a) => a.activeReportCount >= 2).length;
    const overduePoints = assessments.filter((a) => a.hasOverdue).length;
    const unknownFields = assessments.filter((a) => a.missingInfo.length > 0).length;

    return [
      {
        factor: 'Not Working + No Alternative Source (CRITICAL Rule)',
        count: noAltNotWorking,
        tone: 'text-red-700 bg-red-50 border-red-200',
      },
      {
        factor: 'Verified Water Quality Fail (CRITICAL Rule)',
        count: qualityFail,
        tone: 'text-red-700 bg-red-50 border-red-200',
      },
      {
        factor: 'Repeat Breakdowns >= 3 in 90d (HIGH Rule)',
        count: repeatFailures,
        tone: 'text-orange-800 bg-orange-50 border-orange-200',
      },
      {
        factor: 'Multiple Independent Reports >= 2 (HIGH Rule)',
        count: multiReports,
        tone: 'text-orange-800 bg-orange-50 border-orange-200',
      },
      {
        factor: 'Maintenance Overdue / Deadline Exceeded (HIGH Rule)',
        count: overduePoints,
        tone: 'text-rose-800 bg-rose-50 border-rose-200',
      },
      {
        factor: 'Missing / Unverified Field Data (Alt Source / Population / Test)',
        count: unknownFields,
        tone: 'text-amber-800 bg-amber-50 border-amber-200',
      },
    ];
  }, [priorityMap, state.waterPoints]);

  // Status breakdown
  const statusData = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of filteredComplaints) {
      map[c.status] = (map[c.status] || 0) + 1;
    }
    return Object.entries(map).map(([status, count]) => ({ status, count }));
  }, [filteredComplaints]);

  // Department performance
  const deptPerformance = useMemo(() => {
    return DEPARTMENTS.map((d) => {
      const assigned = filteredComplaints.filter((c) => c.assignedDepartmentId === d.id);
      const resolved = assigned.filter((c) => c.status === 'Resolved');
      const overdue = assigned.filter((c) => isComplaintOverdue(c, currentTime));
      const resDays = resolved
        .filter((c) => c.resolvedAt)
        .map((c) => Math.max(0.1, (c.resolvedAt! - c.createdAt) / DAY_MS));
      const avgDays =
        resDays.length > 0
          ? Number((resDays.reduce((a, b) => a + b, 0) / resDays.length).toFixed(1))
          : 0;
      return {
        dept: d.shortName,
        name: d.name,
        assigned: assigned.length,
        resolved: resolved.length,
        overdue: overdue.length,
        avgDays,
      };
    });
  }, [filteredComplaints, currentTime]);

  // Monthly trend from live complaint dates
  const monthlyTrend = useMemo(() => {
    const buckets: Record<
      string,
      {
        month: string;
        sortKey: number;
        submitted: number;
        resolved: number;
        activeOrOverdue: number;
      }
    > = {};
    for (const c of filteredComplaints) {
      const dt = new Date(c.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      if (!buckets[key]) {
        buckets[key] = {
          month: label,
          sortKey: dt.getFullYear() * 100 + dt.getMonth(),
          submitted: 0,
          resolved: 0,
          activeOrOverdue: 0,
        };
      }
      buckets[key].submitted += 1;
      if (c.status === 'Resolved') {
        buckets[key].resolved += 1;
      } else if (isComplaintActive(c)) {
        buckets[key].activeOrOverdue += 1;
      }
    }
    return Object.values(buckets).sort((a, b) => a.sortKey - b.sortKey);
  }, [filteredComplaints]);

  // Per-water-point summary: complaint count, resolved, maintenance history, quality status
  const waterPointSummaryRows = useMemo(() => {
    return state.waterPoints.map((wp) => {
      const wpComplaints = state.complaints.filter((c) => c.waterPointId === wp.id);
      const resolvedCount = wpComplaints.filter((c) => c.status === 'Resolved').length;
      const activeCount = wpComplaints.filter(isComplaintActive).length;
      const overdueCount = wpComplaints.filter((c) =>
        isComplaintOverdue(c, currentTime)
      ).length;
      const maintenanceCount = wpComplaints.reduce(
        (sum, c) => sum + c.repairHistory.length,
        0
      );
      const qual = getWaterPointQualityPendingInfo(wp.id, state.qualityRecords, currentTime);
      const assessment = priorityMap[wp.id];
      return {
        wp,
        totalComplaints: wpComplaints.length,
        resolvedCount,
        activeCount,
        overdueCount,
        maintenanceCount,
        qual,
        assessment,
      };
    });
  }, [state.waterPoints, state.complaints, state.qualityRecords, currentTime, priorityMap]);

  const handleExportComplaintsCsv = () => {
    const headers = [
      'Complaint ID',
      'Water Point',
      'Category',
      'Status',
      'Priority',
      'Priority Reasons',
      'Independent Reports',
      'Overdue',
      'Department',
      'Created Date',
      'Resolved Date',
      'Description',
    ];

    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const rows = filteredComplaints.map((c) => {
      const pa = priorityMap[c.waterPointId];
      return [
        c.id,
        c.waterPointId,
        c.category,
        c.status,
        pa?.effectiveLevel || 'LOW',
        pa?.reasons.join(' | ') || '',
        c.independentReportCount,
        isComplaintOverdue(c, currentTime) ? 'YES' : 'NO',
        c.assignedDepartmentId || 'Unassigned',
        new Date(c.createdAt).toISOString().slice(0, 10),
        c.resolvedAt ? new Date(c.resolvedAt).toISOString().slice(0, 10) : '',
        c.description,
      ];
    });

    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join(
      '\n'
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `jaldristhi-rampur-complaints-${dateWindow}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadComprehensiveReport = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [];

    lines.push('SECTION,DETAIL_1,DETAIL_2,DETAIL_3,DETAIL_4,DETAIL_5');
    lines.push(
      [
        'OVERVIEW',
        `Generated At: ${new Date(currentTime).toISOString().slice(0, 10)}`,
        `Total Complaints: ${metrics.total}`,
        `Resolved: ${metrics.resolvedCount} (${metrics.resolutionRate}%)`,
        `Overdue Maintenance: ${metrics.overdueCount}`,
        `Quality Tests Pending: ${metrics.pendingQualityCount}`,
      ]
        .map(esc)
        .join(',')
    );

    lines.push('');
    lines.push('MONTHLY_TREND,Month,Total Came,Resolved,Pending Active,Resolution Rate %');
    for (const m of monthlyTrend) {
      const rate = m.submitted > 0 ? Math.round((m.resolved / m.submitted) * 100) : 0;
      lines.push(
        ['MONTHLY_TREND', m.month, m.submitted, m.resolved, m.activeOrOverdue, `${rate}%`]
          .map(esc)
          .join(',')
      );
    }

    lines.push('');
    lines.push(
      'OVERDUE_MAINTENANCE,Complaint ID,Water Point,Department,Days Overdue,Priority'
    );
    for (const item of overdueList) {
      lines.push(
        [
          'OVERDUE_MAINTENANCE',
          item.complaint.id,
          `${item.complaint.waterPointId} ${item.wp?.name || ''}`,
          item.dept?.shortName || 'Unassigned',
          `${item.daysOverdue}d`,
          priorityMap[item.complaint.waterPointId]?.effectiveLevel || 'LOW',
        ]
          .map(esc)
          .join(',')
      );
    }

    lines.push('');
    lines.push(
      'QUALITY_PENDING,Water Point ID,Name,Status,Pending Reason,Last Logged'
    );
    for (const q of pendingQualityPoints) {
      lines.push(
        [
          'QUALITY_PENDING',
          q.wp.id,
          q.wp.name,
          q.latestStatus,
          q.reason,
          q.latestDate ? new Date(q.latestDate).toISOString().slice(0, 10) : 'Never',
        ]
          .map(esc)
          .join(',')
      );
    }

    lines.push('');
    lines.push(
      'WATER_POINT_SUMMARY,Water Point,Total Complaints,Resolved,Repairs Logged,Priority & Factors'
    );
    for (const row of waterPointSummaryRows) {
      lines.push(
        [
          'WATER_POINT_SUMMARY',
          `${row.wp.id} ${row.wp.name}`,
          row.totalComplaints,
          row.resolvedCount,
          row.maintenanceCount,
          `${row.assessment?.effectiveLevel}: ${row.assessment?.reasons.join('; ')}`,
        ]
          .map(esc)
          .join(',')
      );
    }

    const csv = lines.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `jaldristhi-rampur-monthly-report-${dateWindow}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t(lang, 'navAnalytics')} &amp; Monthly Reports
          </h1>
          <p className="text-sm text-slate-600">
            Visible to Gram Panchayat Admin &amp; Department Authorities (PHED &amp; BWMU). Signed in as{' '}
            <strong>{currentUser.name}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | WorkflowStatus)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Under Verification">Under Verification</option>
            <option value="Verified">Verified</option>
            <option value="Assigned">Assigned</option>
            <option value="Accepted">Accepted</option>
            <option value="In Progress">In Progress</option>
            <option value="Awaiting Community Verification">
              Awaiting Community Verification
            </option>
            <option value="Resolved">Resolved</option>
            <option value="Reopened">Reopened</option>
            <option value="Duplicate">Duplicate</option>
            <option value="Rejected">Rejected</option>
          </select>

          <select
            value={dateWindow}
            onChange={(e) =>
              setDateWindow(e.target.value as 'all' | '7d' | '30d' | '90d' | '180d')
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">All History (5+ Months)</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="180d">Last 180 Days</option>
          </select>

          <button
            onClick={handleExportComplaintsCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1565C0] bg-white px-3 py-2 min-h-[38px] text-xs font-semibold text-[#1565C0] hover:bg-blue-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Complaints CSV</span>
          </button>

          <button
            onClick={handleDownloadComprehensiveReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white hover:bg-orange-600 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Monthly &amp; Status Report</span>
          </button>
        </div>
      </div>

      {/* Overdue Deadline Alert Banner */}
      {overdueList.length > 0 && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-red-900">
            <AlertTriangle className="h-5 w-5 text-red-700 shrink-0" />
            <div className="text-xs sm:text-sm">
              <strong>
                Maintenance Overdue Alert ({overdueList.length} active deadline
                {overdueList.length > 1 ? 's' : ''} exceeded):
              </strong>{' '}
              {overdueList
                .map((o) => `${o.complaint.id} (${o.complaint.waterPointId}, +${o.daysOverdue}d)`)
                .join(' · ')}
            </div>
          </div>
          <button
            onClick={() => onNavigate('#/queue')}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
          >
            Open Repair Queue →
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Complaints</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.total}
          </p>
          <p className="text-[11px] text-slate-500 font-mono-tabular">
            {metrics.activeCount} active
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Resolved Complaints</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700">
            {metrics.resolvedCount}{' '}
            <span className="text-sm font-semibold">({metrics.resolutionRate}%)</span>
          </p>
          <p className="text-[11px] text-slate-500 font-mono-tabular">
            Avg {metrics.avgResolutionDays} d to close
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
          <p className="text-xs font-medium text-red-800">Maintenance Overdue</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-red-700">
            {metrics.overdueCount}
          </p>
          <p className="text-[11px] text-red-700">Target deadline exceeded</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <p className="text-xs font-medium text-amber-900">Quality Tests Pending</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-amber-800">
            {metrics.pendingQualityCount}
          </p>
          <p className="text-[11px] text-amber-800 font-mono-tabular">
            Coverage: {metrics.testingCoverage}% ({metrics.testedCount}/{state.waterPoints.length})
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Duplicate Rate</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.dupRate}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Suspicious Awaiting Review</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-amber-700">
            {metrics.suspiciousCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Repeat-Failure Points</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.repeatFailurePoints.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Avg Resolution Time</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.avgResolutionDays} d
          </p>
        </div>
      </div>

      {/* Monthly Complaints & Resolution Bar Graph + Month Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Monthly Complaints Came vs. Resolved (Bar Graph)
            </h2>
            <p className="text-xs text-slate-500">
              Historical &amp; current month complaint intake, resolved count, and open backlog.
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="submitted"
                  name="Total Complaints Came"
                  fill="#1565C0"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="resolved"
                  name="Resolved"
                  fill="#16a34a"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="activeOrOverdue"
                  name="Open / Pending"
                  fill="#f97316"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Monthly History Summary Table
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Month</th>
                  <th className="py-2 text-right">Came</th>
                  <th className="py-2 text-right">Resolved</th>
                  <th className="py-2 text-right">Open</th>
                  <th className="py-2 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyTrend.map((m) => {
                  const rate =
                    m.submitted > 0 ? Math.round((m.resolved / m.submitted) * 100) : 0;
                  return (
                    <tr key={m.month}>
                      <td className="py-2.5 font-semibold text-slate-900">{m.month}</td>
                      <td className="py-2.5 text-right font-mono-tabular">{m.submitted}</td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold text-emerald-700">
                        {m.resolved}
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular text-orange-700">
                        {m.activeOrOverdue}
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular">{rate}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Maintenance Overdue & Water Quality Pending Two-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Maintenance Overdue List */}
        <section className="rounded-xl border border-red-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-red-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Maintenance Overdue &amp; Deadlines ({overdueList.length})
              </h2>
            </div>
            <button
              onClick={() => onNavigate('#/queue')}
              className="text-xs font-semibold text-[#1565C0] hover:underline"
            >
              Manage Queue
            </button>
          </div>

          {overdueList.length === 0 ? (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>All active maintenance tasks are currently within target deadlines.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {overdueList.map(({ complaint, daysOverdue, wp, dept }) => (
                <div
                  key={complaint.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {complaint.id}
                      </span>
                      <button
                        onClick={() => onNavigate(`#/wp/${complaint.waterPointId}`)}
                        className="font-semibold text-[#1565C0] hover:underline"
                      >
                        {complaint.waterPointId} · {wp ? wp.name : ''}
                      </button>
                    </div>
                    <p className="text-slate-600">
                      Status: <strong>{complaint.status}</strong> · Dept:{' '}
                      <strong>{dept?.shortName || 'Unassigned'}</strong>
                      {complaint.assignedWorkerName
                        ? ` · Worker: ${complaint.assignedWorkerName}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <PriorityBadge
                      level={priorityMap[complaint.waterPointId]?.effectiveLevel || 'LOW'}
                      lang={lang}
                    />
                    <span className="rounded border border-red-300 bg-red-50 px-2 py-0.5 font-mono-tabular font-bold text-red-700">
                      +{daysOverdue}d overdue
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Water Quality Tests Pending / Due */}
        <section className="rounded-xl border border-amber-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-amber-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Water Quality Tests Pending ({pendingQualityPoints.length})
              </h2>
            </div>
            <button
              onClick={() => onNavigate('#/quality')}
              className="text-xs font-semibold text-[#1565C0] hover:underline"
            >
              Open Quality Lab
            </button>
          </div>

          <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
            {pendingQualityPoints.map((item) => (
              <div
                key={item.wp.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <button
                    onClick={() => onNavigate(`#/wp/${item.wp.id}`)}
                    className="font-mono-tabular font-semibold text-[#1565C0] hover:underline"
                  >
                    {item.wp.id}
                  </button>{' '}
                  <span className="font-medium text-slate-900">{item.wp.name}</span>
                  <p className="text-[11px] text-slate-500 mt-0.5">{item.reason}</p>
                </div>
                <QualityStatusTag status={item.latestStatus} lang={lang} />
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Priority Factors Breakdown & Complaints by Priority/Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#1565C0]" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Priority Factors Present
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Transparent deterministic rules driving Rampur priority levels:
          </p>
          <div className="space-y-2">
            {priorityFactorsSummary.map((pf) => (
              <div
                key={pf.factor}
                className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs ${pf.tone}`}
              >
                <span className="font-medium">{pf.factor}</span>
                <span className="font-mono-tabular font-bold shrink-0">{pf.count} pts</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Complaints by Priority Level
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priorityData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="level" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {priorityData.map((entry) => (
                    <Cell key={entry.level} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Water Point Status Distribution
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={wpStatusData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={76}
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {wpStatusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Per-Water-Point Complaints, Maintenance History & Quality Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Water Point Summary: Complaints, Maintenance History &amp; Quality
            </h2>
            <p className="text-xs text-slate-500">
              Click any water point ID to inspect full repair timeline and priority factors.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4">Water Point</th>
                <th className="py-2.5 px-4 text-right">Total Complaints</th>
                <th className="py-2.5 px-4 text-right">Resolved</th>
                <th className="py-2.5 px-4 text-right">Repairs Logged</th>
                <th className="py-2.5 px-4">Water Quality</th>
                <th className="py-2.5 px-4">Priority &amp; Key Factor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {waterPointSummaryRows.map((row) => (
                <tr key={row.wp.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <button
                      onClick={() => onNavigate(`#/wp/${row.wp.id}`)}
                      className="font-mono-tabular font-semibold text-[#1565C0] hover:underline"
                    >
                      {row.wp.id}
                    </button>{' '}
                    <span className="text-slate-700 font-medium">
                      {lang === 'hi' ? row.wp.nameHi : row.wp.name}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">
                    {row.totalComplaints}
                    {row.activeCount > 0 && (
                      <span className="text-orange-700 ml-1">({row.activeCount} open)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-emerald-700 font-semibold">
                    {row.resolvedCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">
                    {row.maintenanceCount}
                  </td>
                  <td className="py-2.5 px-4">
                    <QualityStatusTag status={row.qual.latestStatus} lang={lang} />
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge
                        level={row.assessment?.effectiveLevel || 'LOW'}
                        lang={lang}
                      />
                      <span className="text-slate-600 line-clamp-1">
                        {row.assessment?.reasons[0]}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Workflow Status Chart & Department Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Complaints by Workflow Status
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="status"
                  width={135}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip />
                <Bar dataKey="count" fill="#1565C0" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Department Performance
          </h2>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Department</th>
                <th className="py-2 text-right">Assigned</th>
                <th className="py-2 text-right">Resolved</th>
                <th className="py-2 text-right">Overdue</th>
                <th className="py-2 text-right">Avg Days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deptPerformance.map((d) => (
                <tr key={d.dept}>
                  <td className="py-2.5 font-semibold text-slate-900">{d.name}</td>
                  <td className="py-2.5 text-right font-mono-tabular">{d.assigned}</td>
                  <td className="py-2.5 text-right font-mono-tabular text-emerald-700">
                    {d.resolved}
                  </td>
                  <td className="py-2.5 text-right font-mono-tabular text-red-700">
                    {d.overdue}
                  </td>
                  <td className="py-2.5 text-right font-mono-tabular">{d.avgDays}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {/* Filtered Complaints Data Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            Filtered Complaints Table ({filteredComplaints.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Water Point</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Priority</th>
                <th className="py-2.5 px-4 text-right">Reports</th>
                <th className="py-2.5 px-4">Active / Overdue</th>
                <th className="py-2.5 px-4 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredComplaints.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-900">
                    {c.id}
                  </td>
                  <td className="py-2.5 px-4">
                    <button
                      onClick={() => onNavigate(`#/wp/${c.waterPointId}`)}
                      className="font-mono-tabular text-[#1565C0] hover:underline"
                    >
                      {c.waterPointId}
                    </button>
                  </td>
                  <td className="py-2.5 px-4">{c.category}</td>
                  <td className="py-2.5 px-4">{c.status}</td>
                  <td className="py-2.5 px-4 font-semibold">
                    {priorityMap[c.waterPointId]?.effectiveLevel || 'LOW'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">
                    {c.independentReportCount}
                  </td>
                  <td className="py-2.5 px-4">
                    {isComplaintOverdue(c, currentTime) ? (
                      <span className="font-semibold text-red-700">Overdue</span>
                    ) : isComplaintActive(c) ? (
                      <span className="text-slate-600">Active</span>
                    ) : c.status === 'Resolved' ? (
                      <span className="font-semibold text-emerald-700">Resolved</span>
                    ) : (
                      <span className="text-slate-400">Closed</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-500">
                    {formatShortDate(c.createdAt, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
