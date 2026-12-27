import pptxgen from 'pptxgenjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(here, 'Smart-Bill-Analyzer-GenAI-Agentic-AI.pptx');
const sampleBill = path.join(here, '../frontend/public/samples/electricity.png');

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'V. Phani Kumar; S.Surya Teja Reddy';
pptx.subject = 'Smart Bill Analyzer project presentation';
pptx.title = 'Smart Bill Analyzer: Generative and Agentic AI';
pptx.company = 'Smart Bill Analyzer';
pptx.lang = 'en-US';
pptx.theme = {
  headFontFace: 'Barlow',
  bodyFontFace: 'Inter',
  lang: 'en-US',
};
pptx.defineSlideMaster({
  title: 'PAPER',
  background: { color: 'F6F7EB' },
  objects: [
    { line: { x: 0.62, y: 7.02, w: 12.08, h: 0, line: { color: 'B7B8AB', width: 0.7 } } },
    { text: { text: 'SMART BILL ANALYZER', options: { x: 0.64, y: 7.08, w: 4.5, h: 0.18, fontFace: 'Inter', fontSize: 7.5, bold: true, color: '67685E', margin: 0, breakLine: false } } },
  ],
  slideNumber: { x: 12.2, y: 7.07, w: 0.48, h: 0.2, color: '67685E', fontFace: 'Inter', fontSize: 8, bold: true, margin: 0, align: 'right', text: '%d' },
  masterName: 'Paper',
});
pptx.defineSlideMaster({
  title: 'INK',
  background: { color: '000009' },
  objects: [
    { line: { x: 0.62, y: 7.02, w: 12.08, h: 0, line: { color: '48484D', width: 0.7 } } },
    { text: { text: 'SMART BILL ANALYZER', options: { x: 0.64, y: 7.08, w: 4.5, h: 0.18, fontFace: 'Inter', fontSize: 7.5, bold: true, color: 'B7B8AB', margin: 0 } } },
  ],
  slideNumber: { x: 12.2, y: 7.07, w: 0.48, h: 0.2, color: 'B7B8AB', fontFace: 'Inter', fontSize: 8, bold: true, margin: 0, align: 'right', text: '%d' },
  masterName: 'Ink',
});

const C = {
  black: '000009', ivory: 'F6F7EB', yellow: 'FFFC31', muted: '67685E',
  mid: '9C9D91', line: 'B7B8AB', darkLine: '48484D', white: 'FFFFFF',
  tint: 'E7E8DA', darkSurface: '111116',
};
const F = { head: 'Barlow', body: 'Inter' };
const S = pptx.ShapeType;

function addText(slide, text, x, y, w, h, options = {}) {
  slide.addText(text, {
    x, y, w, h, margin: 0, breakLine: false, valign: 'mid',
    fontFace: F.body, fontSize: 13, color: C.black, fit: 'shrink',
    paraSpaceAfterPt: 0, lineSpacingMultiple: 1.04, ...options,
  });
}

function rect(slide, x, y, w, h, fill, line = fill, radius = false) {
  slide.addShape(radius ? S.roundRect : S.rect, {
    x, y, w, h,
    rectRadius: 0.05,
    fill: { color: fill },
    line: { color: line, transparency: line === fill ? 100 : 0, width: 0.8 },
  });
}

function rule(slide, x, y, w, color = C.line, width = 0.8) {
  slide.addShape(S.line, { x, y, w, h: 0, line: { color, width } });
}

function verticalRule(slide, x, y, h, color = C.line, width = 0.8) {
  slide.addShape(S.line, { x, y, w: 0, h, line: { color, width } });
}

function header(slide, number, title, dark = false) {
  const fg = dark ? C.ivory : C.black;
  addText(slide, `PROJECT STUDY     ${String(number).padStart(2, '0')}`, 0.66, 0.38, 4.8, 0.22,
    { fontSize: 8.5, bold: true, color: dark ? C.yellow : C.muted, charSpacing: 0.5 });
  addText(slide, title, 0.64, 0.78, 12.0, 0.64,
    { fontFace: F.head, fontSize: 31, bold: true, color: fg });
  rect(slide, 0.65, 1.55, 0.55, 0.045, C.yellow);
}

