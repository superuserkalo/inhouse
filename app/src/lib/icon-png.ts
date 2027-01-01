import { inkOn } from "@shared/color.ts";
import type { AppInfo } from "@shared/types.ts";
import { initials } from "./brand.ts";

function draw(app: AppInfo, size: number) {
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
  pen.fillStyle = app.color;
  pen.fillRect(0, 0, size, size);
  pen.fillStyle = inkOn(app.color);
  pen.font = `700 ${size * 0.4}px "Schibsted Grotesk Variable", sans-serif`;
  pen.textAlign = "center";
  pen.textBaseline = "alphabetic";
  const text = initials(app.name);
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(text);
  pen.fillText(text, size / 2, (size + up - down) / 2);
  return canvas.toDataURL("image/png");
}

/** Icons for the installed app: the initials on the business colour, filled to the edge for masking. */
export async function drawIcons(app: AppInfo) {
  await document.fonts.load('700 77px "Schibsted Grotesk Variable"');
  return { png192: draw(app, 192), png512: draw(app, 512) };
}
