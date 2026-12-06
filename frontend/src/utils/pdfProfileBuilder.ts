function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .trim();
}

/**
 * Build a minimal, spec-valid 1-page PDF file containing the candidate's
 * manually entered profile summary so it works seamlessly with the existing
 * PyMuPDF upload pipeline without changing backend endpoints.
 */
export function buildManualProfilePdfFile(params: {
  fullName: string;
  headline: string;
  location: string;
  skills: string;
  projectSummary?: string;
}): File {
  const lines = [
    params.fullName,
    params.headline || 'Software Builder',
    params.location ? `Location: ${params.location}` : 'Location: India',
    params.skills ? `Skills: ${params.skills}` : '',
    params.projectSummary ? `Projects: ${params.projectSummary}` : '',
  ]
    .map(escapePdfText)
    .filter(Boolean);

  const textOps = lines
    .map((line, i) => `1 0 0 1 56 ${740 - i * 24} Tm (${line.slice(0, 95)}) Tj`)
    .join('\n');

  const streamBody = `BT\n/F1 12 Tf\n${textOps}\nET\n`;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new TextEncoder().encode(pdf);
  const safeSlug = (params.fullName || 'profile')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return new File([bytes], `${safeSlug || 'manual'}-profile.pdf`, {
    type: 'application/pdf',
  });
}
