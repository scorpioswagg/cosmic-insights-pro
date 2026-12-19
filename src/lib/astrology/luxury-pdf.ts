import { jsPDF } from "jspdf";
import type { ChartCalculation } from "./types";

export interface GeneratedReport {
  reportId: string;
  title: string;
  markdown: string;
  generatedAt: string;
}

const GOLD: [number, number, number] = [176, 141, 66];
const GOLD_SOFT: [number, number, number] = [212, 175, 96];
const INK: [number, number, number] = [28, 28, 46];
const BODY: [number, number, number] = [46, 46, 66];
const MUTED: [number, number, number] = [120, 120, 140];
const MIDNIGHT: [number, number, number] = [14, 16, 42];

function fmtDeg(d: number) {
  const deg = Math.floor(d);
  const min = Math.round((d - deg) * 60);
  return `${deg}\u00B0${String(min).padStart(2, "0")}'`;
}

/** Convert glyphs + soft-break long tokens so text never runs off the page. */
function normalizePdfText(value: string): string {
  return value
    .replace(/☌/g, "conjunction").replace(/□/g, "square").replace(/△/g, "trine").replace(/☍/g, "opposition")
    .replace(/⚹/g, "sextile").replace(/⚻/g, "quincunx").replace(/℞/g, "(Rx)").replace(/[✦✧✶✷✹✺✵✸]/g, "*")
    .replace(/∞/g, "infinity").replace(/♀/g, "Venus").replace(/♂/g, "Mars").replace(/☾/g, "Moon").replace(/☉/g, "Sun")
    .replace(/☿/g, "Mercury").replace(/♃/g, "Jupiter").replace(/♄/g, "Saturn").replace(/♅/g, "Uranus")
    .replace(/♆/g, "Neptune").replace(/♇/g, "Pluto").replace(/☊/g, "North Node").replace(/☋/g, "South Node")
    .replace(/[♜⚒⚔⚖⚯⌂◇♧☷]/g, "*").replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/→/g, "->").replace(/←/g, "<-")
    .replace(/(\S{48})(?=\S)/g, "$1\u200b");
}