function sectionLabel(slide, text, x, y, w, dark = false) {
  addText(slide, text.toUpperCase(), x, y, w, 0.2,
    { fontSize: 8.5, bold: true, color: dark ? C.yellow : C.muted, charSpacing: 0.35 });
}

function numberedStep(slide, n, title, body, x, y, w, dark = false) {
  const fg = dark ? C.ivory : C.black;
  addText(slide, String(n).padStart(2, '0'), x, y, 0.4, 0.26,
    { fontFace: F.head, fontSize: 16, bold: true, color: dark ? C.yellow : C.muted });
  addText(slide, title, x, y + 0.42, w, 0.3,
    { fontSize: 13, bold: true, color: fg });
  addText(slide, body, x, y + 0.85, w, 0.8,
    { fontSize: 10.5, color: dark ? C.line : C.muted, valign: 'top', breakLine: false });
}

// 1. Title page
{
  const slide = pptx.addSlide('INK');
  rect(slide, 0.66, 0.42, 0.12, 0.12, C.yellow);
  addText(slide, 'PROJECT PRESENTATION', 0.91, 0.36, 4.4, 0.24,
    { fontSize: 9, bold: true, color: C.ivory, charSpacing: 0.5 });
  addText(slide, 'SMART BILL\nANALYZER', 0.76, 1.23, 6.8, 1.55,
    { fontFace: F.head, fontSize: 48, bold: true, color: C.ivory, breakLine: false, valign: 'mid', lineSpacingMultiple: 0.94 });
  rect(slide, 0.78, 3.05, 0.72, 0.055, C.yellow);
  addText(slide, 'Generative AI and agentic AI\nfor clearer bill understanding', 0.79, 3.35, 5.8, 0.9,
    { fontSize: 17, bold: true, color: C.ivory, breakLine: false, valign: 'top' });
  sectionLabel(slide, 'Presented by', 0.8, 5.04, 2.4, true);
  addText(slide, 'V. Phani Kumar', 0.8, 5.42, 2.6, 0.27, { fontSize: 12, bold: true, color: C.ivory });
  addText(slide, 'Regd.No: 24501a05p3', 3.46, 5.42, 2.55, 0.27, { fontSize: 10, color: C.line });
  rule(slide, 0.8, 5.86, 5.35, C.darkLine);
  addText(slide, 'S.Surya Teja Reddy', 0.8, 6.08, 2.6, 0.27, { fontSize: 12, bold: true, color: C.ivory });
  addText(slide, 'Regd.No: 24501a05k1', 3.46, 6.08, 2.55, 0.27, { fontSize: 10, color: C.line });
  slide.addImage({ path: sampleBill, x: 7.64, y: 0.72, w: 4.96, h: 5.92, sizing: 'contain' });
  addText(slide, 'A real sample statement from the project', 7.66, 6.63, 4.7, 0.2,
    { fontSize: 8.5, color: C.line, italic: true, align: 'center' });
}

// 2. Product context
{
  const slide = pptx.addSlide('PAPER');
  header(slide, 2, 'From a long statement to a clear answer');
  addText(slide, 'Bills combine totals, dates, service charges, taxes and adjustments. The project turns that information into structured details people can review.',
    0.68, 1.94, 4.0, 1.23, { fontFace: F.head, fontSize: 19, bold: true, valign: 'top', breakLine: false });
  addText(slide, 'The aim is not to make a financial decision for the user. It is to make the bill easier to inspect and question.',
    0.68, 3.55, 3.82, 0.78, { fontSize: 11.5, color: C.muted, valign: 'top' });
  sectionLabel(slide, 'A reviewable workflow', 5.0, 1.97, 3.2);
  rule(slide, 5.07, 2.7, 7.28, C.mid, 1.1);
  const stages = [
    ['Receive', 'PDF, image or\npasted text'],
    ['Extract', 'Local parsing with\noptional model help'],
    ['Check', 'Totals, line items\nand findings'],
    ['Explain', 'Answers with\nbill sources'],
  ];
  stages.forEach(([title, body], i) => {
    const x = 5.04 + i * 2.38;
    rect(slide, x, 2.58, 0.22, 0.22, i === 2 ? C.yellow : C.black);
    addText(slide, String(i + 1).padStart(2, '0'), x, 3.03, 0.46, 0.24,
      { fontFace: F.head, fontSize: 14, bold: true, color: C.muted });
    addText(slide, title, x, 3.45, 1.9, 0.3, { fontSize: 13, bold: true });
    addText(slide, body, x, 3.89, 2.13, 0.62, { fontSize: 10, color: C.muted, valign: 'top' });
  });
  rule(slide, 5.03, 5.05, 7.33, C.line);
  addText(slide, 'Human review remains part of the process, especially when a charge or extracted field is uncertain.',
    5.04, 5.34, 7.22, 0.55, { fontSize: 12, bold: true });
}

