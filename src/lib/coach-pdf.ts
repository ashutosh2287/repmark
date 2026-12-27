function pdfText(value: string) {
  return value.normalize("NFKC")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2022/g, "-");
}

export async function downloadCoachPdf(article: HTMLElement) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const left = 17;
  const width = 176;
  let y = 29;

  function ensureSpace(height: number) {
    if (y + height > 279) {
      pdf.addPage();
      y = 29;
    }
  }

  function write(value: string, size = 11, bold = false, indent = 0, color: [number,number,number] = [36,39,45], spacing = 2) {
    const cleaned = pdfText(value).trim();
    if (!cleaned) return;
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    const lineHeight = size * 0.43 + 0.7;
    const lines = pdf.splitTextToSize(cleaned, width - indent) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight);
      pdf.text(line, left + indent, y);
      y += lineHeight;
    }
    y += spacing;
  }

  function writeTable(table: HTMLTableElement) {
    const header = Array.from(table.tHead?.rows || []).map(row => Array.from(row.cells).map(cell => pdfText(cell.innerText)));
    const body = Array.from(table.tBodies).flatMap(section => Array.from(section.rows).map(row => Array.from(row.cells).map(cell => pdfText(cell.innerText))));
    if (!body.length) return;
    ensureSpace(24);
    const workoutColumns = header[0]?.map(cell => cell.toLowerCase().trim()).join("|") === "exercise|sets|reps|rest";
    autoTable(pdf, {
      startY: y,
      head: header,
      body,
      margin: { left, right: left, top: 29, bottom: 18 },
      theme: "striped",
      styles: { font: "helvetica", fontSize: 10, cellPadding: 1.7, overflow: "linebreak", textColor: [36,39,45], lineColor: [226,228,232], lineWidth: 0.15 },
      columnStyles: workoutColumns ? { 0: { cellWidth: 80 }, 1: { cellWidth: 20 }, 2: { cellWidth: 49 }, 3: { cellWidth: 27 } } : {},
      headStyles: { fillColor: [39,42,48], textColor: [255,255,255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [247,248,250] },
      showHead: "everyPage",
      rowPageBreak: "avoid",
    });
    const tablePdf = pdf as typeof pdf & { lastAutoTable?: { finalY: number } };
    y = (tablePdf.lastAutoTable?.finalY || y) + 4;
  }

  function render(element: Element, indent = 0) {
    const tag = element.tagName.toLowerCase();
    if (tag === "table") { writeTable(element as HTMLTableElement); return; }
    if (/^h[1-6]$/.test(tag)) {
      ensureSpace(25);
      y += 2;
      write(element.textContent || "", tag === "h1" ? 18 : tag === "h2" ? 16 : 13, true, indent, [184,76,14]);
      return;
    }
    if (tag === "ul" || tag === "ol") {
      Array.from(element.children).forEach((item,index) => {
        const main = Array.from(item.childNodes).filter(node => !(node instanceof Element && /^(UL|OL)$/.test(node.tagName))).map(node => node.textContent || "").join("").trim();
        write((tag === "ol" ? `${index+1}. ` : "- ") + main, 11, false, indent + 3, [36,39,45], 1);
        Array.from(item.children).filter(child => /^(UL|OL)$/.test(child.tagName)).forEach(child => render(child,indent+6));
      });
      return;
    }
    if (tag === "p" || tag === "pre" || tag === "blockquote") {
      const emphasized = tag === "p" && element.childNodes.length === 1 && element.firstElementChild?.tagName === "STRONG";
      write((element as HTMLElement).innerText || element.textContent || "", emphasized ? 15 : 11, emphasized, indent);
      return;
    }
    if (tag === "hr") { ensureSpace(7); pdf.setDrawColor(226,228,232); pdf.line(left,y,left+width,y); y += 7; return; }
    Array.from(element.children).forEach(child => render(child,indent));
  }

  Array.from(article.children).forEach(child => render(child));
  const total = pdf.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica","bold"); pdf.setTextColor(30,32,36); pdf.setFontSize(15); pdf.text("Repmark",left,15);
    pdf.setTextColor(184,76,14); pdf.setFontSize(10); pdf.text("COACH / TRAINING PLAN",left+25,15);
    pdf.setDrawColor(249,115,22); pdf.setLineWidth(0.6); pdf.line(left,20,left+width,20);
    pdf.setFont("helvetica","normal"); pdf.setTextColor(103,108,119); pdf.setFontSize(9);
    pdf.text(new Date().toLocaleDateString("en-GB"),left,289);
    pdf.text(`Page ${page} of ${total}`,left+width,289,{align:"right"});
  }
  const title = article.querySelector("h1,h2,h3,p > strong")?.textContent || "coach-plan";
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70);
  pdf.save(`repmark-${slug || "coach-plan"}.pdf`);
}