function buildLuxuryReportDoc(
  report: GeneratedReport,
  chart: ChartCalculation,
  partnerChart?: ChartCalculation | null,
): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 64;
  const maxW = pageW - margin * 2;
  let y = margin;
  let chapterIndex = 0;

  const setColor = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: [number, number, number]) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: [number, number, number]) => doc.setDrawColor(c[0], c[1], c[2]);

  const newPage = () => { doc.addPage(); y = margin; };
  const ensureSpace = (needed: number) => { if (y + needed > pageH - margin - 40) newPage(); };

  const writeText = (
    text: string,
    size: number,
    opts: { bold?: boolean; italic?: boolean; color?: [number, number, number]; gap?: number; align?: "left" | "center" | "right"; x?: number; maxWidth?: number } = {},
  ) => {
    const style = opts.bold && opts.italic ? "bolditalic" : opts.bold ? "bold" : opts.italic ? "italic" : "normal";
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    setColor(opts.color ?? BODY);
    const w = opts.maxWidth ?? maxW;
    const safeText = normalizePdfText(text);
    const lines = doc.splitTextToSize(safeText, w) as string[];
    const lh = size * 1.4;
    for (const ln of lines) {
      ensureSpace(lh);
      const x = opts.align === "center" ? pageW / 2 : opts.align === "right" ? pageW - margin : opts.x ?? margin;
      doc.text(ln, x, y, { align: opts.align ?? "left" });
      y += lh;
    }
    y += opts.gap ?? 4;
  };

  const hr = (color: [number, number, number] = GOLD_SOFT, thickness = 0.6) => {
    ensureSpace(12);
    setDraw(color);
    doc.setLineWidth(thickness);
    doc.line(margin, y, pageW - margin, y);
    y += 12;
  };

  const calloutBox = (label: string, body: string) => {
    const padding = 10;
    const safeBody = normalizePdfText(body);
    const safeLabel = normalizePdfText(label.toUpperCase());
    const bodyLines = doc.splitTextToSize(safeBody, maxW - padding * 2) as string[];
    const labelLines = doc.splitTextToSize(safeLabel, maxW - padding * 2) as string[];
    const boxH = padding * 2 + labelLines.length * 12 + 6 + bodyLines.length * 14;
    ensureSpace(boxH + 8);
    setFill([250, 246, 232]);
    setDraw(GOLD_SOFT);
    doc.setLineWidth(0.6);
    doc.roundedRect(margin, y, maxW, boxH, 6, 6, "FD");
    setFill(GOLD);
    doc.rect(margin, y, 3, boxH, "F");
    const startY = y;
    y += padding + 10;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    setColor(GOLD);
    for (const ln of labelLines) { doc.text(ln, margin + padding + 6, y); y += 12; }
    y += 4;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(11);
    setColor(INK);
    for (const ln of bodyLines) { doc.text(ln, margin + padding + 6, y); y += 14; }
    y = startY + boxH + 10;
  };

  const writeNatalSnapshot = (c: ChartCalculation, title: string) => {
    writeText(title, 22, { bold: true, color: GOLD, gap: 6 });
    hr();
    writeText("Every insight in this reading is drawn from the exact placements below. Nothing is invented.", 10, { italic: true, color: MUTED, gap: 12 });
    writeText("Birth Data", 13, { bold: true, color: INK, gap: 4 });
    writeText(`Name: ${c.input.name}`, 11);
    writeText(`Date & Time: ${c.input.date} at ${c.input.timeUnknown ? "unknown" : c.input.time}`, 11);
    writeText(`Location: ${c.input.place}`, 11);
    writeText(`Timezone: ${c.input.timezone}`, 11, { gap: 12 });
    writeText("Angles", 13, { bold: true, color: INK, gap: 4 });
    writeText(`Ascendant: ${c.ascendant.toFixed(2)}\u00B0`, 11);
    writeText(`Midheaven: ${c.midheaven.toFixed(2)}\u00B0`, 11, { gap: 12 });
    writeText("Planets & Points", 13, { bold: true, color: INK, gap: 6 });
    for (const b of c.bodies) {
      const house = b.house ? ` \u00B7 House ${b.house}` : "";
      const retro = b.retrograde ? " \u211E" : "";
      writeText(`${b.name.padEnd(12, " ")}  ${b.sign} ${fmtDeg(b.signDegree)}${house}${retro}`, 10.5, { color: BODY, gap: 1 });
    }
  };

  const drawChartWheel = (
    c: ChartCalculation,
    title: string,
    centerX = pageW / 2,
    centerY = pageH / 2 + 18,
    outerRadius = 195,
    showHeading = true,
  ) => {
    const zodiacInner = outerRadius * 0.82;
    const houseInner = outerRadius * 0.60;
    const aspectRadius = outerRadius * 0.53;
    const planetRadius = outerRadius * 0.70;
    const toAngle = (longitude: number) => {
      const degrees = ((180 - (longitude - c.ascendant)) % 360 + 360) % 360;
      return (degrees * Math.PI) / 180;
    };
    const point = (longitude: number, radius: number): [number, number] => {
      const a = toAngle(longitude);
      return [centerX + radius * Math.cos(a), centerY - radius * Math.sin(a)];
    };
    const signNames = [
      "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
      "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
    ];
    const signShort = ["ARI", "TAU", "GEM", "CAN", "LEO", "VIR", "LIB", "SCO", "SAG", "CAP", "AQU", "PIS"];
    const elementColors: Record<string, [number, number, number]> = {
      Aries: [177, 88, 65], Leo: [177, 88, 65], Sagittarius: [177, 88, 65],
      Taurus: [93, 126, 89], Virgo: [93, 126, 89], Capricorn: [93, 126, 89],
      Gemini: [88, 125, 153], Libra: [88, 125, 153], Aquarius: [88, 125, 153],
      Cancer: [104, 105, 161], Scorpio: [104, 105, 161], Pisces: [104, 105, 161],
    };
    const bodyShort: Record<string, string> = {
      Sun: "SU", Moon: "MO", Mercury: "ME", Venus: "VE", Mars: "MA",
      Jupiter: "JU", Saturn: "SA", Uranus: "UR", Neptune: "NE", Pluto: "PL",
      Chiron: "CH", "North Node": "NN", "South Node": "SN", Lilith: "LI",
      "Part of Fortune": "PF", Vertex: "VX",
    };

    if (showHeading) {
      writeText(title, 22, { bold: true, color: GOLD, align: "center", gap: 5 });
      writeText(c.input.name + "  ·  " + c.input.date + (c.input.timeUnknown ? " · birth time unknown" : " · " + c.input.time), 10, { color: MUTED, align: "center", gap: 8 });
      hr();
    }

    setFill(MIDNIGHT);
    doc.circle(centerX, centerY, outerRadius + 8, "F");
    setDraw(GOLD);
    doc.setLineWidth(1.1);
    doc.circle(centerX, centerY, outerRadius + 8, "S");
    setDraw(GOLD_SOFT);
    doc.setLineWidth(0.45);
    doc.circle(centerX, centerY, outerRadius, "S");
    doc.circle(centerX, centerY, zodiacInner, "S");
    doc.circle(centerX, centerY, houseInner, "S");
    doc.circle(centerX, centerY, aspectRadius, "S");

    for (let i = 0; i < 12; i++) {
      const longitude = i * 30;
      const [x1, y1] = point(longitude, outerRadius);
      const [x2, y2] = point(longitude, zodiacInner);
      setDraw([119, 101, 68]);
      doc.setLineWidth(0.55);
      doc.line(x1, y1, x2, y2);
      const [tx, ty] = point(longitude + 15, (outerRadius + zodiacInner) / 2);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(Math.max(6, outerRadius * 0.044));
      setColor(elementColors[signNames[i]]);
      doc.text(signShort[i], tx, ty + 2, { align: "center" });
    }

    c.houses.forEach((cusp, i) => {
      const [x1, y1] = point(cusp, zodiacInner);
      const [x2, y2] = point(cusp, houseInner);
      const angular = i === 0 || i === 3 || i === 6 || i === 9;
      setDraw(angular ? GOLD : [120, 111, 91]);
      doc.setLineWidth(angular ? 1.2 : 0.45);
      doc.line(x1, y1, x2, y2);
      const [tx, ty] = point(cusp + 3, houseInner * 0.88);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(Math.max(5.5, outerRadius * 0.032));
      setColor([218, 204, 174]);
      doc.text(String(i + 1), tx, ty + 2, { align: "center" });
    });

    const aspectColors: Record<string, [number, number, number]> = {
      Conjunction: [212, 175, 96],
      Opposition: [190, 95, 80],
      Square: [190, 95, 80],
      Trine: [103, 157, 173],
      Sextile: [118, 157, 119],
    };
    const major = new Set(["Conjunction", "Opposition", "Square", "Trine", "Sextile"]);
    c.aspects.filter((aspect) => major.has(aspect.type)).slice(0, 35).forEach((aspect) => {
      const first = c.bodies.find((body) => body.name === aspect.a);
      const second = c.bodies.find((body) => body.name === aspect.b);
      if (!first || !second) return;
      const [x1, y1] = point(first.longitude, aspectRadius);
      const [x2, y2] = point(second.longitude, aspectRadius);
      setDraw(aspectColors[aspect.type] ?? GOLD_SOFT);
      doc.setLineWidth(0.35);
      doc.line(x1, y1, x2, y2);
    });

    const visible = c.bodies
      .filter((body) => bodyShort[body.name] && Number.isFinite(body.longitude))
      .sort((a, b) => a.longitude - b.longitude);
    visible.forEach((body, index) => {
      const [px, py] = point(body.longitude, planetRadius);
      const labelRadius = planetRadius + (index % 2 === 0 ? outerRadius * 0.055 : -outerRadius * 0.025);
      const [tx, ty] = point(body.longitude, labelRadius);
      setDraw(GOLD_SOFT);
      doc.setLineWidth(0.35);
      const [lx, ly] = point(body.longitude, zodiacInner);
      doc.line(lx, ly, tx, ty);
      setFill([28, 30, 55]);
      setDraw(GOLD);
      doc.setLineWidth(0.65);
      doc.circle(px, py, Math.max(3, outerRadius * 0.018), "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(Math.max(5.5, outerRadius * 0.032));
      setColor([250, 233, 191]);
      doc.text(bodyShort[body.name] + (body.retrograde ? " Rx" : ""), tx, ty + 2, { align: "center" });
    });

    if (!c.input.timeUnknown) {
      const asc = c.bodies.find((body) => body.name === "Ascendant");
      const mc = c.bodies.find((body) => body.name === "Midheaven");
      const markers = [
        asc ? { label: "ASC", longitude: asc.longitude } : null,
        mc ? { label: "MC", longitude: mc.longitude } : null,
      ];
      markers.forEach((marker) => {
        if (!marker) return;
        const [x1, y1] = point(marker.longitude, outerRadius);
        const [x2, y2] = point(marker.longitude, outerRadius + 11);
        setDraw(GOLD);
        doc.setLineWidth(1.2);
        doc.line(x1, y1, x2, y2);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(Math.max(6, outerRadius * 0.034));
        setColor(GOLD_SOFT);
        doc.text(marker.label, x2, y2 - 2, { align: "center" });
      });
    }
  };

  // COVER
  setFill(MIDNIGHT);
  doc.rect(0, 0, pageW, pageH, "F");
  setDraw(GOLD);
  doc.setLineWidth(1.2);
  doc.line(margin, margin, pageW - margin, margin);
  doc.line(margin, pageH - margin, pageW - margin, pageH - margin);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(11);
  setColor(GOLD_SOFT);
  doc.text("THE COSMIC BLUEPRINT\u2122", pageW / 2, pageH / 2 - 120, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(18);
  setColor(GOLD);
  doc.text("*  *  *", pageW / 2, pageH / 2 - 90, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(32);
  setColor([245, 232, 196]);
  const titleLines = doc.splitTextToSize(report.title, maxW - 40) as string[];
  let ty = pageH / 2 - 40;
  for (const ln of titleLines) { doc.text(ln, pageW / 2, ty, { align: "center" }); ty += 38; }
  doc.setFont("helvetica", "italic");
  doc.setFontSize(13);
  setColor(GOLD_SOFT);
  doc.text(partnerChart ? "A personalized synastry reading" : "A personalized natal reading", pageW / 2, ty + 14, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  setColor([230, 220, 200]);
  doc.text("Prepared exclusively for", pageW / 2, pageH - 220, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  setColor([245, 232, 196]);
  const names = partnerChart ? `${chart.input.name}  &  ${partnerChart.input.name}` : chart.input.name;
  const nameLines = doc.splitTextToSize(names, maxW - 40) as string[];
  let ny = pageH - 195;
  for (const ln of nameLines) { doc.text(ln, pageW / 2, ny, { align: "center" }); ny += 22; }
  doc.setFont("helvetica", "italic");
  doc.setFontSize(10);
  setColor(GOLD_SOFT);
  doc.text(`${chart.input.date} \u00B7 ${chart.input.timeUnknown ? "birth time unknown" : chart.input.time} \u00B7 ${chart.input.place}`, pageW / 2, pageH - 155, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  setColor([180, 170, 150]);
  doc.text(`Generated ${new Date(report.generatedAt).toLocaleString()}`, pageW / 2, pageH - margin - 20, { align: "center" });

  // DEDICATION — founder letter is emailed, not printed in the PDF
  newPage();
  y = pageH / 2 - 60;
  writeText("For you \u2014", 14, { italic: true, color: MUTED, align: "center", gap: 12 });
  y += 10;
  writeText("May this reading meet you exactly where you are, and remind you of what you already carry.", 13, { italic: true, color: INK, align: "center", gap: 20, maxWidth: maxW - 80 });
  y += 10;
  writeText("*", 18, { color: GOLD, align: "center" });

  // NATAL SNAPSHOT(S)
  newPage();
  writeNatalSnapshot(chart, partnerChart ? "Natal Snapshot — Person A" : "Your Natal Snapshot");
  if (partnerChart) {
    newPage();
    writeNatalSnapshot(partnerChart, "Natal Snapshot — Person B");
  }

  // VISUAL CHART ATLAS — vector artwork stays crisp at any zoom level.
  newPage();
  drawChartWheel(chart, partnerChart ? "Natal Chart · Person A" : "Your Natal Chart");
  y = pageH / 2 + 18 + 195 + 25;
  writeText("The outer band shows zodiac signs; the numbered inner ring shows houses. Lines in the center are major aspects.", 9, { color: MUTED, align: "center", maxWidth: maxW - 20, gap: 8 });

  if (partnerChart) {
    newPage();
    drawChartWheel(partnerChart, "Natal Chart · Person B");
    y = pageH / 2 + 18 + 195 + 25;
    writeText("Partner chart for synastry comparison.", 9, { color: MUTED, align: "center", maxWidth: maxW - 20, gap: 8 });

    newPage();
    writeText("Synastry Overlay", 22, { bold: true, color: GOLD, align: "center", gap: 6 });
    hr();
    writeText("Both charts at a glance — Person A (left) and Person B (right).", 10, { color: MUTED, align: "center", gap: 12 });
    drawChartWheel(chart, chart.input.name, pageW * 0.29, pageH / 2 + 18, 112, false);
    drawChartWheel(partnerChart, partnerChart.input.name, pageW * 0.71, pageH / 2 + 18, 112, false);
    y = pageH / 2 + 18 + 112 + 30;
    writeText(chart.input.name + "  ·  " + partnerChart.input.name, 11, { color: GOLD, align: "center", gap: 4 });
  }

  const cleanInlineMarkdown = (value: string) => normalizePdfText(value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "$1")
    .replace(/(?<!_)_([^_]+)_(?!_)/g, "$1")
    .replace(/\\([\\|])/g, "$1")
    .trim());

  const parseTableCells = (line: string) => {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split(/(?<!\\)\|/).map((cell) => cleanInlineMarkdown(cell.replace(/\\\|/g, "|")));
  };

  const isTableDivider = (line: string) =>
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);

  const drawMarkdownTable = (rows: string[][]) => {
    if (!rows.length) return;
    const columnCount = Math.max(1, ...rows.map((row) => row.length));
    const colWidth = maxW / columnCount;
    const padding = 6;
    const fontSize = 8.5;
    const lineHeight = 11;
    const normalizedRows = rows.map((row) =>
      Array.from({ length: columnCount }, (_, index) => cleanInlineMarkdown(row[index] ?? "")),
    );
    normalizedRows.forEach((row, rowIndex) => {
      doc.setFont("helvetica", rowIndex === 0 ? "bold" : "normal");
      doc.setFontSize(fontSize);
      const wrapped = row.map((cell) =>
        doc.splitTextToSize(cell || " ", Math.max(24, colWidth - padding * 2)) as string[],
      );
      const rowHeight = Math.max(24, ...wrapped.map((lines) => lines.length * lineHeight + padding * 2));
      if (y + rowHeight > pageH - margin - 40) newPage();
      if (rowIndex === 0) {
        setFill([245, 239, 222]);
        doc.rect(margin, y, maxW, rowHeight, "F");
      }
      setDraw([218, 210, 192]);
      doc.setLineWidth(0.45);
      doc.rect(margin, y, maxW, rowHeight, "S");
      for (let col = 0; col < columnCount; col++) {
        const cellX = margin + col * colWidth;
        if (col > 0) doc.line(cellX, y, cellX, y + rowHeight);
        doc.setFont("helvetica", rowIndex === 0 ? "bold" : "normal");
        doc.setFontSize(fontSize);
        setColor(rowIndex === 0 ? INK : BODY);
        wrapped[col].forEach((line, lineIndex) => {
          doc.text(line, cellX + padding, y + padding + fontSize + lineIndex * lineHeight);
        });
      }
      y += rowHeight;
    });
    y += 8;
  };

  // Strip legacy founder letter from markdown (now email-only)
  let bodyMarkdown = report.markdown;
  {
    const founderRe = /^##\s*Letter from the Founder[\s\S]*?(?=^##\s)/m;
    bodyMarkdown = bodyMarkdown.replace(founderRe, "");
    if (/^##\s*Letter from the Founder/m.test(bodyMarkdown)) {
      bodyMarkdown = bodyMarkdown.replace(/^##\s*Letter from the Founder[\s\S]*/m, "");
    }
  }

  newPage();
  writeText("Your Reading", 22, { bold: true, color: GOLD, align: "center", gap: 8 });
  hr();
  const mdLines = bodyMarkdown.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < mdLines.length; i++) {
    const line = mdLines[i];
    if (!line.trim()) { y += 5; continue; }

    if (line.includes("|") && i + 1 < mdLines.length && isTableDivider(mdLines[i + 1])) {
      const rows: string[][] = [parseTableCells(line)];
      i += 2;
      while (i < mdLines.length && mdLines[i].trim() && mdLines[i].includes("|")) {
        rows.push(parseTableCells(mdLines[i]));
        i += 1;
      }
      i -= 1;
      drawMarkdownTable(rows);
      continue;
    }

    if (line.startsWith("## ")) {
      const title = cleanInlineMarkdown(line.slice(3));
      if (title === "Letter from the Founder" || title === "Your Natal Chart" || title === "Natal Charts" || title.startsWith("Natal Snapshot")) continue;
      chapterIndex += 1;
      if (y > margin + 8) newPage();
      writeText("Chapter " + String(chapterIndex).padStart(2, "0"), 9, { italic: true, color: GOLD, align: "center", gap: 3 });
      writeText("*", 12, { color: GOLD_SOFT, align: "center", gap: 5 });
      writeText(title, 20, { bold: true, color: INK, align: "center", gap: 8 });
      hr();
      continue;
    }

    if (line.startsWith("### ")) {
      ensureSpace(34);
      writeText(cleanInlineMarkdown(line.slice(4)), 13, { bold: true, color: GOLD, gap: 5 });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const clean = cleanInlineMarkdown(line.replace(/^\s*[-*]\s+/, ""));
      writeText("•  " + clean, 10.5, { color: BODY, gap: 2, maxWidth: maxW - 12, x: margin + 12 });
      continue;
    }

    if (line.startsWith("> ")) {
      const buf: string[] = [cleanInlineMarkdown(line.slice(2))];
      while (i + 1 < mdLines.length && mdLines[i + 1].startsWith("> ")) {
        i += 1;
        buf.push(cleanInlineMarkdown(mdLines[i].slice(2)));
      }
      calloutBox("Reflection", buf.join(" "));
      continue;
    }

    if (/^\s*[-*_]{3,}\s*$/.test(line)) {
      hr();
      continue;
    }

    const paragraph = [cleanInlineMarkdown(line)];
    while (
      i + 1 < mdLines.length &&
      mdLines[i + 1].trim() &&
      !/^(#{1,3}\s|>\s|\s*[-*]\s+)/.test(mdLines[i + 1]) &&
      !(mdLines[i + 1].includes("|") && i + 2 < mdLines.length && isTableDivider(mdLines[i + 2]))
    ) {
      i += 1;
      paragraph.push(cleanInlineMarkdown(mdLines[i]));
    }
    writeText(paragraph.join(" "), 10.5, { color: BODY, maxWidth: maxW, gap: 7 });
  }
  y += 20;
  ensureSpace(60);
  writeText("*  *  *", 16, { color: GOLD, align: "center", gap: 8 });
  writeText("End of reading", 10, { italic: true, color: MUTED, align: "center" });

  const total = doc.getNumberOfPages();
  for (let p = 2; p <= total; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    setColor(MUTED);
    doc.text(report.title, margin, pageH - 28);
    doc.text(`${p} of ${total}`, pageW - margin, pageH - 28, { align: "right" });
    setDraw(GOLD_SOFT);
    doc.setLineWidth(0.4);
    doc.line(margin, pageH - 38, pageW - margin, pageH - 38);
  }
  return doc;
}

export function downloadLuxuryReportPdf(
  report: GeneratedReport,
  chart: ChartCalculation,
  partnerChart?: ChartCalculation | null,
) {
  const doc = buildLuxuryReportDoc(report, chart, partnerChart);
  const safe = report.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const namePart = partnerChart
    ? `${chart.input.name}-${partnerChart.input.name}`.replace(/\s+/g, "-")
    : chart.input.name.replace(/\s+/g, "-");
  doc.save(`${safe}-${namePart}.pdf`);
}

export function buildLuxuryReportPdfBytes(
  report: GeneratedReport,
  chart: ChartCalculation,
  partnerChart?: ChartCalculation | null,
): Uint8Array {
  const doc = buildLuxuryReportDoc(report, chart, partnerChart);
  return new Uint8Array(doc.output("arraybuffer") as ArrayBuffer);
}
