const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const middle = { x: 0.5, y: 0.5 };
const maxZoom = 32;

// Positions supplied by the controls are fractions of the visible canvas.
export class QuestAtlasCamera {
  constructor(world) {
    this.world = world;
    this.width = world.right - world.left;
    this.height = world.bottom - world.top;
    this.fit(world);
  }

  get bounds() {
    return {
      left: this.left, top: this.top,
      right: this.left + this.width / this.scale,
      bottom: this.top + this.height / this.scale,
    };
  }

  setView(left, top, scale) {
    left = clamp(left, this.world.left, this.world.right - this.width / scale);
    top = clamp(top, this.world.top, this.world.bottom - this.height / scale);
    if (left === this.left && top === this.top && scale === this.scale) return false;
    Object.assign(this, { left, top, scale });
    return true;
  }

  fit(bounds, center = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 }) {
    const scale = clamp(Math.min(this.width / (bounds.right - bounds.left), this.height / (bounds.bottom - bounds.top)), 1, maxZoom);
    return this.setView(center.x - this.width / (2 * scale), center.y - this.height / (2 * scale), scale);
  }

  pan(dx, dy) {
    return this.setView(this.left - dx * this.width / this.scale, this.top - dy * this.height / this.scale, this.scale);
  }

  zoom(factor, from = middle, to = from) {
    const scale = clamp(this.scale * factor, 1, maxZoom);
    const x = this.left + from.x * this.width / this.scale;
    const y = this.top + from.y * this.height / this.scale;
    return this.setView(x - to.x * this.width / scale, y - to.y * this.height / scale, scale);
  }

  zoomsBy(factor) {
    return clamp(this.scale * factor, 1, maxZoom) !== this.scale;
  }
}