// 3. GenAI extraction
{
  const slide = pptx.addSlide('INK');
  header(slide, 3, 'GenAI helps structure bill text', true);
  addText(slide, 'An optional model pass reads extracted statement text and returns fields in a constrained JSON format.',
    0.72, 1.98, 4.02, 1.02, { fontFace: F.head, fontSize: 20, bold: true, color: C.ivory, valign: 'top' });
  addText(slide, 'This is a parsing aid, not a source of truth. The original statement remains the reference.',
    0.74, 3.43, 3.75, 0.75, { fontSize: 11, color: C.line, valign: 'top' });
  sectionLabel(slide, 'Information returned', 0.76, 4.66, 3.2, true);
  addText(slide, 'Provider and service\nBilling period and currency\nTotal and charge details\nCustomer fields when present',
    0.77, 5.02, 3.55, 1.14, { fontSize: 11, color: C.ivory, breakLine: false, valign: 'top', lineSpacingMultiple: 1.17 });

  verticalRule(slide, 4.78, 2.04, 4.34, C.darkLine);
  sectionLabel(slide, 'Example structured result', 5.24, 2.08, 3.5, true);
  const jsonRows = [
    ['billType', 'electricity'], ['currency', 'INR'], ['totalAmount', '1650'], ['charges', '6 line items'],
  ];
  jsonRows.forEach(([key, value], i) => {
    const y = 2.67 + i * 0.78;
    addText(slide, key, 5.28, y, 2.25, 0.34, { fontFace: 'Noto Sans Mono', fontSize: 12, color: C.line });
    addText(slide, value, 8.04, y, 2.65, 0.34, { fontSize: 12, bold: true, color: C.ivory });
    rule(slide, 5.28, y + 0.53, 5.3, C.darkLine);
  });
  rect(slide, 10.92, 2.53, 0.07, 2.81, C.yellow);
  addText(slide, 'MODEL\nOUTPUT', 11.2, 2.55, 1.22, 0.82,
    { fontFace: F.head, fontSize: 17, bold: true, color: C.yellow, breakLine: false, valign: 'top' });
  addText(slide, 'Validated before it is used', 11.2, 3.69, 1.3, 0.82,
    { fontSize: 9.5, color: C.ivory, valign: 'top' });
}

// 4. Guardrails and fallback
{
  const slide = pptx.addSlide('PAPER');
  header(slide, 4, 'Validation keeps model output in check');
  addText(slide, 'A generated response is accepted only after ordinary application checks.',
    0.7, 1.92, 5.2, 0.52, { fontSize: 13, bold: true, color: C.muted });
  const checks = [
    ['01', 'Shape', 'Required fields and data types are checked.'],
    ['02', 'Values', 'Dates, amounts and categories are validated.'],
    ['03', 'Reconcile', 'Line items are compared with the reported total.'],
    ['04', 'Recover', 'Provider errors return to local analysis.'],
  ];
  checks.forEach(([n, title, body], i) => {
    const y = 2.75 + i * 0.86;
    addText(slide, n, 0.74, y, 0.45, 0.3, { fontFace: F.head, fontSize: 17, bold: true, color: C.muted });
    addText(slide, title, 1.42, y, 1.55, 0.3, { fontSize: 12, bold: true });
    addText(slide, body, 3.1, y, 4.88, 0.34, { fontSize: 10.5, color: C.muted });
    rule(slide, 1.42, y + 0.55, 6.56, C.line);
  });
  verticalRule(slide, 8.55, 2.15, 3.85, C.mid);
  rect(slide, 9.07, 2.23, 3.18, 0.06, C.yellow);
  addText(slide, 'If a model response fails', 9.08, 2.65, 3.18, 0.37,
    { fontFace: F.head, fontSize: 19, bold: true });
  addText(slide, 'The system can continue with its deterministic parser and analysis rules. This supports availability, but it does not guarantee that every local extraction is correct.',
    9.08, 3.29, 3.18, 1.58, { fontSize: 11, color: C.muted, valign: 'top' });
  addText(slide, 'AI is optional. Source review is still needed.', 9.08, 5.33, 3.18, 0.56,
    { fontSize: 11, bold: true });
}

