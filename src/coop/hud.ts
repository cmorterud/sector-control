import type { Renderer } from "../rendering";
import type { Soldier } from "../simulation";
import { saluteVisibleTicks, type Snapshot } from "./protocol";
import { saluteActive } from "./salute";

export class CoopHud {
  private marker = document.createElement("div");
  private label = document.createElement("span");
  private arrow = document.createElement("b");
  private link = document.createElement("div");
  private salute = document.createElement("div");

  constructor(root: HTMLElement) {
    this.marker.id = "coop-teammate";
    this.marker.hidden = true;
    this.marker.setAttribute("aria-hidden", "true");
    this.marker.append(this.label, this.arrow);
    this.link.id = "coop-connection";
    this.salute.id = "coop-salute";
    for (const notice of [this.link, this.salute]) {
      notice.className = "coop-notice";
      notice.hidden = true;
      notice.setAttribute("role", "status");
    }
    root.append(this.marker, this.link, this.salute);
  }

  status(message: string) { this.notice(this.link, message); }

  salutes(tick: number, localSeat: number, salutes: Snapshot["salutes"], active: boolean) {
    const other = 1 - localSeat;
    const [mine, theirs] = [salutes[localSeat], salutes[other]];
    const latest = Math.max(mine, theirs);
    if (!active || latest < 0 || tick - latest > saluteVisibleTicks) {
      this.notice(this.salute, "");
      return;
    }
    const exchanged = Math.min(mine, theirs) >= 0 && Math.abs(mine - theirs) <= saluteVisibleTicks;
    this.notice(this.salute, exchanged ? "Together · Hold the line!"
      : latest === mine ? "You · Hold the line!" : "Teammate · Hold the line!");
  }

  draw(renderer: Renderer, player: Soldier, teammate: Soldier | undefined, tick: number, saluteAt: number) {
    this.marker.hidden = !teammate || teammate.hp <= 0;
    this.marker.toggleAttribute("data-saluting", !this.marker.hidden && saluteActive(saluteAt, tick));
    if (this.marker.hidden || !teammate) return;
    const { x, y, z } = renderer.projectSoldier(teammate);
    const insetX = Math.min(90, innerWidth * .2), insetY = Math.min(80, innerHeight * .2);
    let left = x, top = y, arrow = "▼";
    if (z <= 0 || x < insetX || x > innerWidth - insetX) {
      const cameraRight = renderer.camera.right;
      const right = z > 0 ? x > innerWidth / 2 :
        cameraRight.x * (teammate.x - player.x) + cameraRight.z * (teammate.z - player.z) >= 0;
      left = right ? innerWidth - insetX : insetX;
      top = innerHeight * .44;
      arrow = right ? "▶" : "◀";
    } else if (y < insetY || y > innerHeight - insetY) {
      top = y < insetY ? insetY : innerHeight - insetY;
      arrow = y < insetY ? "▲" : "▼";
    }
    if (!Number.isFinite(left) || !Number.isFinite(top)) { this.marker.hidden = true; return; }
    const distance = Math.round(Math.hypot(teammate.x - player.x, teammate.z - player.z));
    const label = `Teammate · ${distance} m`;
    if (this.label.textContent !== label) this.label.textContent = label;
    if (this.arrow.textContent !== arrow) this.arrow.textContent = arrow;
    this.marker.style.transform = `translate(${left}px, ${top}px) translate(-50%, -100%)`;
  }

  private notice(element: HTMLElement, message: string) {
    element.hidden = !message;
    if (element.textContent !== message) element.textContent = message;
  }
}
