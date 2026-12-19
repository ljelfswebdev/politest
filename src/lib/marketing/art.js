import { brand } from "../brand.js";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { join } from "node:path";
const white = "#FFFFFF",
  forest = "#103B30",
  green = "#006449",
  amber = "#FFBE32";
let ready = false;
function fontInit() {
  if (ready) return;
  for (const weight of [550, 900]) {
    const file = join(process.cwd(), "src/fonts", "DM-Sans-" + weight + ".ttf");
    if (!GlobalFonts.registerFromPath(file, "Poli" + weight))
      throw Error("Politest font " + weight);
  }
  ready = true;
}
export function graphic(item, slide = 0, second = null, surface = null) {
  fontInit();
  const video = second !== null;
  const h = video ? 1920 : 1350,
    w = 1080;
  const reveal = video ? second >= 7.5 : slide === 1;
  const day = item.scheduled ? new Date(item.scheduled).getUTCDay() : item.day || 0;
  const [back, tile, gold] = [
    [forest, "#1A5040", amber],
    ["#102F47", "#1B465D", "#80E7CC"],
    ["#342757", "#503C78", "#FFC775"],
    ["#082F38", "#11515A", "#BAF377"],
    ["#462532", "#71374A", "#FFBFA7"],
    ["#102C2A", "#17483D", "#F7CF58"],
    ["#1D2848", "#2A4264", "#FFAB76"],
  ][day % 7] || [forest, "#1A5040", amber];
  const single = item.design === "post";
  const canvas = surface || createCanvas(w, h),
    ctx = canvas.getContext("2d");
  function box(x, y, width, height, color, r = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }
  function font(size, bold = true) {
    ctx.font = size + "px Poli" + (bold ? 900 : 550);
  }
  function text(s, x, y, size, col, bold = true, max = 920) {
    font(size, bold);
    while (ctx.measureText(s).width > max && size > 17) font(--size, bold);
    ctx.fillStyle = col;
    ctx.fillText(s, x, y);
  }
  function para(s, x, y, size, col, max, lines, bold = true) {
    let words;
    do {
      font(size, bold);
      words = [""];
      for (const word of s.split(/\s+/)) {
        const current = words.at(-1);
        if (current && ctx.measureText(current + " " + word).width > max) words.push(word);
        else words[words.length - 1] = (current + " " + word).trim();
      }
      if (words.length <= lines && words.every((l) => ctx.measureText(l).width <= max)) break;
      size -= 1;
    } while (size >= 23);
    if (size < 23) throw Error("Texto demasiado largo");
    words.forEach((s, i) => text(s, x, y + i * size * 1.17, size, col, bold, max));
  }
  box(0, 0, w, h, back);
  ctx.fillStyle = tile;
  ctx.beginPath();
  ctx.arc(1090, -20, 485, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tile;
  ctx.beginPath();
  ctx.arc(0, h, 340, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(1100, h - 170, 80 + i * 22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  const top = video ? 222 : 100;
  ctx.save();
  ctx.translate(75, top - 51);
  ctx.scale(56 / 48, 56 / 48);
  box(0, 0, 48, 48, green, 13);
  ctx.strokeStyle = white;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(23.25, 24.08, 14, -0.85, 0.65, true);
  ctx.stroke();
  ctx.strokeStyle = gold;
  ctx.beginPath();
  ctx.moveTo(19, 21);
  ctx.lineTo(25, 27);
  ctx.lineTo(40, 12);
  ctx.stroke();
  ctx.restore();
  text(brand, 148, top, 58, white);
  text("GUARDIA CIVIL    /    INGLÉS", 569, top - 10, 30, "#B7E4D1", true, 424);
  box(76, top + 43, 924, 2, "#48816B");
  const y = top + (video ? 142 : 127);
  text(item.title, 76, y, 60, gold, true, 780);
  ctx.save();
  ctx.translate(935, y - 22);
  ctx.rotate(-0.12);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 7;
  if (video) {
    box(-14, -59, 28, 11, gold, 4);
    ctx.beginPath();
    ctx.arc(0, 0, 43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(Math.PI * 2 * Math.min(1, Math.max(0, (second - 2.5) / 5)));
    box(-3, -33, 6, 39, gold, 3);
  } else if (day === 2) {
    box(-47, -39, 94, 83, white, 10);
    box(-47, -39, 94, 22, gold, 7);
    for (let i = 0; i < 6; i++)
      box(-33 + (i % 3) * 24, -8 + Math.floor(i / 3) * 21, 14, 13, i === 4 ? gold : back, 3);
  } else {
    box(-45, -42, 90, 82, gold, 21);
    if (reveal) {
      ctx.beginPath();
      ctx.strokeStyle = back;
      ctx.lineWidth = 9;
      ctx.moveTo(-23, -2);
      ctx.lineTo(-6, 15);
      ctx.lineTo(23, -16);
      ctx.stroke();
    } else text("?", -16, 23, 66, back);
  }
  ctx.restore();
  const panel = y + 48;
  box(74, panel, 925, video ? 385 : 282, white, 34);
  const phrase =
    single || (reveal && !video)
      ? single
        ? item.answer
        : "ABCD"[item.options.indexOf(item.answer)] + "  ·  " + item.answer
      : item.card;
  text(
    single ? "CLAVE DE EXAMEN" : reveal && !video ? "RESPUESTA" : "ELIGE UNA OPCIÓN",
    117,
    panel + 62,
    28,
    green,
  );
  para(phrase, 117, panel + 140, video ? 62 : 56, forest, 830, video ? 4 : 3);
  const line = panel + (video ? 426 : 321);
  if (!single && (!reveal || video)) {
    item.options.forEach((v, i) => {
      ctx.save();
      if (video) {
        const offset = Math.min(1, Math.max(0, 1 - (second - 0.7 - i * 0.17) / 0.5));
        ctx.translate(-1040 * offset ** 3, 0);
      }
      const py = line + i * (video ? 135 : 129),
        correct = reveal && item.answer === v;
      box(75, py, 924, video ? 114 : 107, correct ? gold : tile, 23);
      box(98, py + 20, 68, 68, correct ? forest : green, 18);
      text("ABCD"[i], 114, py + 69, 42, white);
      text(v, 194, py + 70, 44, correct ? forest : white, true, 760);
      ctx.restore();
    });
    if (video) {
      if (reveal) para(item.explanation, 80, line + 590, 39, white, 889, 4, false);
      else {
        const progress = Math.max(0, Math.min(1, (second - 2.5) / 5));
        box(78, line + 585, 916, 18, "#35745F", 9);
        box(78, line + 585, Math.max(18, (1 - progress) * 916), 18, gold, 9);
        text(String(Math.ceil(5 * (1 - progress))) + " s", 78, line + 692, 68, gold);
      }
      if (reveal) {
        const time = second - 7.5;
        for (let i = 0; i < 55; i++) {
          const x = 540 + (i % 2 ? 1 : -1) * (100 + ((i * 87) % 550)) * time;
          const y = 1100 - (520 + ((i * 173) % 900)) * time + 550 * time * time;
          if (y > 1750) continue;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(i + time * 8);
          box(0, 0, 11, 23, [gold, "#ED7E60", "#38D1A4"][i % 3], 3);
          ctx.restore();
        }
      }
    } else text("Desliza para ver la respuesta", 76, 1194, 40, gold);
  } else {
    text(single ? item.card : "¿Por qué?", 78, line + 60, 47, gold, true, 920);
    para(item.explanation, 78, line + 158, 58, white, 900, 5, false);
  }
  const foot = video ? 1660 : 1272;
  box(75, foot - 36, 924, 2, "#48816B");
  text("Practica gratis en " + brand, 76, foot + 22, 33, "#DFEDE6", false);
  text(
    single ? "GUÁRDALO" : video ? "RETO DE INGLÉS" : reveal ? "02  /  02" : "01  /  02",
    735,
    foot + 22,
    32,
    gold,
    true,
    252,
  );
  return canvas;
}
export const png = (doc, slide = 0) => graphic(doc, slide).toBuffer("image/png");