// 5. Agentic AI
{
  const slide = pptx.addSlide('INK');
  header(slide, 5, 'Agentic AI turns questions into bounded actions', true);
  addText(slide, 'The model may select an operation. Application code controls the data scope and performs the calculations.',
    0.72, 1.9, 8.4, 0.53, { fontSize: 12, color: C.line });
  const steps = [
    ['Question', 'User asks about\na bill or charge'],
    ['Retrieve', 'Search relevant\nowned bill evidence'],
    ['Use a tool', 'Compare, summarize\nor list findings'],
    ['Respond', 'Explain results and\nshow supporting bills'],
  ];
  const startX = 0.74;
  steps.forEach(([title, body], i) => {
    const x = startX + i * 3.05;
    if (i > 0) rule(slide, x - 2.23, 3.12, 1.9, C.darkLine, 1.2);
    addText(slide, String(i + 1).padStart(2, '0'), x, 2.63, 0.48, 0.28,
      { fontFace: F.head, fontSize: 16, bold: true, color: C.yellow });
    addText(slide, title, x, 3.2, 2.4, 0.34, { fontSize: 14, bold: true, color: C.ivory });
    addText(slide, body, x, 3.74, 2.52, 0.77, { fontSize: 10.5, color: C.line, valign: 'top' });
  });
  rule(slide, 0.77, 4.96, 11.87, C.darkLine);
  sectionLabel(slide, 'Bounded operations in this project', 0.78, 5.27, 4.3, true);
  const tools = [
    ['Search', 'search_bills'], ['Details', 'get_bill_details'], ['Compare', 'compare_bills'],
    ['Findings', 'list_findings'], ['Spending', 'get_spending_summary'],
  ];
  tools.forEach(([label, name], i) => {
    const x = 0.79 + i * 2.47;
    addText(slide, label, x, 5.72, 1.4, 0.25, { fontSize: 10, bold: true, color: C.ivory });
    addText(slide, name, x, 6.08, 2.25, 0.3, { fontSize: 8.2, color: C.line, fit: 'shrink' });
  });
}

// 6. Evaluation and limitations
{
  const slide = pptx.addSlide('PAPER');
  header(slide, 6, 'What the current checks show');
  sectionLabel(slide, 'Verified in the repository', 0.72, 1.99, 3.5);
  addText(slide, '25', 0.72, 2.38, 1.45, 0.84, { fontFace: F.head, fontSize: 50, bold: true });
  addText(slide, 'backend tests pass', 2.1, 2.75, 2.5, 0.34, { fontSize: 14, bold: true });
  rule(slide, 0.74, 3.56, 4.05, C.mid);
  const verified = [
    'Synthetic bills and expected totals',
    'Retrieval results and source identifiers',
    'Mocked provider success and fallback paths',
    'Sample PDF extraction and reconciliation',
  ];
  verified.forEach((text, i) => {
    const y = 3.91 + i * 0.48;
    addText(slide, String(i + 1).padStart(2, '0'), 0.77, y, 0.42, 0.24,
      { fontFace: F.head, fontSize: 12, bold: true, color: C.muted });
    addText(slide, text, 1.34, y, 3.76, 0.27, { fontSize: 10.5 });
  });
  verticalRule(slide, 5.47, 2.03, 4.34, C.mid);
  sectionLabel(slide, 'Not established yet', 5.98, 1.99, 3.5);
  addText(slide, 'Perfect accuracy', 5.98, 2.4, 4.1, 0.53,
    { fontFace: F.head, fontSize: 24, bold: true });
  addText(slide, 'The tests use synthetic data and mocked provider responses. They do not prove live model quality, real-world error rates or performance across every bill format.',
    5.99, 3.13, 5.56, 1.02, { fontSize: 11, color: C.muted, valign: 'top' });
  rule(slide, 5.99, 4.47, 5.62, C.line);
  sectionLabel(slide, 'Next evaluation', 5.99, 4.79, 2.8);
  addText(slide, 'Compare extracted fields against a manually reviewed set of varied statements. Report field-level accuracy, missed charges and incorrect totals before making a reliability claim.',
    5.99, 5.17, 5.65, 1.1, { fontSize: 11, bold: true, valign: 'top' });
}

