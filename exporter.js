// Native Canvas 2D High-DPI Exhibition Specimen Exporter
// Logical canvas: 450x1125 (2:5) -> 1350x3375 @ 3x

const CARD_W = 450;
const CARD_H = 1125;

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isLightHex(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.54;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h, focalX = 50, focalY = 50, zoom = 1) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const imgRatio = iw / ih;
  const boxRatio = w / h;

  let drawW, drawH;
  if (imgRatio > boxRatio) {
    drawH = h * Math.max(zoom, 1);
    drawW = drawH * imgRatio;
  } else {
    drawW = w * Math.max(zoom, 1);
    drawH = drawW / imgRatio;
  }

  if (drawW < w) {
    drawW = w;
    drawH = w / imgRatio;
  }
  if (drawH < h) {
    drawH = h;
    drawW = h * imgRatio;
  }

  const dx = x + (w - drawW) * (focalX / 100);
  const dy = y + (h - drawH) * (focalY / 100);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const chars = Array.from(text || '');
  const lines = [];
  let current = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push(current);
      current = '';
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch === ' ' ? '' : ch;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && chars.join('').length > lines.join('').length + 1) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

function drawSectionHeader(ctx, x, y, width, cnText, enText, pt, fontSans, fontMono) {
  ctx.save();
  roundRectPath(ctx, x, y - 9, 3, 11, 1.5);
  ctx.fillStyle = pt.accent;
  ctx.fill();

  ctx.font = `700 11px ${fontSans}`;
  ctx.fillStyle = pt.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(cnText, x + 9, y);

  ctx.font = `500 8.5px ${fontMono}`;
  ctx.fillStyle = pt.textMuted;
  ctx.textAlign = 'right';
  ctx.fillText(enText.toUpperCase(), x + width, y);
  ctx.restore();
}

