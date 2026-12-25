/* Where each drawn pose stands inside its atlas cell, measured from the art
   (left, right and foot, as fractions of the cell), so she never floats above
   the roller or slides sideways when the drawing changes. */
import type { Pose } from "../components";

const cells: Record<Pose, [left: number, right: number, foot: number]> = {
  welcome: [0.144, 0.922, 0.979],
  listen: [0.191, 0.896, 0.979],
  speak: [0.211, 0.887, 0.979],
  read: [0.201, 0.871, 0.982],
  write: [0.144, 0.963, 0.967],
  think: [0.207, 0.884, 0.989],
  hint: [0.23, 0.909, 0.986],
  celebrate: [0.198, 0.874, 0.986],
  proud: [0.182, 0.858, 0.979],
  encourage: [0.223, 0.909, 0.979],
  politeness: [0.198, 0.874, 0.982],
  review: [0.239, 0.912, 0.979],
  tea: [0.137, 0.909, 0.944],
  error: [0.156, 0.928, 0.944],
  levelup: [0.246, 0.931, 0.947],
  keepgoing: [0.207, 0.896, 0.944],
  peek: [0.203, 0.909, 0.983],
  bow: [0.083, 0.796, 0.981],
  doze: [0.041, 0.9, 0.972],
  stamp: [0.194, 0.884, 0.983],
  startle: [0.176, 0.9, 0.92],
  wave: [0.144, 0.859, 0.949],
  glance: [0.117, 0.771, 0.956],
  point: [0.165, 0.9, 0.954],
};
/** Places a cell so her feet are on the line and her middle on the mark. */
export function figureBox(pose: Pose, height: number, middle = 0) {
  const size = height / 0.945;
  const [left, right, foot] = cells[pose];
  return {
    left: middle - size * ((left + right) / 2),
    bottom: -size * (1 - foot),
  };
}