// 7. Tools and frameworks
{
  const slide = pptx.addSlide('INK');
  header(slide, 7, 'Tools and frameworks used', true);
  addText(slide, 'Implemented application stack', 0.72, 1.91, 5.6, 0.4,
    { fontFace: F.head, fontSize: 20, bold: true, color: C.ivory });
  const rows = [
    ['Web interface', 'React, TypeScript, Vite, Tailwind CSS'],
    ['Navigation and requests', 'React Router, Axios'],
    ['Charts and icons', 'Recharts, Lucide'],
    ['API and storage', 'Python standard library, SQLite'],
    ['Document extraction', 'Poppler pdftotext; optional Tesseract and ImageMagick'],
    ['Model integration', 'Optional OpenAI-compatible chat completions provider'],
  ];
  rows.forEach(([label, value], i) => {
    const y = 2.53 + i * 0.58;
    addText(slide, label, 0.76, y, 2.42, 0.28, { fontSize: 10, bold: true, color: C.yellow });
    addText(slide, value, 3.22, y, 5.82, 0.31, { fontSize: 10.5, color: C.ivory });
    rule(slide, 0.76, y + 0.42, 8.3, C.darkLine);
  });
  verticalRule(slide, 9.41, 2.02, 4.53, C.darkLine);
  sectionLabel(slide, 'Planned deployment', 9.82, 2.08, 2.5, true);
  addText(slide, 'Cloudflare Pages\nVPS-hosted Python API\nPostgreSQL adapter\nPrometheus and Grafana',
    9.83, 2.51, 2.68, 1.53, { fontSize: 11, bold: true, color: C.ivory, valign: 'top', lineSpacingMultiple: 1.18 });
  rect(slide, 9.84, 4.43, 2.58, 0.06, C.yellow);
  addText(slide, 'These hosting changes are plans, not current repository capabilities. The API currently uses SQLite and exposes a health endpoint, not Prometheus metrics.',
    9.84, 4.8, 2.65, 1.36, { fontSize: 9.4, color: C.line, valign: 'top' });
}

// 8. Conclusion
{
  const slide = pptx.addSlide('INK');
  header(slide, 8, 'Conclusion', true);
  addText(slide, 'Useful AI is\nreviewable AI.', 0.78, 2.02, 6.6, 1.45,
    { fontFace: F.head, fontSize: 39, bold: true, color: C.ivory, breakLine: false });
  rect(slide, 0.8, 3.76, 0.72, 0.055, C.yellow);
  addText(slide, 'Smart Bill Analyzer combines optional generative extraction with an agent that retrieves bill evidence and calls bounded tools. Deterministic checks, citations and human review help keep the result understandable.',
    0.81, 4.16, 6.45, 1.25, { fontSize: 13, color: C.ivory, valign: 'top' });
  verticalRule(slide, 8.04, 2.02, 3.8, C.darkLine);
  sectionLabel(slide, 'Project principle', 8.55, 2.1, 2.6, true);
  addText(slide, 'Parse the bill.\nCheck the result.\nExplain the evidence.', 8.55, 2.61, 3.75, 1.36,
    { fontFace: F.head, fontSize: 23, bold: true, color: C.ivory, breakLine: false, lineSpacingMultiple: 1.14 });
  addText(slide, 'People make the final decision.', 8.56, 4.43, 3.6, 0.36,
    { fontSize: 11, bold: true, color: C.yellow });
  addText(slide, 'Thank you', 0.82, 6.15, 3.0, 0.4,
    { fontFace: F.head, fontSize: 20, bold: true, color: C.yellow });
}

await pptx.writeFile({ fileName: output, compression: true });
console.log(`Created ${output} with ${pptx._slides.length} slides`);
