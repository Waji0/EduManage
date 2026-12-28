import type { StudentReportCardDto } from '@edumanage/shared';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildReportCardHtml(card: StudentReportCardDto): string {
  const scholastic = card.subjects.filter((s) => !s.isCoScholastic);
  const coScholastic = card.subjects.filter((s) => s.isCoScholastic);

  const scholasticRows = scholastic
    .map((s) => {
      const obtainedCell =
        s.markStatus === 'ABSENT'
          ? '<span class="badge badge-danger">AB</span>'
          : s.markStatus === 'EXEMPT'
            ? '<span class="badge badge-muted">EX</span>'
            : String(s.marksObtained ?? 0);

      return `
        <tr>
          <td><strong>${escapeHtml(s.subjectName)}</strong> <span class="muted">(${escapeHtml(s.subjectCode)})</span></td>
          <td class="num">${s.maxMarks}</td>
          <td class="num">${s.passingMarks}</td>
          <td class="num">${obtainedCell}</td>
          <td class="num">${s.percentage !== null ? `${s.percentage}%` : '—'}</td>
          <td class="center"><strong>${escapeHtml(s.grade)}</strong></td>
          <td>${escapeHtml(s.remarks ?? '—')}</td>
        </tr>`;
    })
    .join('');

  const coScholasticSection =
    coScholastic.length > 0
      ? `
      <h3>Co-Scholastic Areas</h3>
      <table>
        <thead>
          <tr>
            <th>Area / Activity</th>
            <th class="center">Grade</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          ${coScholastic
            .map(
              (s) => `
            <tr>
              <td>${escapeHtml(s.subjectName)}</td>
              <td class="center"><strong>${escapeHtml(s.coScholasticGrade ?? s.grade)}</strong></td>
              <td>${escapeHtml(s.remarks ?? '—')}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Report Card — ${escapeHtml(card.student.fullName)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; margin: 0; padding: 0; font-size: 12px; }
    .header { text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 22px; color: #1e3a8a; letter-spacing: 0.4px; }
    .header p { margin: 4px 0 0; color: #4b5563; font-size: 13px; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; margin-bottom: 16px; }
    .meta-grid div { font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; }
    th { background: #eff6ff; color: #1e3a8a; font-weight: 600; }
    .num { text-align: right; }
    .center { text-align: center; }
    .muted { color: #64748b; font-size: 11px; }
    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .summary-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; text-align: center; background: #f8fafc; }
    .summary-box .label { font-size: 10px; text-transform: uppercase; color: #64748b; }
    .summary-box .value { font-size: 17px; font-weight: 700; margin-top: 3px; color: #0f172a; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; }
    .badge-danger { background: #fee2e2; color: #b91c1c; }
    .badge-muted { background: #e2e8f0; color: #334155; }
    .pass { color: #15803d; }
    .fail { color: #b91c1c; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 24px; margin-top: 42px; text-align: center; }
    .sig-line { border-top: 1px solid #475569; padding-top: 6px; font-size: 11px; color: #475569; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(card.schoolName)}</h1>
    <p><strong>${escapeHtml(card.examTermName)}</strong> · Academic Year ${escapeHtml(card.academicYearName)}</p>
  </div>

  <div class="meta-grid">
    <div><strong>Student Name:</strong> ${escapeHtml(card.student.fullName)}</div>
    <div><strong>Admission No:</strong> ${escapeHtml(card.student.admissionNo)}</div>
    <div><strong>Class / Section:</strong> ${escapeHtml(card.student.gradeName)} - ${escapeHtml(card.student.sectionName)}</div>
    <div><strong>Roll Number:</strong> #${card.student.rollNumber}</div>
    <div><strong>Attendance:</strong> ${card.attendanceSummary.presentDays}/${card.attendanceSummary.totalDays} days (${card.attendanceSummary.percentage}%)</div>
    <div><strong>Published:</strong> ${card.publishedAt ? escapeHtml(card.publishedAt.slice(0, 10)) : 'Draft Preview'}</div>
  </div>

  <h3>Scholastic Performance</h3>
  <table>
    <thead>
      <tr>
        <th>Subject</th>
        <th class="num">Max</th>
        <th class="num">Pass</th>
        <th class="num">Obtained</th>
        <th class="num">%</th>
        <th class="center">Grade</th>
        <th>Remarks</th>
      </tr>
    </thead>
    <tbody>
      ${scholasticRows}
    </tbody>
  </table>

  ${coScholasticSection}

  <div class="summary">
    <div class="summary-box">
      <div class="label">Total Marks</div>
      <div class="value">${card.totalObtainedMarks} / ${card.totalMaxMarks}</div>
    </div>
    <div class="summary-box">
      <div class="label">Percentage</div>
      <div class="value">${card.overallPercentage}%</div>
    </div>
    <div class="summary-box">
      <div class="label">Grade / GPA</div>
      <div class="value">${escapeHtml(card.overallGrade)} (${card.overallGpa.toFixed(1)})</div>
    </div>
    <div class="summary-box">
      <div class="label">Final Result</div>
      <div class="value ${card.result === 'PASS' ? 'pass' : 'fail'}">${card.result}</div>
    </div>
  </div>

  <p><strong>Overall Remark:</strong> ${escapeHtml(card.overallRemark)}</p>

  <div class="signatures">
    <div class="sig-line">Class Teacher</div>
    <div class="sig-line">Controller of Examinations</div>
    <div class="sig-line">Principal</div>
  </div>
</body>
</html>`;
}
