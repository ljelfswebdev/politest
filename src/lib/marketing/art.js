import { brand } from "../brand.js";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { join } from "node:path";
const white = "#FFFFFF",
  forest = "#103B30",
  green = "#006449",
  gold = "#FFBE32";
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
export function graphic(item, slide = 0, second = null) {
  fontInit();
  const video = second !== null;
  const h = video ? 1920 : 1350,
    w = 1080;
  const reveal = video ? second >= 6 : slide === 1;
  const single = item.design === "post";
  const canvas = createCanvas(w, h),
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
  box(0, 0, w, h, forest);
  ctx.fillStyle = "#114837";
  ctx.beginPath();
  ctx.arc(1090, -20, 485, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#104333";
  ctx.beginPath();
  ctx.arc(0, h, 340, 0, Math.PI * 2);
  ctx.fill();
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
  text(item.title, 76, y, 60, gold, true, 921);
  const panel = y + 48;
  box(74, panel, 925, video ? 385 : 282, white, 34);
  const phrase = single || (reveal && !video) ? item.answer : item.card;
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
      const py = line + i * (video ? 135 : 129),
        correct = reveal && item.answer === v;
      box(75, py, 924, video ? 114 : 107, correct ? gold : "#1A5040", 23);
      box(98, py + 20, 68, 68, correct ? forest : green, 18);
      text("ABCD"[i], 114, py + 69, 42, white);
      text(v, 194, py + 70, 44, correct ? forest : white, true, 760);
    });
    if (video) {
      if (reveal) para(item.explanation, 80, line + 590, 39, white, 889, 4, false);
      else {
        const progress = Math.max(0, Math.min(1, (second - 1) / 5));
        box(78, line + 585, 916, 18, "#35745F", 9);
        box(78, line + 585, Math.max(18, (1 - progress) * 916), 18, gold, 9);
        text(String(Math.ceil(5 * (1 - progress))) + " s", 78, line + 692, 68, gold);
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