export async function renderCardToCanvas(card, resolvedImages, scale = 3) {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W * scale;
  canvas.height = CARD_H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const pt = card.paletteTheme;
  const isLight = card.theme === 'light';
  const accentInk = isLightHex(pt.accent) ? '#14151C' : '#FFFFFF';
  const fontSerifCN = '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif';
  const fontSans = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", sans-serif';
  const fontMono = '"JetBrains Mono", "SF Mono", "Menlo", monospace';

  const padX = 18;
  const contentW = CARD_W - padX * 2; // 414px

  // 0. Base Canvas Background
  ctx.fillStyle = pt.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // 1. Full-bleed gradient hero (450 x 462)
  const heroH = 462;
  const mainSrc = resolvedImages.main || card.mainImage;
  const modelSpec = card.specs[0]?.value || 'Nano Banana';
  const styleSpec = card.specs[1]?.value || card.enTag;
  const fontNum = '"Cormorant Garamond", "Bodoni 72", "Didot", Georgia, serif';

  try {
    const heroImg = await loadImage(mainSrc);
    drawCoverImage(ctx, heroImg, 0, 0, CARD_W, heroH, card.heroFocalX, card.heroFocalY, card.heroZoom || 1);
  } catch (e) {
    ctx.fillStyle = pt.surface;
    ctx.fillRect(0, 0, CARD_W, heroH);
  }

  // Top scrim
  const topScrim = ctx.createLinearGradient(0, 0, 0, 90);
  topScrim.addColorStop(0, isLight ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0.30)');
  topScrim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, CARD_W, 90);

  // Bottom fade into card background
  const fadeH = 230;
  const fadeStart = heroH - fadeH;
  const botGrad = ctx.createLinearGradient(0, fadeStart, 0, heroH);
  botGrad.addColorStop(0, rgba(pt.bg, 0));
  botGrad.addColorStop(0.35, rgba(pt.bg, 0.30));
  botGrad.addColorStop(0.70, rgba(pt.bg, 0.82));
  botGrad.addColorStop(1, rgba(pt.bg, 1));
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, fadeStart, CARD_W, fadeH + 1);

  // Status dot only (top-left)
  ctx.save();
  ctx.shadowColor = pt.accent;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(24, 30, 4, 0, Math.PI * 2);
  ctx.fillStyle = pt.accent;
  ctx.fill();
  ctx.restore();

  // English tag (top-right, borderless text only)
  ctx.save();
  ctx.font = `600 9.5px ${fontMono}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1.2px';
  const enText = (card.enTag || '').toUpperCase();
  ctx.fillStyle = isLight ? '#2b2622' : 'rgba(255,255,255,0.94)';
  ctx.shadowColor = isLight ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 1;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(enText, CARD_W - 20, 30.5);
  ctx.restore();

  // Title + subtitle + italic index overlaid on hero bottom
  ctx.save();
  ctx.font = `900 30px ${fontSerifCN}`;
  ctx.fillStyle = pt.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (!isLight) {
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 2;
  }
  ctx.fillText(card.title, 20, heroH - 45);
  ctx.restore();

  ctx.save();
  ctx.font = `400 11.5px ${fontSans}`;
  ctx.fillStyle = pt.textSub;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(card.subtitle, 20, heroH - 20);

  ctx.font = `italic 400 52px ${fontNum}`;
  ctx.fillStyle = pt.accent;
  ctx.textAlign = 'right';
  ctx.fillText(card.id, CARD_W - 20, heroH - 19);
  ctx.restore();

  // 4. Diagonal Ribbon + Leader-Line Ruler Palette
  let y = heroH + 14 + 12;
  drawSectionHeader(ctx, padX, y, contentW, '色彩配方', 'COLOR FORMULA', pt, fontSans, fontMono);

  y += 9;
  const rH = 28;
  const slant = 12;
  const halfSlant = slant / 2;
  const totalPct = card.colors.reduce((sum, c) => sum + Number(c.pct || 0), 0) || 100;
  const bounds = [0];
  let acc = 0;
  for (let i = 0; i < card.colors.length; i++) {
    acc += (Number(card.colors[i].pct || 0) / totalPct) * contentW;
    bounds.push(acc);
  }
  bounds[bounds.length - 1] = contentW;

  // Draw clipped slanted polygons
  ctx.save();
  roundRectPath(ctx, padX, y, contentW, rH, 6);
  ctx.clip();

  for (let i = 0; i < card.colors.length; i++) {
    const c = card.colors[i];
    const x0 = padX + bounds[i];
    const x1 = padX + bounds[i + 1];
    const x0Top = i === 0 ? padX : x0 + halfSlant;
    const x0Bot = i === 0 ? padX : x0 - halfSlant;
    const x1Top = i === card.colors.length - 1 ? padX + contentW : x1 + halfSlant;
    const x1Bot = i === card.colors.length - 1 ? padX + contentW : x1 - halfSlant;

    ctx.beginPath();
    ctx.moveTo(x0Top, y);
    ctx.lineTo(x1Top, y);
    ctx.lineTo(x1Bot, y + rH);
    ctx.lineTo(x0Bot, y + rH);
    ctx.closePath();
    ctx.fillStyle = c.hex;
    ctx.fill();

    if (i > 0) {
      ctx.strokeStyle = pt.bg;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x0Top, y - 1);
      ctx.lineTo(x0Bot, y + rH + 1);
      ctx.stroke();
    }

    const cxMid = (x0Top + x1Top + x0Bot + x1Bot) / 4;
    ctx.font = `700 9px ${fontMono}`;
    ctx.fillStyle = isLightHex(c.hex) ? '#1a1816' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${c.pct}%`, cxMid, y + rH / 2 + 0.5);
  }
  ctx.restore();

  // Outer subtle border on ribbon
  ctx.save();
  roundRectPath(ctx, padX, y, contentW, rH, 6);
  ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Leader lines + centered 4-column legend underneath
  const colW = contentW / card.colors.length;
  for (let i = 0; i < card.colors.length; i++) {
    const c = card.colors[i];
    const x0Bot = i === 0 ? bounds[i] : bounds[i] - halfSlant;
    const x1Bot = i === card.colors.length - 1 ? bounds[i + 1] : bounds[i + 1] - halfSlant;
    const botMid = padX + Math.max(8, Math.min(contentW - 8, (x0Bot + x1Bot) / 2));
    const colCenter = padX + (i + 0.5) * colW;

    // Anchor dot
    ctx.beginPath();
    ctx.arc(botMid, y + rH + 3, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = c.hex;
    ctx.fill();
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Elbow leader line
    ctx.save();
    ctx.strokeStyle = rgba(pt.textMuted, 0.48);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(botMid, y + rH + 5);
    ctx.lineTo(botMid, y + rH + 10);
    ctx.lineTo(colCenter, y + rH + 14);
    ctx.lineTo(colCenter, y + rH + 18);
    ctx.stroke();
    ctx.restore();

    // Dot + Name centered
    ctx.font = `600 9.8px ${fontSans}`;
    const nameW = ctx.measureText(c.name).width;
    const rowW = 10 + nameW;
    const rowStartX = colCenter - rowW / 2;

    ctx.beginPath();
    ctx.arc(rowStartX + 3, y + rH + 26.5, 3, 0, Math.PI * 2);
    ctx.fillStyle = c.hex;
    ctx.fill();
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = pt.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.name, rowStartX + 10, y + rH + 27);

    // HEX centered
    ctx.font = `500 8px ${fontMono}`;
    ctx.fillStyle = pt.textMuted;
    ctx.textAlign = 'center';
    ctx.fillText(c.hex.toUpperCase(), colCenter, y + rH + 39);
  }

  const swTotalH = rH + 46;

  // 5. Editorial Italic Index Timeline (Craft Breakdown)
  y += swTotalH + 22;
  drawSectionHeader(ctx, padX, y, contentW, '质感拆解', 'CRAFT BREAKDOWN', pt, fontSans, fontMono);

  y += 9;
  ctx.strokeStyle = pt.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(padX + contentW, y);
  ctx.stroke();

  for (let i = 0; i < 3; i++) {
    const f = card.features[i];
    ctx.font = `400 9.8px ${fontSans}`;
    const descLines = wrapLines(ctx, f.desc, contentW - 104, 2);
    const rowH = descLines.length > 1 ? 39 : 28;

    ctx.save();
    ctx.font = `italic 500 18px ${fontNum}`;
    ctx.fillStyle = pt.accent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`0${i + 1}`, padX, y + 20);

    ctx.font = `700 10.5px ${fontSans}`;
    ctx.fillStyle = pt.accent2;
    ctx.fillText(f.key, padX + 36, y + 18);

    ctx.font = `400 9.8px ${fontSans}`;
    ctx.fillStyle = pt.textSub;
    for (let l = 0; l < descLines.length; l++) {
      ctx.fillText(descLines[l], padX + 102, y + 17 + l * 13.8);
    }
    ctx.restore();

    y += rowH;
    ctx.strokeStyle = pt.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(padX + contentW, y);
    ctx.stroke();
  }

  // 6. Polaroid Staggered Gallery (Cross-Character Showcase)
  y += 23;
  drawSectionHeader(ctx, padX, y, contentW, '同风格延伸测试', 'STYLE EXTENSIONS · 3:4', pt, fontSans, fontMono);

  y += 14;
  const extGap = 10;
  const extW = (contentW - extGap * 2) / 3; // ~131px
  const extPad = 6;
  const extImgH = 140;
  const extFootH = 28;
  const extTotalH = extPad + extImgH + extFootH;
  const polaroidOffsets = [
    { dy: 5, deg: -1.7 },
    { dy: -2, deg: 0.4 },
    { dy: 6, deg: 1.7 },
  ];
  const drawOrder = [0, 2, 1]; // draw center card on top

  for (const i of drawOrder) {
    const slot = card.subSlots[i];
    const ex = padX + i * (extW + extGap);
    const { dy, deg } = polaroidOffsets[i];
    const subSrc = resolvedImages.subs[i] || slot.image;
    const cx = ex + extW / 2;
    const cy = y + dy + extTotalH / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.translate(-extW / 2, -extTotalH / 2);

    // Subtle polaroid drop shadow
    ctx.save();
    ctx.shadowColor = isLight ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = isLight ? 16 : 20;
    ctx.shadowOffsetY = isLight ? 7 : 9;
    roundRectPath(ctx, 0, 0, extW, extTotalH, 3);
    ctx.fillStyle = isLight ? '#fdfaf3' : '#1f2230';
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, 0, 0, extW, extTotalH, 3);
    ctx.strokeStyle = isLight ? 'rgba(40,32,22,0.12)' : 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const imgW = extW - extPad * 2;
    ctx.save();
    roundRectPath(ctx, extPad, extPad, imgW, extImgH, 1.5);
    ctx.fillStyle = isLight ? '#efeae0' : pt.surfaceDeep;
    ctx.fill();
    ctx.clip();

    if (subSrc) {
      try {
        const subImg = await loadImage(subSrc);
        drawCoverImage(ctx, subImg, extPad, extPad, imgW, extImgH, slot.focalX ?? 50, slot.focalY ?? 25, 1);
      } catch (e) {
        // fallback empty look
      }
    } else {
      ctx.save();
      roundRectPath(ctx, extPad + 7, extPad + 7, imgW - 14, extImgH - 14, 2);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      const midX = extW / 2;
      const midY = extPad + extImgH / 2 - 7;
      ctx.beginPath();
      ctx.arc(midX, midY, 11, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(pt.accent, 0.48);
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.strokeStyle = pt.accent;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(midX - 4.2, midY);
      ctx.lineTo(midX + 4.2, midY);
      ctx.moveTo(midX, midY - 4.2);
      ctx.lineTo(midX, midY + 4.2);
      ctx.stroke();

      ctx.font = `400 8.5px ${fontSans}`;
      ctx.fillStyle = pt.textMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('待补跨角色图', midX, midY + 21);
    }
    ctx.restore();

    // Bottom polaroid serif caption
    ctx.font = `700 10.5px ${fontSerifCN}`;
    ctx.fillStyle = pt.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(slot.label, extPad + 3, extPad + extImgH + extFootH / 2 + 0.5);

    ctx.font = `italic 500 11px ${fontNum}`;
    ctx.fillStyle = pt.accent;
    ctx.textAlign = 'right';
    ctx.fillText(`No.${slot.id}`, extW - extPad - 3, extPad + extImgH + extFootH / 2 + 0.5);

    ctx.restore();
  }

  // 7. Tear-Off Ticket Stub (Prompt Recipe)
  y += extTotalH + 22;
  const footerH = 38;
  const recipeH = Math.max(114, CARD_H - footerH - y - 12);

  ctx.save();
  roundRectPath(ctx, padX, y, contentW, recipeH, 10);
  ctx.fillStyle = pt.surface;
  ctx.fill();
  ctx.strokeStyle = pt.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const rx = padX + 14;
  const rw = contentW - 28;

  ctx.font = `700 10.2px ${fontSans}`;
  ctx.fillStyle = pt.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('✂ 复现指令配方', rx, y + 20);

  ctx.font = `400 8.3px ${fontMono}`;
  ctx.fillStyle = pt.textMuted;
  ctx.textAlign = 'right';
  ctx.fillText(card.promptHint, padX + contentW - 14, y + 20);

  ctx.font = `400 10.2px ${fontSans}`;
  ctx.fillStyle = pt.text;
  ctx.textAlign = 'left';
  const bodyLines = wrapLines(ctx, card.promptBody, rw, 2);
  for (let i = 0; i < bodyLines.length; i++) {
    ctx.fillText(bodyLines[i], rx, y + 37 + i * 15);
  }

  // Dashed perforation + side notch cutouts
  const perfY = y + 66;
  ctx.save();
  ctx.setLineDash([3.5, 3.5]);
  ctx.strokeStyle = rgba(pt.textMuted, 0.42);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(padX + 10, perfY);
  ctx.lineTo(padX + contentW - 10, perfY);
  ctx.stroke();
  ctx.restore();

  // Left & Right semicircle notches punched with card bg
  for (const nx of [padX, padX + contentW]) {
    ctx.beginPath();
    ctx.arc(nx, perfY, 6, 0, Math.PI * 2);
    ctx.fillStyle = pt.bg;
    ctx.fill();
    ctx.strokeStyle = pt.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (nx === padX) {
      ctx.arc(nx, perfY, 6, -Math.PI / 2, Math.PI / 2);
    } else {
      ctx.arc(nx, perfY, 6, Math.PI / 2, (Math.PI * 3) / 2);
    }
    ctx.stroke();
  }

  ctx.font = `400 8.5px ${fontMono}`;
  ctx.fillStyle = pt.textSub;
  ctx.textAlign = 'left';
  const tagLines = wrapLines(ctx, card.promptParams, rw, 3);
  for (let i = 0; i < tagLines.length; i++) {
    ctx.fillText(tagLines[i], rx, perfY + 17 + i * 12.6);
  }
  ctx.restore();

  // 8. Archival Footer Bar
  const footerTop = CARD_H - footerH;
  ctx.fillStyle = pt.surfaceDeep;
  ctx.fillRect(0, footerTop, CARD_W, footerH);
  ctx.strokeStyle = pt.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, footerTop);
  ctx.lineTo(CARD_W, footerTop);
  ctx.stroke();

  const ratioVal = card.specs[3]?.value || '16:9 / 3:4';
  ctx.font = `500 8.6px ${fontMono}`;
  ctx.fillStyle = pt.textMuted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${modelSpec}  ·  ${styleSpec}`, padX, footerTop + footerH / 2 + 0.5);

  ctx.font = `600 8.6px ${fontMono}`;
  ctx.fillStyle = pt.textSub;
  ctx.textAlign = 'right';
  ctx.fillText(`STYLE SPECIMEN · ${card.id}/10`, CARD_W - padX, footerTop + footerH / 2 + 0.5);

  return canvas;
}

export async function downloadCardPng(card, resolvedImages, scale = 3) {
  const canvas = await renderCardToCanvas(card, resolvedImages, scale);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `style-specimen-${card.id}-${card.title}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      resolve();
    }, 'image/png');
  });
}
